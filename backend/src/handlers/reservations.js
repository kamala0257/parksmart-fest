import { createDynamoRepository } from '../repositories/dynamoRepository.js'
import { createReservationService } from '../services/reservationService.js'
import { getAuthClaims, isAdminRequest } from '../middleware/auth.js'
import { validateReservationPayload } from '../middleware/validators.js'
import { ok, fail, parseJsonBody } from '../middleware/http.js'
import { logger } from '../middleware/logger.js'

const service = createReservationService(createDynamoRepository())

export async function createReservationHandler(event) {
  try {
    const parsed = parseJsonBody(event)
    if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)

    const validation = validateReservationPayload(parsed.value)
    if (!validation.valid) {
      return fail(400, 'VALIDATION_ERROR', validation.errors.join(' '), validation.errors, event)
    }

    const claims = getAuthClaims(event)
    const result = await service.createReservation(
      validation.normalized,
      claims?.userId || null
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
  try {
    const bookingId = event?.pathParameters?.bookingId
    if (!bookingId) {
      return fail(400, 'INVALID_ID', 'bookingId path parameter is required.', null, event)
    }
    const parsed = parseJsonBody(event)
    if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)

    const actor = isAdminRequest(event) ? 'admin' : 'visitor'
    const result = await service.cancelReservation(
      bookingId,
      parsed.value.reason || `Cancelled by ${actor}`,
      actor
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
  try {
    const qs = event?.queryStringParameters || {}
    const list = await service.listReservations({
      status: qs.status,
      locationId: qs.locationId,
      query: qs.query
    })
    return ok(list, { count: list.length }, 200, event)
  } catch (err) {
    logger.error('getReservations failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to load reservations.', null, event)
  }
}
