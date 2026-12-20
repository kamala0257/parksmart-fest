import { appConfig, isApiConfigured } from '../config/appConfig.js'

/**
 * Auth token provider hook for future AWS Cognito integration.
 * Components or an auth service can register a callback returning
 * a fresh Cognito ID token without modifying API client internals.
 */
let authTokenProvider = null
let onUnauthorizedHandler = null

export function setAuthTokenProvider(providerFn) {
  authTokenProvider = typeof providerFn === 'function' ? providerFn : null
}

export function setOnUnauthorizedHandler(handlerFn) {
  onUnauthorizedHandler = typeof handlerFn === 'function' ? handlerFn : null
}

function createApiError(code, message, status = 0, retryable = false, details = null) {
  return { code, message, status, retryable, details }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Execute an HTTP request against the configured AWS API Gateway base URL.
 * Always returns a consistent envelope: { ok, data, error, meta }.
 * Never silently falls back to demo data.
 */
export async function apiRequest(path, options = {}) {
  const {
    method = 'GET',
    body = undefined,
    headers = {},
    timeoutMs = appConfig.apiTimeoutMs,
    retries = method.toUpperCase() === 'GET' ? appConfig.apiRetries : 0,
    requiresAuth = false
  } = options

  if (!isApiConfigured()) {
    return {
      ok: false,
      data: null,
      error: createApiError(
        'API_NOT_CONFIGURED',
        'VITE_API_BASE_URL is not configured while VITE_DATA_MODE=api. No fallback to demo data was performed.',
        0,
        false
      ),
      meta: { mode: 'api', endpoint: path }
    }
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const url = `${appConfig.apiBaseUrl}${normalizedPath}`

  const requestHeaders = {
    Accept: 'application/json',
    ...headers
  }

  if (body !== undefined) {
    requestHeaders['Content-Type'] = 'application/json'
  }

  if (authTokenProvider) {
    try {
      const token = await authTokenProvider()
      if (token) {
        requestHeaders.Authorization = `Bearer ${token}`
      } else if (requiresAuth) {
        return {
          ok: false,
          data: null,
          error: createApiError(
            'AUTH_REQUIRED',
            'Administrator sign-in (AWS Cognito) is required for this action.',
            401,
            false
          ),
          meta: { mode: 'api', endpoint: normalizedPath }
        }
      }
    } catch (error) {
      return {
        ok: false,
        data: null,
        error: createApiError(
          'AUTH_TOKEN_ERROR',
          error?.message || 'Unable to retrieve authentication token.',
          401,
          false
        ),
        meta: { mode: 'api', endpoint: normalizedPath }
      }
    }
  } else if (requiresAuth) {
    return {
      ok: false,
      data: null,
      error: createApiError(
        'AUTH_REQUIRED',
        'Administrator authentication provider is not configured.',
        401,
        false
      ),
      meta: { mode: 'api', endpoint: normalizedPath }
    }
  }

  let attempt = 0
  while (attempt <= retries) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    try {
      const response = await fetch(url, {
        method,
        headers: requestHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal
      })

      clearTimeout(timer)

      const contentType = response.headers.get('content-type') || ''
      const payload = contentType.includes('application/json')
        ? await response.json()
        : null

      if (!response.ok) {
        if (
          response.status === 401 &&
          (requiresAuth || Boolean(requestHeaders.Authorization)) &&
          onUnauthorizedHandler
        ) {
          try {
            onUnauthorizedHandler()
          } catch {
            // Preserve API error response even if cleanup listener fails.
          }
        }
        const retryable = response.status >= 500 || response.status === 429
        const apiError = createApiError(
          payload?.error?.code || `HTTP_${response.status}`,
          payload?.error?.message ||
            payload?.message ||
            `Request failed with status ${response.status}.`,
          response.status,
          retryable,
          payload?.error?.details || null
        )

        if (retryable && attempt < retries) {
          attempt += 1
          await sleep(250 * 2 ** (attempt - 1))
          continue
        }

        return {
          ok: false,
          data: null,
          error: apiError,
          meta: {
            mode: 'api',
            endpoint: normalizedPath,
            status: response.status,
            attempts: attempt + 1
          }
        }
      }

      return {
        ok: true,
        data: payload?.data !== undefined ? payload.data : payload,
        error: null,
        meta: {
          mode: 'api',
          endpoint: normalizedPath,
          status: response.status,
          attempts: attempt + 1,
          ...(payload?.meta || {})
        }
      }
    } catch (err) {
      clearTimeout(timer)
      const isTimeout = err?.name === 'AbortError'
      const retryable = method.toUpperCase() === 'GET'

      if (retryable && attempt < retries) {
        attempt += 1
        await sleep(250 * 2 ** (attempt - 1))
        continue
      }

      return {
        ok: false,
        data: null,
        error: createApiError(
          isTimeout ? 'REQUEST_TIMEOUT' : 'NETWORK_ERROR',
          isTimeout
            ? `Request timed out after ${timeoutMs}ms.`
            : 'Network error while contacting the ParkSmart API.',
          0,
          retryable,
          err?.message || null
        ),
        meta: {
          mode: 'api',
          endpoint: normalizedPath,
          attempts: attempt + 1
        }
      }
    }
  }
}
