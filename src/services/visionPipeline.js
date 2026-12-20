/**
 * Computer Vision (CV) Parking Occupancy Detection Architecture.
 *
 * IMPORTANT:
 * This module defines the client/pipeline interface for connecting a real
 * camera-processing model (e.g. AWS Rekognition Custom Labels, SageMaker CV
 * endpoint, or edge YOLO inference via API Gateway / Lambda).
 *
 * - Does NOT generate fake detections or claim CV is operational when disconnected.
 * - Explicitly forbids person/face identification or individual tracking.
 */

export const CV_EVENT_TYPES = [
  'VEHICLE_ENTERING',
  'VEHICLE_LEAVING',
  'BAY_OCCUPIED',
  'BAY_VACANT',
  'MISALIGNED_PARKING',
  'LANE_BLOCKED'
]

export const DEFAULT_CONFIDENCE_THRESHOLD = 0.75

/**
 * Evaluates a real CV detection frame returned by a configured vision endpoint.
 * Returns normalized occupancy updates and separates low-confidence predictions
 * into `uncertainDetections` for human operator review.
 */
export function normalizeVisionFrame(framePayload, confidenceThreshold = DEFAULT_CONFIDENCE_THRESHOLD) {
  if (!framePayload || !Array.isArray(framePayload.detections)) {
    return {
      connected: false,
      bayStates: {},
      events: [],
      uncertainDetections: [],
      averageConfidence: null
    }
  }

  const bayStates = {}
  const events = []
  const uncertainDetections = []
  let confidenceSum = 0

  for (const det of framePayload.detections) {
    const confidence = Number(det.confidence)
    if (!Number.isFinite(confidence)) continue
    confidenceSum += confidence

    const eventType = CV_EVENT_TYPES.includes(det.eventType)
      ? det.eventType
      : 'BAY_OCCUPIED'

    const record = {
      slotId: det.slotId || null,
      eventType,
      confidence,
      cameraId: det.cameraId || null,
      timestamp: det.timestamp || new Date().toISOString()
    }

    if (confidence < confidenceThreshold) {
      uncertainDetections.push({
        ...record,
        reason: `Confidence ${(confidence * 100).toFixed(0)}% below threshold ${(confidenceThreshold * 100).toFixed(0)}%`
      })
      continue
    }

    events.push(record)
    if (record.slotId) {
      if (eventType === 'BAY_OCCUPIED' || eventType === 'MISALIGNED_PARKING') {
        bayStates[record.slotId] = 'occupied'
      } else if (eventType === 'BAY_VACANT') {
        bayStates[record.slotId] = 'available'
      } else if (eventType === 'LANE_BLOCKED') {
        bayStates[record.slotId] = 'blocked'
      }
    }
  }

  return {
    connected: true,
    bayStates,
    events,
    uncertainDetections,
    averageConfidence:
      framePayload.detections.length > 0
        ? confidenceSum / framePayload.detections.length
        : null
  }
}

export function getVisionPipelineStatus({
  cameras = [],
  visionEndpointUrl = ''
} = {}) {
  const hasCamera = Array.isArray(cameras) && cameras.some((c) => Boolean(c?.url))
  const hasEndpoint = Boolean(String(visionEndpointUrl || '').trim())
  const ready = hasCamera && hasEndpoint

  return {
    ready,
    hasCamera,
    hasEndpoint,
    privacyPolicy:
      'Vehicle & bay occupancy geometry only — zero face recognition, plate OCR retention without consent, or human identity tracking.',
    statusLabel: ready
      ? 'Configured (awaiting live frame)'
      : 'Standby (Not Connected)',
    reason: !hasCamera && !hasEndpoint
      ? 'No IP camera stream and no CV inference endpoint configured.'
      : !hasCamera
        ? 'CV endpoint configured, waiting for active camera stream.'
        : 'Camera configured, waiting for CV inference endpoint (VITE_CV_API_URL).'
  }
}
