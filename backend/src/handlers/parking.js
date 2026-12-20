import { createDynamoRepository } from '../repositories/dynamoRepository.js'
import { createParkingService } from '../services/parkingService.js'
import { ok, fail, parseJsonBody } from '../middleware/http.js'
import { logger } from '../middleware/logger.js'

const service = createParkingService(createDynamoRepository())

export async function getLocationsHandler(event) {
  try {
    const locations = await service.listLocations()
    return ok(locations, { count: locations.length }, 200, event)
  } catch (err) {
    logger.error('getLocations failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to fetch parking locations.', null, event)
  }
}

export async function getLocationByIdHandler(event) {
  try {
    const locationId = event?.pathParameters?.locationId
    if (!locationId) {
      return fail(400, 'INVALID_ID', 'locationId path parameter is required.', null, event)
    }
    const location = await service.getLocation(locationId)
    if (!location) {
      return fail(404, 'LOCATION_NOT_FOUND', 'Parking zone not found.', null, event)
    }
    return ok(location, {}, 200, event)
  } catch (err) {
    logger.error('getLocationById failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to fetch parking zone details.', null, event)
  }
}

export async function getSlotAvailabilityHandler(event) {
  try {
    const locationId = event?.pathParameters?.locationId
    if (!locationId) {
      return fail(400, 'INVALID_ID', 'locationId path parameter is required.', null, event)
    }
    const availability = await service.getSlotAvailability(locationId)
    if (!availability) {
      return fail(404, 'LOCATION_NOT_FOUND', 'Parking zone not found.', null, event)
    }
    return ok(availability, {}, 200, event)
  } catch (err) {
    logger.error('getSlotAvailability failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to fetch slot availability.', null, event)
  }
}

export async function updateExitStatusHandler(event) {
  try {
    const locationId = event?.pathParameters?.locationId
    const exitId = event?.pathParameters?.exitId
    const body = parseJsonBody(event)
    if (!body.ok) return fail(400, 'INVALID_JSON', body.error, null, event)
    if (!locationId || !exitId) {
      return fail(400, 'INVALID_ID', 'locationId and exitId are required.', null, event)
    }
    const updated = await service.reportExitStatus(
      locationId,
      exitId,
      body.value.status,
      body.value.note || ''
    )
    if (!updated) {
      return fail(404, 'LOCATION_NOT_FOUND', 'Parking zone not found.', null, event)
    }
    return ok({ location: updated }, {}, 200, event)
  } catch (err) {
    logger.error('updateExitStatus failed', { error: err.message })
    return fail(500, 'INTERNAL_ERROR', 'Unable to update exit status.', null, event)
  }
}
