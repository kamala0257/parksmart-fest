import { createDynamoRepository } from '../repositories/dynamoRepository.js'
import { createReservationService } from '../services/reservationService.js'
import { getAuthClaims, isAdminRequest } from '../middleware/auth.js'
import { validateReservationPayload } from '../middleware/validators.js'
import { ok, fail, parseJsonBody } from '../middleware/http.js'
import { logger } from '../middleware/logger.js'

const service = createReservationService(createDynamoRepository())

export async function createReservationHandler(event) {
  const claims = getAuthClaims(event)
  if (!claims?.userId) {
    return fail(
      401,
      'UNAUTHENTICATED',
      'Authentication is required to create a reservation.',
      null,
      event
    )
  }
  try {
    const parsed = parseJsonBody(event)
    if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)

    const validation = validateReservationPayload(parsed.value)
    if (!validation.valid) {
      return fail(400, 'VALIDATION_ERROR', validation.errors.join(' '), validation.errors, event)
    }

    const result = await service.createReservation(
      validation.normalized,
      claims.userId
    )
    if (result.error) {
      return fail(result.error.status, result.error.code, result.error.message, null, event)
    }
    return ok({ booking: result.booking }, {}, 201, event)
  } catch (err) {
    logger.error('createReservation failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to create reservation.', null, event)
  }
}

export async function cancelReservationHandler(event) {
  const claims = getAuthClaims(event)
  if (!claims?.userId) {
    return fail(
      401,
      'UNAUTHENTICATED',
      'Authentication is required to cancel a reservation.',
      null,
      event
    )
  }
  try {
    const bookingId = event?.pathParameters?.bookingId
    if (!bookingId) {
      return fail(400, 'INVALID_ID', 'bookingId path parameter is required.', null, event)
    }
    const parsed = parseJsonBody(event)
    if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)

    const isAdmin = isAdminRequest(event)
    const actorLabel = isAdmin ? 'admin' : 'visitor'
    const result = await service.cancelReservation(
      bookingId,
      parsed.value.reason || `Cancelled by ${actorLabel}`,
      { userId: claims.userId, isAdmin }
    )
    if (result.error) {
      return fail(result.error.status, result.error.code, result.error.message, null, event)
    }
    return ok({ booking: result.booking }, {}, 200, event)
  } catch (err) {
    logger.error('cancelReservation failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to cancel reservation.', null, event)
  }
}

export async function getReservationsHandler(event) {
  const claims = getAuthClaims(event)
  if (!claims?.userId) {
    return fail(
      401,
      'UNAUTHENTICATED',
      'Authentication is required to view reservations.',
      null,
      event
    )
  }
  try {
    const qs = event?.queryStringParameters || {}
    const isAdmin = isAdminRequest(event)
    const list = await service.listReservations(
      {
        status: qs.status,
        locationId: qs.locationId,
        query: qs.query
      },
      { userId: claims.userId, isAdmin }
    )
    return ok(list, { count: list.length }, 200, event)
  } catch (err) {
    logger.error('getReservations failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to load reservations.', null, event)
  }
}
