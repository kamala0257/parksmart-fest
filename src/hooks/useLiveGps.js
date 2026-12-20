import { useCallback, useEffect, useRef, useState } from 'react'
import { calculateGeoDistanceMeters } from '../utils/parkingMetrics'
import {
  getAccuracyFeedback,
  LOCATION_STATUS,
  LOCATION_STATUS_LABELS,
  queryGeolocationPermissionState,
  startLocationWatch,
  stopLocationWatch
} from '../services/locationService'

const MAX_TRAIL_POINTS = 80

/**
 * Shared React hook for live browser GPS tracking (`navigator.geolocation.watchPosition`).
 *
 * - Automatically recenters the map on the first valid GPS fix after starting.
 * - Maintains an optional `[latitude, longitude]` breadcrumb trail without duplicate points.
 * - Cleans up active watchers cleanly on `stopTracking()` and component unmount.
 */
export function useLiveGps({ onErrorAlert } = {}) {
  const [status, setStatus] = useState(LOCATION_STATUS.IDLE)
  const [permissionState, setPermissionState] = useState('unknown')
  const [position, setPosition] = useState(null)
  const [trail, setTrail] = useState([])
  const [showTrail, setShowTrail] = useState(true)
  const [error, setError] = useState('')
  const [recenterTrigger, setRecenterTrigger] = useState(0)

  const watchIdRef = useRef(null)
  const autoCenterNextFixRef = useRef(false)
  const onErrorAlertRef = useRef(onErrorAlert)

  useEffect(() => {
    onErrorAlertRef.current = onErrorAlert
  }, [onErrorAlert])

  useEffect(() => {
    let active = true
    queryGeolocationPermissionState().then((state) => {
      if (active) setPermissionState(state)
    })
    return () => {
      active = false
    }
  }, [])

  // Cleanup watcher on unmount so no background geolocation leaks remain
  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null) {
        stopLocationWatch(watchIdRef.current)
        watchIdRef.current = null
      }
    }
  }, [])

  const startTracking = useCallback(() => {
    if (watchIdRef.current !== null) {
      stopLocationWatch(watchIdRef.current)
      watchIdRef.current = null
    }

    autoCenterNextFixRef.current = true
    setError('')

    const nextId = startLocationWatch({
      onStatusChange: (nextStatus) => {
        setStatus(nextStatus)
        queryGeolocationPermissionState().then((perm) => setPermissionState(perm))
      },
      onUpdate: (nextPos) => {
        setPosition(nextPos)
        setError('')
        setTrail((prev) => {
          const point = [nextPos.latitude, nextPos.longitude]
          const last = prev[prev.length - 1]
          if (last) {
            const movedMeters = calculateGeoDistanceMeters(
              last[0],
              last[1],
              point[0],
              point[1]
            )
            if (movedMeters !== null && movedMeters < 2) {
              return prev
            }
          }
          return [...prev.slice(-(MAX_TRAIL_POINTS - 1)), point]
        })

        if (autoCenterNextFixRef.current) {
          autoCenterNextFixRef.current = false
          setRecenterTrigger((c) => c + 1)
        }
      },
      onError: (err) => {
        autoCenterNextFixRef.current = false
        setError(err.message)
        if (onErrorAlertRef.current) {
          onErrorAlertRef.current({
            type:
              err.status === LOCATION_STATUS.DENIED
                ? 'GPS_PERMISSION_DENIED'
                : 'GPS_SIGNAL_LOST',
            title:
              err.status === LOCATION_STATUS.DENIED
                ? 'GPS Permission Denied'
                : 'GPS Signal Unavailable',
            message: err.message,
            category: 'GPS & System',
            priority: 'high',
            source: 'Simulated',
            dedupeKey: `GPS-${err.status}`
          })
        }
      }
    })

    watchIdRef.current = nextId
  }, [])

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null) {
      stopLocationWatch(watchIdRef.current)
      watchIdRef.current = null
    }
    autoCenterNextFixRef.current = false
    setStatus(LOCATION_STATUS.IDLE)
    setPosition(null)
    setTrail([])
    setError('')
  }, [])

  const recenterMap = useCallback(() => {
    setRecenterTrigger((c) => c + 1)
  }, [])

  const clearTrail = useCallback(() => {
    setTrail(position ? [[position.latitude, position.longitude]] : [])
  }, [position])

  const accuracyInfo = getAccuracyFeedback(position?.accuracy)

  return {
    status,
    statusLabel: LOCATION_STATUS_LABELS[status] || status,
    permissionState,
    position,
    trail,
    showTrail,
    setShowTrail,
    clearTrail,
    error,
    accuracyInfo,
    recenterTrigger,
    isTracking:
      status === LOCATION_STATUS.ACTIVE ||
      status === LOCATION_STATUS.REQUESTING,
    startTracking,
    stopTracking,
    recenterMap
  }
}
