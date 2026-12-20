import { useMemo, useRef, useState } from 'react'
import { appConfig } from '../../config/appConfig'
import {
  CV_EVENT_TYPES,
  DEFAULT_CONFIDENCE_THRESHOLD,
  getVisionPipelineStatus
} from '../../services/visionPipeline'
import './SmartParkingView.css'

function getConfiguredEnvCameras() {
  try {
    const raw =
      typeof import.meta !== 'undefined' &&
      import.meta.env?.VITE_CAMERA_STREAMS_JSON
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * Live Parking Camera & Computer Vision Readiness section.
 * - Displays real IP camera / CCTV streams only when valid stream URLs
 *   are configured via location.cameras or VITE_CAMERA_STREAMS_JSON.
 * - Never generates fake CCTV footage or fake computer vision detections.
 */
function ParkingCameraSection({ location }) {
  const containerRef = useRef(null)
  const [selectedCameraId, setSelectedCameraId] = useState('')
  const [streamError, setStreamError] = useState(false)

  const cameras = useMemo(() => {
    const zoneCameras = Array.isArray(location?.cameras) ? location.cameras : []
    const envCameras = getConfiguredEnvCameras().filter(
      (cam) =>
        cam &&
        cam.url &&
        (!cam.locationId || String(cam.locationId) === String(location?.id))
    )
    return [...zoneCameras, ...envCameras].filter((cam) => cam?.url)
  }, [location])

  const activeCamera = useMemo(() => {
    if (cameras.length === 0) return null
    return (
      cameras.find((cam) => String(cam.id) === String(selectedCameraId)) ||
      cameras[0]
    )
  }, [cameras, selectedCameraId])

  const visionStatus = useMemo(
    () =>
      getVisionPipelineStatus({
        cameras,
        visionEndpointUrl: appConfig.cvApiUrl
      }),
    [cameras]
  )

  const handleFullscreen = () => {
    const el = containerRef.current
    if (el && typeof el.requestFullscreen === 'function') {
      el.requestFullscreen().catch(() => {})
    }
  }

  const statusLabel = !activeCamera
    ? 'Not Connected'
    : streamError
      ? 'Stream Error'
      : 'Configured'

  const statusClass = !activeCamera
    ? 'cam-offline'
    : streamError
      ? 'cam-error'
      : 'cam-online'

  return (
    <section
      className="camera-placeholder-card"
      aria-label="Parking camera monitoring and computer vision architecture"
    >
      <div className="camera-card-head">
        <div>
          <h2>Live Parking Camera View</h2>
          <p>
            {activeCamera
              ? `Viewing configured source: ${activeCamera.name || activeCamera.id}`
              : 'No physical IP camera or CCTV stream is connected for this zone.'}
          </p>
        </div>

        <div className="camera-controls">
          <span className={`camera-status-pill ${statusClass}`}>
            ● {statusLabel}
          </span>

          {cameras.length > 1 && (
            <select
              aria-label="Select parking camera"
              value={activeCamera?.id || ''}
              onChange={(e) => {
                setSelectedCameraId(e.target.value)
                setStreamError(false)
              }}
            >
              {cameras.map((cam) => (
                <option key={cam.id} value={cam.id}>
                  {cam.name || cam.id}
                </option>
              ))}
            </select>
          )}

          {activeCamera && !streamError && (
            <button
              type="button"
              className="camera-fullscreen-btn"
              onClick={handleFullscreen}
            >
              ⛶ Fullscreen
            </button>
          )}
        </div>
      </div>

      <div className="camera-demo-screen" ref={containerRef}>
        {activeCamera && !streamError ? (
          activeCamera.type === 'image' ||
          /\.(jpg|jpeg|png|webp|mjpeg)(\?|$)/i.test(activeCamera.url) ? (
            <img
              src={activeCamera.url}
              alt={`${activeCamera.name || 'Parking camera'} feed`}
              className="camera-media"
              onError={() => setStreamError(true)}
            />
          ) : (
            <video
              src={activeCamera.url}
              controls
              playsInline
              muted
              className="camera-media"
              onError={() => setStreamError(true)}
            />
          )
        ) : (
          <>
            <span aria-hidden="true">📹</span>
            <strong>
              {streamError
                ? 'Configured camera stream failed to load'
                : 'Camera feed unavailable (No Hardware Connected)'}
            </strong>
            <small>
              Connect a compatible IP camera, HLS/MP4 stream, or AWS Kinesis
              Video Streams gateway via Admin Camera Management or{' '}
              <code>VITE_CAMERA_STREAMS_JSON</code>. Simulated video is never
              displayed as live CCTV.
            </small>
          </>
        )}
      </div>

      {/* Computer Vision Parking Occupancy Pipeline Architecture */}
      <div className="cv-pipeline-box">
        <div className="cv-pipeline-head">
          <div>
            <strong>Computer Vision Occupancy Detection Interface</strong>
            <small>{visionStatus.reason}</small>
          </div>
          <span
            className={`camera-status-pill ${visionStatus.ready ? 'cam-online' : 'cam-offline'}`}
          >
            {visionStatus.statusLabel}
          </span>
        </div>

        <div className="cv-capabilities">
          {CV_EVENT_TYPES.map((evt) => (
            <span key={evt} className="cv-chip">
              {evt.replace(/_/g, ' ')}
            </span>
          ))}
        </div>

        <div className="cv-meta-row">
          <span>
            Confidence threshold:{' '}
            <strong>{Math.round(DEFAULT_CONFIDENCE_THRESHOLD * 100)}%</strong>{' '}
            (detections below threshold route to uncertain review queue)
          </span>
          <span>
            Privacy: <strong>{visionStatus.privacyPolicy}</strong>
          </span>
        </div>
      </div>
    </section>
  )
}

export default ParkingCameraSection
