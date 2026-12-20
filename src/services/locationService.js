/**
 * Modular Browser GPS & Future Vehicle Telemetry Service.
 *
 * Uses standard browser `navigator.geolocation.watchPosition()` when permitted.
 * Explicitly documents that smartphone GPS approximates vehicle position only
 * when the phone travels inside the vehicle and NEVER claims independent hardware
 * vehicle tracking unless an external GPS provider adapter is registered.
 */

export const LOCATION_STATUS = {
  IDLE: 'idle',
  REQUESTING: 'requesting',
  ACTIVE: 'active',
  DENIED: 'denied',
  UNAVAILABLE: 'unavailable',
  TIMEOUT: 'timeout',
  UNSUPPORTED: 'unsupported',
  INSECURE_ORIGIN: 'insecure_origin'
}

export const LOCATION_STATUS_LABELS = {
  [LOCATION_STATUS.IDLE]: 'Idle',
  [LOCATION_STATUS.REQUESTING]: 'Searching for GPS signal...',
  [LOCATION_STATUS.ACTIVE]: 'Active (Live Browser GPS)',
  [LOCATION_STATUS.DENIED]: 'Permission Denied',
  [LOCATION_STATUS.UNAVAILABLE]: 'Location Unavailable',
  [LOCATION_STATUS.TIMEOUT]: 'Request Timed Out',
  [LOCATION_STATUS.UNSUPPORTED]: 'Unsupported Browser',
  [LOCATION_STATUS.INSECURE_ORIGIN]: 'HTTPS or localhost Required'
}

let externalTelemetryProvider = null

/**
 * Optional extension hook for future hardware GPS / connected vehicle telemetry
 * (e.g. AWS IoT Core / OBD-II / telematics backend).
 */
export function registerVehicleTelemetryProvider(provider) {
  externalTelemetryProvider = provider || null
}

export function getVehicleTelemetryStatus() {
  if (externalTelemetryProvider) {
    return {
      connected: true,
      source: externalTelemetryProvider.sourceName || 'External Telemetry',
      note: 'External hardware GPS provider registered.'
    }
  }
  return {
    connected: false,
    source: 'browser-geolocation',
    note: 'Using browser GPS (phone inside vehicle approximation only). No independent hardware vehicle tracker connected.'
  }
}

export function isGeolocationSecureOrigin() {
  if (typeof window === 'undefined') return true
  if (window.isSecureContext === true) return true
  const host = String(window.location?.hostname || '').toLowerCase()
  return (
    window.location?.protocol === 'https:' ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]'
  )
}

export function getAccuracyFeedback(accuracyMeters) {
  if (!Number.isFinite(accuracyMeters) || accuracyMeters <= 0) {
    return {
      level: 'unknown',
      isLow: false,
      label: 'Accuracy unavailable',
      note: 'Waiting for browser accuracy radius.'
    }
  }
  if (accuracyMeters <= 30) {
    return {
      level: 'good',
      isLow: false,
      label: `Good outdoor fix (±${accuracyMeters}m)`,
      note: 'Suitable for outdoor facility approach; still cannot identify indoor bays.'
    }
  }
  if (accuracyMeters <= 120) {
    return {
      level: 'moderate',
      isLow: false,
      label: `Moderate fix (±${accuracyMeters}m)`,
      note: 'Suitable for city/approach distance estimation.'
    }
  }
  return {
    level: 'poor',
    isLow: true,
    label: `Low accuracy warning (±${accuracyMeters}m)`,
    note: 'Wi-Fi / IP coarse positioning detected. Move outdoors or enable high-accuracy OS location services.'
  }
}

export function mapGeolocationError(error) {
  const code = error?.code
  if (code === 1) {
    return {
      status: LOCATION_STATUS.DENIED,
      code: 'GPS_PERMISSION_DENIED',
      message:
        'Browser location permission was denied. Even with Windows/Android GPS enabled, click the lock/tune icon in your browser address bar → Site settings → Allow Location, then retry.'
    }
  }
  if (code === 2) {
    return {
      status: LOCATION_STATUS.UNAVAILABLE,
      code: 'GPS_POSITION_UNAVAILABLE',
      message:
        'Device GPS position is unavailable. Turn on Windows Location Services (Settings → Privacy & security → Location) or mobile GPS and try again.'
    }
  }
  if (code === 3) {
    return {
      status: LOCATION_STATUS.TIMEOUT,
      code: 'GPS_TIMEOUT',
      message:
        'GPS request timed out before acquiring coordinates. Ensure location services are active and retry near an open window or outdoors.'
    }
  }
  return {
    status: LOCATION_STATUS.UNAVAILABLE,
    code: 'GPS_ERROR',
    message: error?.message || 'Unable to read device GPS.'
  }
}

