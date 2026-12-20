/**
 * CloudWatch-friendly structured JSON logger.
 * Automatically redacts sensitive keys so tokens/secrets never appear in logs.
 */
const REDACTED_KEYS = new Set([
  'authorization',
  'password',
  'secret',
  'token',
  'accessKeyId',
  'secretAccessKey',
  'sessionToken'
])

function sanitize(value) {
  if (!value || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(sanitize)
  const out = {}
  for (const [key, val] of Object.entries(value)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      out[key] = '[REDACTED]'
    } else {
      out[key] = sanitize(val)
    }
  }
  return out
}

function emit(level, message, context = {}) {
  const entry = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...sanitize(context)
  }
  if (level === 'ERROR') {
    console.error(JSON.stringify(entry))
  } else {
    console.log(JSON.stringify(entry))
  }
}

export const logger = {
  info: (message, context) => emit('INFO', message, context),
  warn: (message, context) => emit('WARN', message, context),
  error: (message, context) => emit('ERROR', message, context)
}
