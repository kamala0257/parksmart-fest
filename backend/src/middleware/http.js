import { awsConfig } from '../config/awsConfig.js'

function resolveOrigin(requestOrigin) {
  if (awsConfig.allowedOrigins.includes('*')) return '*'
  if (requestOrigin && awsConfig.allowedOrigins.includes(requestOrigin)) {
    return requestOrigin
  }
  return awsConfig.allowedOrigins[0] || ''
}

export function buildResponse(statusCode, body, event = null) {
  const originHeader =
    event?.headers?.origin || event?.headers?.Origin || undefined

  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': resolveOrigin(originHeader),
      'Access-Control-Allow-Headers': 'Content-Type,Authorization',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS'
    },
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
