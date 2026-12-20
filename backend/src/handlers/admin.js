import { createDynamoRepository } from '../repositories/dynamoRepository.js'
import { createAdminService } from '../services/adminService.js'
import { getAuthClaims, isAdminRequest } from '../middleware/auth.js'
import {
  validateLocationPayload,
  validateSlotStatus
} from '../middleware/validators.js'
import { ok, fail, parseJsonBody } from '../middleware/http.js'
import { logger } from '../middleware/logger.js'

const service = createAdminService(createDynamoRepository())

function requireAdmin(event) {
  if (!isAdminRequest(event)) {
    return fail(
      403,
      'FORBIDDEN',
      'Administrator privileges (Cognito Admins group) are required.',
      null,
      event
    )
  }
  return null
}

export async function addLocationHandler(event) {
  const denied = requireAdmin(event)
  if (denied) return denied
  try {
    const parsed = parseJsonBody(event)
    if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
    const validation = validateLocationPayload(parsed.value, false)
    if (!validation.valid) {
      return fail(400, 'VALIDATION_ERROR', validation.errors.join(' '), validation.errors, event)
    }
    const claims = getAuthClaims(event)
    const location = await service.addLocation(parsed.value, claims?.userId || 'admin')
    return ok({ location }, {}, 201, event)
  } catch (err) {
    logger.error('addLocation failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to add parking zone.', null, event)
  }
}

export async function updateLocationHandler(event) {
  const denied = requireAdmin(event)
  if (denied) return denied
  try {
    const locationId = event?.pathParameters?.locationId
    if (!locationId) {
      return fail(400, 'INVALID_ID', 'locationId path parameter is required.', null, event)
    }
    const parsed = parseJsonBody(event)
    if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
    const validation = validateLocationPayload(parsed.value, true)
    if (!validation.valid) {
      return fail(400, 'VALIDATION_ERROR', validation.errors.join(' '), validation.errors, event)
    }
    const claims = getAuthClaims(event)
    const location = await service.updateLocation(
      locationId,
      parsed.value,
      claims?.userId || 'admin'
    )
    if (!location) {
      return fail(404, 'LOCATION_NOT_FOUND', 'Parking zone not found.', null, event)
    }
    if (location.error) {
      return fail(location.error.status, location.error.code, location.error.message, null, event)
    }
    return ok({ location }, {}, 200, event)
  } catch (err) {
    logger.error('updateLocation failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to update parking zone.', null, event)
  }
}

export async function deleteLocationHandler(event) {
  const denied = requireAdmin(event)
  if (denied) return denied
  try {
    const locationId = event?.pathParameters?.locationId
    if (!locationId) {
      return fail(400, 'INVALID_ID', 'locationId path parameter is required.', null, event)
    }
    const claims = getAuthClaims(event)
    const result = await service.deleteLocation(locationId, claims?.userId || 'admin')
    if (!result) {
      return fail(404, 'LOCATION_NOT_FOUND', 'Parking zone not found.', null, event)
    }
    return ok(result, {}, 200, event)
  } catch (err) {
    logger.error('deleteLocation failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to delete parking zone.', null, event)
  }
}

export async function updateSlotStatusHandler(event) {
  const denied = requireAdmin(event)
  if (denied) return denied
  try {
    const locationId = event?.pathParameters?.locationId
    const slotId = event?.pathParameters?.slotId
    if (!locationId || !slotId) {
      return fail(400, 'INVALID_ID', 'locationId and slotId path parameters are required.', null, event)
    }
    const parsed = parseJsonBody(event)
    if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
    if (!validateSlotStatus(parsed.value.status)) {
      return fail(400, 'INVALID_SLOT_STATUS', 'Unsupported slot status.', null, event)
    }
    const claims = getAuthClaims(event)
    const slot = await service.updateSlotStatus(
      locationId,
      slotId,
      parsed.value.status,
      parsed.value.note || '',
      claims?.userId || 'admin'
    )
    return ok({ slot }, {}, 200, event)
  } catch (err) {
    logger.error('updateSlotStatus failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to update slot status.', null, event)
  }
}

export async function getActivityLogHandler(event) {
  const denied = requireAdmin(event)
  if (denied) return denied
  try {
    const rawLimit = Number.parseInt(
      String(event?.queryStringParameters?.limit ?? '50'),
      10
    )
    const limit = Number.isFinite(rawLimit)
      ? Math.max(1, Math.min(100, rawLimit))
      : 50
    const list = await service.getActivityLog(limit)
    return ok(list, { count: list.length }, 200, event)
  } catch (err) {
    logger.error('getActivityLog failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to fetch activity log.', null, event)
  }
}
