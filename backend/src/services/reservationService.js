import { randomUUID } from 'node:crypto'
import { awsConfig } from '../config/awsConfig.js'
import { isArrivalDateTimeInFuture } from '../middleware/validators.js'
import { makeActivityRecord } from './parkingService.js'

export function buildBookingId(now = new Date()) {
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, '')
  const suffix = randomUUID().slice(0, 6).toUpperCase()
  return `PSF-${datePart}-${suffix}`
}

export function createReservationService(repo) {
  return {
    async createReservation(payload, userId = null, now = new Date()) {
      if (!isArrivalDateTimeInFuture(payload.arrivalDate, payload.arrivalTime, now)) {
        return {
          error: {
            status: 400,
            code: 'INVALID_ARRIVAL_TIME',
            message: 'Arrival date and time must be in the future.'
          }
        }
      }

      const location = await repo.getLocationById(payload.locationId)
      if (!location) {
        return { error: { status: 404, code: 'LOCATION_NOT_FOUND', message: 'Parking zone not found.' } }
      }
      if (location.status !== 'open') {
        return { error: { status: 409, code: 'ZONE_UNAVAILABLE', message: `Zone is currently ${location.status}.` } }
      }
      if (location.occupiedSlots >= location.totalSlots) {
        return { error: { status: 409, code: 'ZONE_FULL', message: 'Parking zone is full.' } }
      }

      if (typeof repo.queryReservationsByVehicleDate === 'function') {
        const existingForVehicle = await repo.queryReservationsByVehicleDate(
          payload.vehicleNumber,
          payload.arrivalDate
        )
        const hasDuplicate = existingForVehicle.some(
          (item) =>
            (item.status === 'Confirmed' || item.status === 'Checked In') &&
            String(item.locationId) === String(location.locationId)
        )
        if (hasDuplicate) {
          return {
            error: {
              status: 409,
              code: 'DUPLICATE_BOOKING',
              message: `Vehicle ${payload.vehicleNumber} already has an active reservation at ${location.name} on ${payload.arrivalDate}.`
            }
          }
        }
      }

      const bookingId = buildBookingId(now)
      const expiresAtEpoch =
        Math.floor(now.getTime() / 1000) + awsConfig.arrivalWindowMinutes * 60

      const booking = {
        bookingId,
        userId: userId || 'anonymous',
        visitorName: payload.visitorName,
        visitorPhone: payload.visitorPhone || '',
        vehicleNumber: payload.vehicleNumber,
        vehicleType: payload.vehicleType,
        locationId: String(location.locationId),
        locationName: location.name,
        locationAddress: location.address,
        slotId: payload.slotId || null,
        arrivalDate: payload.arrivalDate,
        arrivalTime: payload.arrivalTime,
        arrivalWindowMinutes: awsConfig.arrivalWindowMinutes,
        expiresAtEpoch,
        accessibilityRequested: Boolean(payload.accessibilityRequested),
        status: 'Confirmed',
        isDemoReservation: false,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString()
      }

      const activityEvent = makeActivityRecord(
        'RESERVATION_CREATED',
        `Reservation ${bookingId} created for ${location.name}${booking.slotId ? ` (${booking.slotId})` : ''}.`,
        { bookingId, locationId: booking.locationId, slotId: booking.slotId },
        userId || 'visitor'
      )

      try {
        await repo.createReservationTransaction({
          booking,
          location,
          slotId: booking.slotId,
          activityEvent
        })
        return { booking }
      } catch (err) {
        if (err?.name === 'TransactionCanceledException') {
          return {
            error: {
              status: 409,
              code: 'SLOT_ALREADY_RESERVED',
              message:
                'Reservation conflict: the slot or zone capacity changed simultaneously. Please choose another slot.'
            }
          }
        }
        throw err
      }
    },

    async cancelReservation(bookingId, reason = 'Cancelled', requester = null) {
      const booking = await repo.getReservationById(bookingId)
      if (!booking) {
        return { error: { status: 404, code: 'RESERVATION_NOT_FOUND', message: 'Reservation not found.' } }
      }

      const isAdmin =
        typeof requester === 'object' && requester !== null
          ? Boolean(requester.isAdmin)
          : requester === 'admin'
      const requesterId =
        typeof requester === 'object' && requester !== null
          ? requester.userId
          : null

      if (!isAdmin) {
        const isOwner =
          Boolean(requesterId) &&
          Boolean(booking.userId) &&
          booking.userId !== 'anonymous' &&
          booking.userId === requesterId
        if (!isOwner) {
          return {
            error: {
              status: 403,
              code: 'FORBIDDEN',
              message: 'You are not authorized to cancel this reservation.'
            }
          }
        }
      }

      const actor = isAdmin ? 'admin' : 'visitor'

      if (booking.status !== 'Confirmed') {
        return { error: { status: 409, code: 'ALREADY_CANCELLED', message: 'Reservation is not active.' } }
      }

      const activityEvent = makeActivityRecord(
        'RESERVATION_CANCELLED',
        `Reservation ${bookingId} cancelled by ${actor}.`,
        { bookingId, locationId: booking.locationId, slotId: booking.slotId },
        requesterId || actor
      )

      try {
        const updated = await repo.cancelReservationTransaction({
          booking,
          reason,
          actor,
          activityEvent
        })
        return { booking: updated }
      } catch (err) {
        if (err?.name === 'TransactionCanceledException') {
          return {
            error: {
              status: 409,
              code: 'CANCEL_CONFLICT',
              message: 'Reservation could not be cancelled due to a concurrent state change.'
            }
          }
        }
        throw err
      }
    },

    async listReservations(filters = {}, requester = null) {
      let list = await repo.listReservations(filters)
      if (requester && !requester.isAdmin) {
        if (!requester.userId) return []
        list = list.filter(
          (item) =>
            item.userId &&
            item.userId !== 'anonymous' &&
            item.userId === requester.userId
        )
      }
      if (filters.status && filters.status !== 'All') {
        list = list.filter((item) => item.status === filters.status)
      }
      if (filters.query) {
        const q = String(filters.query).toLowerCase()
        list = list.filter((item) =>
          `${item.bookingId} ${item.visitorName} ${item.vehicleNumber} ${item.locationName}`
            .toLowerCase()
            .includes(q)
        )
      }
      return list
    }
  }
}