export function normalizeGeolocationPosition(position) {
  if (!position?.coords) return null
  const latitude = Number(position.coords.latitude)
  const longitude = Number(position.coords.longitude)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null

  return {
    latitude,
    longitude,
    accuracy: Math.round(Number(position.coords.accuracy) || 0),
    heading: Number.isFinite(position.coords.heading)
      ? Math.round(position.coords.heading)
      : null,
    speedMps: Number.isFinite(position.coords.speed)
      ? Number(position.coords.speed.toFixed(1))
      : null,
    timestamp: position.timestamp
      ? new Date(position.timestamp).toISOString()
      : new Date().toISOString(),
    source: 'browser-geolocation'
  }
}

export async function queryGeolocationPermissionState() {
  if (
    typeof navigator === 'undefined' ||
    !navigator.permissions ||
    typeof navigator.permissions.query !== 'function'
  ) {
    return 'unknown'
  }
  try {
    const result = await navigator.permissions.query({ name: 'geolocation' })
    return result?.state || 'unknown'
  } catch {
    return 'unknown'
  }
}

export function startLocationWatch({
  onUpdate,
  onError,
  onStatusChange,
  options = {}
} = {}) {
  if (typeof window !== 'undefined' && !isGeolocationSecureOrigin()) {
    const insecure = {
      status: LOCATION_STATUS.INSECURE_ORIGIN,
      code: 'GPS_INSECURE_ORIGIN',
      message:
        'Browser geolocation requires HTTPS or http://localhost. Open ParkSmart over localhost or HTTPS to access live device GPS.'
    }
    onStatusChange?.(LOCATION_STATUS.INSECURE_ORIGIN)
    onError?.(insecure)
    return null
  }

  if (
    typeof navigator === 'undefined' ||
    !navigator.geolocation ||
    typeof navigator.geolocation.watchPosition !== 'function'
  ) {
    const unsupported = {
      status: LOCATION_STATUS.UNSUPPORTED,
      code: 'GPS_UNSUPPORTED',
      message: 'Browser Geolocation API is not supported on this device/browser.'
    }
    onStatusChange?.(LOCATION_STATUS.UNSUPPORTED)
    onError?.(unsupported)
    return null
  }

  onStatusChange?.(LOCATION_STATUS.REQUESTING)

  let cancelled = false
  let initialFixReceived = false
  const geoOptions = {
    enableHighAccuracy: true,
    maximumAge: 0,
    timeout: 20000,
    ...options
  }

  // Request immediate fresh fix with getCurrentPosition first
  if (typeof navigator.geolocation.getCurrentPosition === 'function') {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (cancelled) return
        const normalized = normalizeGeolocationPosition(pos)
        if (!normalized) return
        initialFixReceived = true
        onStatusChange?.(LOCATION_STATUS.ACTIVE)
        onUpdate?.(normalized)
      },
      (err) => {
        if (cancelled || initialFixReceived) return
        // Only surface permission denied immediately; watchPosition will continue trying for transient timeouts
        if (err?.code === 1) {
          const mapped = mapGeolocationError(err)
          onStatusChange?.(mapped.status)
          onError?.(mapped)
        }
      },
      geoOptions
    )
  }

  const watchId = navigator.geolocation.watchPosition(
    (pos) => {
      if (cancelled) return
      const normalized = normalizeGeolocationPosition(pos)
      if (!normalized) return
      initialFixReceived = true
      onStatusChange?.(LOCATION_STATUS.ACTIVE)
      onUpdate?.(normalized)
    },
    (err) => {
      if (cancelled) return
      const mapped = mapGeolocationError(err)
      onStatusChange?.(mapped.status)
      onError?.(mapped)
    },
    geoOptions
  )

  return {
    watchId,
    cancel: () => {
      cancelled = true
      stopLocationWatch(watchId)
    }
  }
}

export function stopLocationWatch(watchHandle) {
  if (!watchHandle) return
  if (typeof watchHandle === 'object' && typeof watchHandle.cancel === 'function') {
    watchHandle.cancel()
    return
  }
  if (
    typeof navigator !== 'undefined' &&
    navigator.geolocation &&
    typeof navigator.geolocation.clearWatch === 'function'
  ) {
    navigator.geolocation.clearWatch(watchHandle)
  }
}
