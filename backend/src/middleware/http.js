import { awsConfig } from '../config/awsConfig.js'

function resolveOrigin(requestOrigin) {
  if (!requestOrigin) return null
  if (awsConfig.allowedOrigins.includes(requestOrigin)) {
    return requestOrigin
  }
  return null
}

export function buildResponse(statusCode, body, event = null) {
  const originHeader =
    event?.headers?.origin || event?.headers?.Origin || undefined
  const matchedOrigin = resolveOrigin(originHeader)

  const headers = {
    'Content-Type': 'application/json',
    Vary: 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,Accept',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS'
  }
  if (matchedOrigin) {
    headers['Access-Control-Allow-Origin'] = matchedOrigin
  }

  return {
    statusCode,
    headers,
    body: JSON.stringify(body)
  }
}

export function ok(data, meta = {}, statusCode = 200, event = null) {
  return buildResponse(
    statusCode,
    {
      ok: true,
      data,
      error: null,
      meta: {
        mode: 'api',
        timestamp: new Date().toISOString(),
        ...meta
      }
    },
    event
  )
}

export function fail(statusCode, code, message, details = null, event = null) {
  return buildResponse(
    statusCode,
    {
      ok: false,
      data: null,
      error: { code, message, details },
      meta: {
        mode: 'api',
        timestamp: new Date().toISOString()
      }
    },
    event
  )
}

export function parseJsonBody(event) {
  if (!event || event.body === undefined || event.body === null || event.body === '') {
    return { ok: true, value: {} }
  }
  try {
    const raw = event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return { ok: true, value: parsed }
  } catch {
    return { ok: false, error: 'Request body must be valid JSON.' }
  }
}
