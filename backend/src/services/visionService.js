/**
 * Modular Computer Vision Occupancy Detection & Edge Ingestion Service.
 *
 * Prepared for future integration with:
 * - Amazon Kinesis Video Streams (camera stream ingestion)
 * - Amazon SageMaker / Edge CV inference endpoints
 * - Optional AWS IoT Core parking bay telemetry
 *
 * PRIVACY GUARANTEE:
 * Only anonymous bay geometry, vehicle occupancy counts, and lane obstructions
 * are processed. Personal identity fields (faces, names, driver identifiers)
 * are rejected/stripped by design.
 */
import { awsConfig } from '../config/awsConfig.js'
import { logger } from '../middleware/logger.js'

export const SUPPORTED_CV_EVENT_TYPES = [
  'vehicle_entering',
  'vehicle_leaving',
  'slot_occupied',
  'slot_vacant',
  'misaligned_vehicle',
  'lane_blocked'
]

export const DEFAULT_CV_CONFIDENCE_THRESHOLD = 0.75

export function createVisionService(repository = null) {
  return {
    getPipelineStatus() {
      const kvsConfigured = Boolean(awsConfig.kvsStreamArnPrefix)
      const cvEndpointConfigured = Boolean(process.env.CV_INFERENCE_ENDPOINT)
      return {
        connected: kvsConfigured && cvEndpointConfigured,
        kvsConfigured,
        cvEndpointConfigured,
        confidenceThreshold: DEFAULT_CV_CONFIDENCE_THRESHOLD,
        supportedEvents: SUPPORTED_CV_EVENT_TYPES,
        privacyPolicy:
          'Anonymous bay & lane occupancy only; no face/person identity recognition.'
      }
    },

    async ingestFrame(payload = {}) {
      const locationId = String(payload.locationId || '').trim()
      const cameraId = String(payload.cameraId || '').trim()
      const confidenceThreshold =
        typeof payload.confidenceThreshold === 'number'
          ? Math.max(0.1, Math.min(0.99, payload.confidenceThreshold))
          : DEFAULT_CV_CONFIDENCE_THRESHOLD

      if (!locationId || !cameraId) {
        return {
          error: {
            status: 400,
            code: 'INVALID_VISION_PAYLOAD',
            message: 'locationId and cameraId are required.'
          }
        }
      }

      if ('faceId' in payload || 'personIdentity' in payload || 'driverIdentity' in payload) {
        return {
          error: {
            status: 400,
            code: 'PRIVACY_POLICY_VIOLATION',
            message:
              'Personal identity tracking fields are prohibited in the ParkSmart CV pipeline.'
          }
        }
      }

      const rawDetections = Array.isArray(payload.detections) ? payload.detections : []
      const accepted = []
      const uncertain = []

      for (const item of rawDetections) {
        const eventType = String(item?.eventType || '')
        const confidence = Number(item?.confidence)
        if (!SUPPORTED_CV_EVENT_TYPES.includes(eventType) || Number.isNaN(confidence)) {
          continue
        }
        const normalized = {
          eventType,
          slotId: item.slotId ? String(item.slotId).toUpperCase() : null,
          confidence: Number(confidence.toFixed(3)),
          requiresReview: confidence < confidenceThreshold
        }
        if (normalized.requiresReview) {
          uncertain.push(normalized)
        } else {
          accepted.push(normalized)
        }
      }

      logger.info('CV frame evaluated', {
        locationId,
        cameraId,
        acceptedCount: accepted.length,
        uncertainCount: uncertain.length
      })

      if (repository?.recordActivity) {
        await repository.recordActivity({
          type: 'CV_FRAME_EVALUATED',
          message: `Camera ${cameraId} frame evaluated (${accepted.length} confident, ${uncertain.length} uncertain)`,
          locationId
        })
      }

      return {
        locationId,
        cameraId,
        capturedAt: payload.capturedAt || new Date().toISOString(),
        confidenceThreshold,
        accepted,
        uncertain,
        requiresHumanReview: uncertain.length > 0
      }
    }
  }
}
