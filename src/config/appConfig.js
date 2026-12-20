/**
 * Public frontend configuration for ParkSmart Fest.
 *
 * Only public Vite environment variables (prefixed with VITE_) are read here.
 * NEVER place AWS secret keys, access keys, or passwords in frontend code.
 *
 * Switching modes is always explicit:
 * - VITE_DATA_MODE="demo" -> uses localStorage demoProvider (default offline mode)
 * - VITE_DATA_MODE="api"  -> calls VITE_API_BASE_URL (NO silent fallback to demo)
 */

const rawEnv =
  typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {}

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

const requestedMode = String(rawEnv.VITE_DATA_MODE || 'demo')
  .trim()
  .toLowerCase()

export const appConfig = {
  dataMode: requestedMode === 'api' ? 'api' : 'demo',
  apiBaseUrl: String(rawEnv.VITE_API_BASE_URL || '')
    .trim()
    .replace(/\/+$/, ''),
  apiTimeoutMs: parsePositiveInt(rawEnv.VITE_API_TIMEOUT_MS, 10000),
  apiRetries: parsePositiveInt(rawEnv.VITE_API_RETRIES, 1),
  geocodingApiUrl: String(rawEnv.VITE_GEOCODING_API_URL || '')
    .trim()
    .replace(/\/+$/, ''),
  parkingSearchApiUrl: String(rawEnv.VITE_PARKING_SEARCH_API_URL || '')
    .trim()
    .replace(/\/+$/, ''),
  routingApiUrl: String(rawEnv.VITE_ROUTING_API_URL || '')
    .trim()
    .replace(/\/+$/, ''),
  trafficApiUrl: String(rawEnv.VITE_TRAFFIC_API_URL || '')
    .trim()
    .replace(/\/+$/, ''),
  cvApiUrl: String(rawEnv.VITE_CV_API_URL || '')
    .trim()
    .replace(/\/+$/, ''),
  arrivalWindowMinutes: parsePositiveInt(
    rawEnv.VITE_RESERVATION_ARRIVAL_WINDOW_MINUTES,
    30
  ),
  cognito: {
    region: String(rawEnv.VITE_COGNITO_REGION || '').trim(),
    userPoolId: String(rawEnv.VITE_COGNITO_USER_POOL_ID || '').trim(),
    clientId: String(rawEnv.VITE_COGNITO_CLIENT_ID || '').trim()
  },
  emergencyContacts: {
    controlRoomName: String(
      rawEnv.VITE_EMERGENCY_CONTROL_NAME ||
        'Festival Parking Control Desk (Configurable)'
    ).trim(),
    controlRoomPhone: String(
      rawEnv.VITE_EMERGENCY_CONTROL_PHONE ||
        'Not configured — set VITE_EMERGENCY_CONTROL_PHONE'
    ).trim(),
    securityContact: String(
      rawEnv.VITE_EMERGENCY_SECURITY_CONTACT ||
        'Not configured — set VITE_EMERGENCY_SECURITY_CONTACT'
    ).trim(),
    medicalContact: String(
      rawEnv.VITE_EMERGENCY_MEDICAL_CONTACT ||
        'Not configured — set VITE_EMERGENCY_MEDICAL_CONTACT'
    ).trim()
  }
}

export function isApiMode() {
  return appConfig.dataMode === 'api'
}

export function isApiConfigured() {
  return isApiMode() && appConfig.apiBaseUrl.length > 0
}

export function isCognitoConfigured() {
  return Boolean(
    appConfig.cognito.region &&
      appConfig.cognito.userPoolId &&
      appConfig.cognito.clientId
  )
}
