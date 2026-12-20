import { appConfig } from '../config/appConfig.js'
import {
  loadParkingLocations,
  saveParkingLocations,
  loadReservations,
  saveReservations,
  loadWaitlist,
  saveWaitlist,
  loadNotifications,
  saveNotifications,
  loadSafetyReports,
  saveSafetyReports,
  loadParkedVehicles,
  saveParkedVehicles,
  loadActivityLog,
  saveActivityLog,
  createActivityEvent,
  normalizeParkingLocation
} from './storageService.js'
import {
  buildVisualSlots,
  evaluateZoneRecommendation,
  extractBookingIdFromInput,
  generateBookingId,
  getTodayDateString,
  getZoneMetrics,
  isArrivalDateTimeValid,
  validateRegistrationNumber
} from '../utils/parkingMetrics.js'
import { getArrivalEpoch, isReservationExpired } from '../utils/analytics.js'
import { forecastDemand } from '../features/festcast/festcastEngine.js'
import {
  ALERT_SOURCES,
  maybeTriggerBrowserAlert,
  normalizeNotification
} from './notificationService.js'

function ok(data, meta = {}) {
  return {
    ok: true,
    data,
    error: null,
    meta: {
      mode: 'demo',
      isSimulated: true,
      timestamp: new Date().toISOString(),
      ...meta
    }
  }
}

function fail(code, message, status = 400, details = null) {
  return {
    ok: false,
    data: null,
    error: { code, message, status, retryable: false, details },
    meta: {
      mode: 'demo',
      isSimulated: true,
      timestamp: new Date().toISOString()
    }
  }
}

function recordActivity(type, message, details = {}) {
  const log = loadActivityLog()
  const entry = createActivityEvent(type, message, details)
  const updated = [entry, ...log].slice(0, 100)
  saveActivityLog(updated)
  return entry
}

function pushNotification({
  type,
  title,
  message,
  locationId = null,
  bookingId = null,
  dedupeKey = null,
  category = null,
  priority = null,
  source = ALERT_SOURCES.SIMULATED
}) {
  const existing = loadNotifications()
  if (dedupeKey && existing.some((item) => item.dedupeKey === dedupeKey)) {
    return existing
  }
  const entry = {
    ...normalizeNotification({
      type,
      title,
      message,
      category,
      priority,
      source,
      locationId,
      bookingId
    }),
    dedupeKey,
    read: false,
    channel: 'in-app-local'
  }
  const next = [entry, ...existing].slice(0, 120)
  saveNotifications(next)
  maybeTriggerBrowserAlert(entry)
  return next
}

function syncArrivalReminders(reservations) {
  const now = new Date()
  const nowMs = now.getTime()
  let notifications = loadNotifications()

  for (const booking of reservations) {
    if (booking.status !== 'Confirmed') continue
    const arrivalMs = getArrivalEpoch(booking)
    if (arrivalMs === null) continue
    const diffMinutes = (arrivalMs - nowMs) / 60000
    // Remind when scheduled arrival is within the next 60 minutes (or currently within arrival window)
    if (diffMinutes <= 60 && diffMinutes >= -(booking.arrivalWindowMinutes || appConfig.arrivalWindowMinutes)) {
      const dedupeKey = `REMINDER-${booking.bookingId}`
      if (!notifications.some((n) => n.dedupeKey === dedupeKey)) {
        notifications = pushNotification({
          type: 'ARRIVAL_REMINDER',
          title: 'Upcoming Parking Arrival',
          message: `Reminder: Reservation ${booking.bookingId} at ${booking.locationName}${booking.slotId ? ` (slot ${booking.slotId})` : ''} is scheduled for ${booking.arrivalDate} at ${booking.arrivalTime}.`,
          locationId: booking.locationId,
          bookingId: booking.bookingId,
          dedupeKey
        })
      }
    }
  }
  return notifications
}

function computeWaitlistWithPositions(waitlist) {
  const activeCounters = new Map()
  // Assign FIFO positions based on createdAt ascending among Waiting / Slot Available entries
  const ordered = [...waitlist].sort((a, b) =>
    String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
  )
  const positionById = new Map()

  for (const item of ordered) {
    if (item.status === 'Waiting' || item.status === 'Slot Available') {
      const key = String(item.locationId)
      const nextPos = (activeCounters.get(key) || 0) + 1
      activeCounters.set(key, nextPos)
      positionById.set(item.waitlistId, nextPos)
    }
  }

  return waitlist.map((item) => ({
    ...item,
    position: positionById.get(item.waitlistId) ?? null
  }))
}

function promoteWaitlistForLocation(location) {
  if (!location || location.status !== 'open') return loadWaitlist()
  const metrics = getZoneMetrics(location)
  if (metrics.availableSlots <= 0) return loadWaitlist()

  const waitlist = loadWaitlist()
  const alreadyNotifiedCount = waitlist.filter(
    (item) =>
      String(item.locationId) === String(location.id) &&
      item.status === 'Slot Available'
  ).length

  let slotsToOffer = Math.max(0, metrics.availableSlots - alreadyNotifiedCount)
  if (slotsToOffer <= 0) return waitlist

  let changed = false
  const orderedIds = [...waitlist]
    .filter(
      (item) =>
        String(item.locationId) === String(location.id) &&
        item.status === 'Waiting'
    )
    .sort((a, b) =>
      String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    )
    .slice(0, slotsToOffer)
    .map((item) => item.waitlistId)

  if (orderedIds.length === 0) return waitlist

  const now = new Date().toISOString()
  const offerSet = new Set(orderedIds)
  const updatedWaitlist = waitlist.map((item) => {
    if (!offerSet.has(item.waitlistId)) return item
    changed = true
    pushNotification({
      type: 'WAITLIST_SLOT_AVAILABLE',
      title: 'Waitlist Slot Available!',
      message: `Good news for ${item.visitorName} (${item.vehicleNumber}): a slot opened at ${location.name}. Reserve now before capacity fills.`,
      locationId: location.id,
      dedupeKey: `WL-AVAIL-${item.waitlistId}-${metrics.availableSlots}`
    })
    recordActivity(
      'WAITLIST_NOTIFIED',
      `Notified waitlist entry ${item.waitlistId} (${item.vehicleNumber}) that ${location.name} has an open slot.`,
      { waitlistId: item.waitlistId, locationId: location.id }
    )
    return {
      ...item,
      status: 'Slot Available',
      notifiedAt: now,
      updatedAt: now
    }
  })

  if (changed) {
    saveWaitlist(updatedWaitlist)
  }
  return updatedWaitlist
}

function findLocationIndex(locations, locationId) {
  return locations.findIndex((loc) => String(loc.id) === String(locationId))
}

/**
 * Local localStorage-backed implementation of the ParkSmart backend contract.
 * Keeps data consistent and clearly marks every response as simulated demo data.
 */
export const demoProvider = {
  async getLocations() {
    return ok(loadParkingLocations())
  },

  async getLocationById(locationId) {
    const locations = loadParkingLocations()
    const match = locations.find((loc) => String(loc.id) === String(locationId))
    if (!match) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }
    return ok(match)
  },

  async getSlotAvailability(locationId) {
    const locations = loadParkingLocations()
    const match = locations.find((loc) => String(loc.id) === String(locationId))
    if (!match) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }
    const metrics = getZoneMetrics(match)
    const slots = buildVisualSlots(match)
    return ok({
      locationId: match.id,
      locationName: match.name,
      status: match.status,
      metrics,
      slots
    })
  },

  async createReservation(payload) {
    const locations = loadParkingLocations()
    const reservations = loadReservations()

    const index = findLocationIndex(locations, payload?.locationId)
    if (index === -1) {
      return fail('LOCATION_NOT_FOUND', 'Parking location not found.', 404)
    }

    const location = locations[index]

    if (location.status === 'blocked' || location.status === 'maintenance') {
      return fail(
        'ZONE_UNAVAILABLE',
        `This parking zone is currently ${location.status}.`,
        409
      )
    }

    const visitorName = String(payload?.visitorName || '').trim()
    if (visitorName.length < 2) {
      return fail('INVALID_NAME', 'Please enter a valid full name.', 400)
    }

    const { cleaned: vehicleNumber, isValid: isValidPlate } =
      validateRegistrationNumber(payload?.vehicleNumber)
    if (!isValidPlate) {
      return fail(
        'INVALID_VEHICLE_NUMBER',
        'Enter a valid vehicle registration number (5-12 letters/numbers).',
        400
      )
    }

    const arrivalDate = String(payload?.arrivalDate || '').trim()
    const arrivalTime = String(payload?.arrivalTime || '').trim()
    if (!isArrivalDateTimeValid(arrivalDate, arrivalTime)) {
      return fail(
        'INVALID_ARRIVAL_TIME',
        'Arrival date and time must be in the future.',
        400
      )
    }

    const vehicleType = String(payload?.vehicleType || 'Car')
    const metrics = getZoneMetrics(location)
    if (metrics.availableSlots <= 0) {
      return fail('ZONE_FULL', 'Sorry, this parking zone is full. You can join the waitlist.', 409)
    }

    const slotId = payload?.slotId ? String(payload.slotId).trim().toUpperCase() : null

    if (slotId) {
      const slots = buildVisualSlots(location)
      const slot = slots.find((item) => item.id === slotId)
      if (!slot) {
        return fail('SLOT_NOT_FOUND', `Parking slot ${slotId} does not exist.`, 404)
      }
      if (slot.status !== 'available') {
        return fail(
          'SLOT_UNAVAILABLE',
          `Slot ${slotId} is currently ${slot.status} and cannot be reserved.`,
          409
        )
      }
      const activeSlotConflict = reservations.some(
        (b) =>
          (b.status === 'Confirmed' || b.status === 'Checked In') &&
          String(b.locationId) === String(location.id) &&
          b.slotId === slotId
      )
      if (metrics.reservedSlotIds.includes(slotId) || activeSlotConflict) {
        return fail(
          'SLOT_ALREADY_RESERVED',
          `Slot ${slotId} has already been allocated.`,
          409
        )
      }
    }

    const duplicateVehicle = reservations.find(
      (booking) =>
        (booking.status === 'Confirmed' || booking.status === 'Checked In') &&
        String(booking.locationId) === String(location.id) &&
        booking.arrivalDate === arrivalDate &&
        String(booking.vehicleNumber || '').toUpperCase() === vehicleNumber
    )

    if (duplicateVehicle) {
      return fail(
        'DUPLICATE_BOOKING',
        `Vehicle ${vehicleNumber} already has an active reservation (${duplicateVehicle.bookingId}) at this zone on ${arrivalDate}.`,
        409
      )
    }

    const now = new Date()
    const booking = {
      bookingId: generateBookingId(now),
      visitorName,
      visitorPhone: String(payload?.visitorPhone || '').trim(),
      vehicleNumber,
      vehicleType,
      arrivalDate,
      arrivalTime,
      arrivalWindowMinutes: appConfig.arrivalWindowMinutes,
      locationId: location.id,
      locationName: location.name,
      locationAddress: location.address,
      slotId,
      accessibilityRequested: Boolean(payload?.accessibilityRequested),
      status: 'Confirmed',
      isDemoReservation: true,
      createdAt: now.toISOString(),
      updatedAt: now.toISOString()
    }

    const updatedLocation = normalizeParkingLocation({
      ...location,
      occupiedSlots: Math.min(location.totalSlots, location.occupiedSlots + 1),
      reservedCount: metrics.reservedSlots + 1,
      reservedSlotIds: slotId
        ? [...metrics.reservedSlotIds, slotId]
        : metrics.reservedSlotIds,
      updatedAt: now.toISOString()
    })

    const nextLocations = [...locations]
    nextLocations[index] = updatedLocation
    const nextReservations = [booking, ...reservations]

    // Fulfill any matching active waitlist entry for the same vehicle + zone
    const waitlist = loadWaitlist()
    let nextWaitlist = waitlist
    const matchingWl = waitlist.find(
      (w) =>
        (w.status === 'Waiting' || w.status === 'Slot Available') &&
        String(w.locationId) === String(location.id) &&
        String(w.vehicleNumber || '').toUpperCase() === vehicleNumber
    )
    if (matchingWl) {
      nextWaitlist = waitlist.map((w) =>
        w.waitlistId === matchingWl.waitlistId
          ? { ...w, status: 'Fulfilled', bookingId: booking.bookingId, updatedAt: now.toISOString() }
          : w
      )
      saveWaitlist(nextWaitlist)
    }

    saveParkingLocations(nextLocations)
    saveReservations(nextReservations)
    const nextNotifications = pushNotification({
      type: 'RESERVATION_CONFIRMED',
      title: 'Reservation Confirmed',
      message: `Booking ${booking.bookingId} confirmed at ${location.name}${slotId ? ` (slot ${slotId})` : ''} for ${arrivalDate} at ${arrivalTime}.`,
      locationId: location.id,
      bookingId: booking.bookingId
    })
    recordActivity(
      'RESERVATION_CREATED',
      `Reservation ${booking.bookingId} created for ${location.name}${slotId ? ` (slot ${slotId})` : ''}.`,
      { bookingId: booking.bookingId, locationId: location.id, slotId }
    )

    return ok({
      booking,
      location: updatedLocation,
      locations: nextLocations,
      reservations: nextReservations,
      waitlist: computeWaitlistWithPositions(nextWaitlist),
      notifications: nextNotifications
    })
  },

  async cancelReservation(bookingId, reason = 'Cancelled by visitor', actor = 'visitor') {
    const normalizedId = extractBookingIdFromInput(bookingId)
    const reservations = loadReservations()
    const bookingIndex = reservations.findIndex(
      (item) => item.bookingId === normalizedId
    )
    if (bookingIndex === -1) {
      return fail('RESERVATION_NOT_FOUND', 'Reservation not found.', 404)
    }

    const booking = reservations[bookingIndex]
    if (booking.status === 'Cancelled') {
      return fail('ALREADY_CANCELLED', 'This reservation is already cancelled.', 409)
    }
    if (booking.status === 'Checked In' || booking.status === 'Checked Out') {
      return fail(
        'CANNOT_CANCEL_ACTIVE_OR_COMPLETED',
        `Cannot cancel a reservation that is already ${booking.status}.`,
        409
      )
    }

    const now = new Date().toISOString()
    const updatedBooking = {
      ...booking,
      status: 'Cancelled',
      cancelledAt: now,
      cancelledBy: actor,
      cancellationReason: String(reason || '').trim(),
      updatedAt: now
    }

    const nextReservations = [...reservations]
    nextReservations[bookingIndex] = updatedBooking

    const locations = loadParkingLocations()
    const locationIndex = findLocationIndex(locations, booking.locationId)
    let nextLocations = locations
    let nextWaitlist = loadWaitlist()

    if (locationIndex !== -1) {
      const location = locations[locationIndex]
      const currentMetrics = getZoneMetrics(location)
      const nextReservedIds = booking.slotId
        ? (location.reservedSlotIds || []).filter((id) => id !== booking.slotId)
        : location.reservedSlotIds || []
      const nextReservedCount = Math.max(
        nextReservedIds.length,
        currentMetrics.reservedSlots - 1
      )
      const nextOverrides = { ...(location.slotOverrides || {}) }
      if (booking.slotId && nextOverrides[booking.slotId] === 'reserved') {
        delete nextOverrides[booking.slotId]
      }

      const updatedLocation = normalizeParkingLocation({
        ...location,
        reservedSlotIds: nextReservedIds,
        reservedCount: nextReservedCount,
        slotOverrides: nextOverrides,
        occupiedSlots: Math.max(nextReservedCount, location.occupiedSlots - 1),
        updatedAt: now
      })

      nextLocations = [...locations]
      nextLocations[locationIndex] = updatedLocation
      saveParkingLocations(nextLocations)
      nextWaitlist = promoteWaitlistForLocation(updatedLocation)
    }

    saveReservations(nextReservations)
    const nextNotifications = pushNotification({
      type: 'RESERVATION_CANCELLED',
      title: 'Reservation Cancelled',
      message: `Reservation ${booking.bookingId} at ${booking.locationName} was cancelled (${actor}).`,
      locationId: booking.locationId,
      bookingId: booking.bookingId
    })
    recordActivity(
      'RESERVATION_CANCELLED',
      `Reservation ${booking.bookingId} cancelled by ${actor}${booking.slotId ? ` (released ${booking.slotId})` : ''}.`,
      { bookingId: booking.bookingId, locationId: booking.locationId, actor }
    )

    return ok({
      booking: updatedBooking,
      reservations: nextReservations,
      locations: nextLocations,
      waitlist: computeWaitlistWithPositions(nextWaitlist),
      notifications: nextNotifications
    })
  },

  async verifyReservation(bookingInput) {
    const bookingId = extractBookingIdFromInput(bookingInput)
    if (!bookingId) {
      return fail('INVALID_BOOKING_ID', 'Enter or scan a valid Booking ID.', 400)
    }

    const reservations = loadReservations()
    const booking = reservations.find((item) => item.bookingId === bookingId)
    if (!booking) {
      return fail(
        'RESERVATION_NOT_FOUND',
        `No reservation found for ID "${bookingId}".`,
        404
      )
    }

    const expired = isReservationExpired(booking)
    let eligible = booking.status === 'Confirmed' && !expired
    let reason = ''

    if (booking.status === 'Cancelled') {
      eligible = false
      reason = 'This reservation was cancelled and cannot be checked in.'
    } else if (booking.status === 'Checked In') {
      eligible = false
      reason = 'Vehicle is already checked in (duplicate check-in blocked).'
    } else if (booking.status === 'Checked Out') {
      eligible = false
      reason = 'This reservation has already been checked out.'
    } else if (expired) {
      eligible = false
      reason = `Reservation expired past its ${booking.arrivalWindowMinutes || appConfig.arrivalWindowMinutes}-minute arrival window.`
    } else if (booking.status === 'Confirmed') {
      reason = 'Valid confirmed reservation ready for check-in.'
    }

    return ok({ booking, eligible, expired, reason })
  },

  async checkInReservation(bookingInput) {
    const verification = await this.verifyReservation(bookingInput)
    if (!verification.ok) return verification

    const { booking, eligible, reason } = verification.data
    if (!eligible) {
      return fail('CHECKIN_NOT_ALLOWED', reason, 409, { booking })
    }

    const locations = loadParkingLocations()
    const locationIndex = findLocationIndex(locations, booking.locationId)
    if (locationIndex === -1) {
      return fail('LOCATION_NOT_FOUND', 'Associated parking zone no longer exists.', 404)
    }

    const location = locations[locationIndex]
    if (location.status === 'blocked' || location.status === 'maintenance') {
      return fail(
        'ZONE_UNAVAILABLE',
        `Cannot check in while ${location.name} is ${location.status}.`,
        409
      )
    }

    const now = new Date().toISOString()
    const reservations = loadReservations()
    const updatedBooking = {
      ...booking,
      status: 'Checked In',
      checkedInAt: now,
      updatedAt: now
    }
    const nextReservations = reservations.map((item) =>
      item.bookingId === booking.bookingId ? updatedBooking : item
    )

    const currentMetrics = getZoneMetrics(location)
    const nextReservedIds = booking.slotId
      ? (location.reservedSlotIds || []).filter((id) => id !== booking.slotId)
      : location.reservedSlotIds || []
    const nextReservedCount = Math.max(
      nextReservedIds.length,
      currentMetrics.reservedSlots - 1
    )
    const nextOverrides = { ...(location.slotOverrides || {}) }
    if (booking.slotId) {
      nextOverrides[booking.slotId] = 'occupied'
    }

    // Reservation already held 1 slot in occupiedSlots, so total occupiedSlots stays unchanged
    const updatedLocation = normalizeParkingLocation({
      ...location,
      reservedSlotIds: nextReservedIds,
      reservedCount: nextReservedCount,
      slotOverrides: nextOverrides,
      occupiedSlots: Math.max(nextReservedCount, location.occupiedSlots),
      updatedAt: now
    })

    const nextLocations = [...locations]
    nextLocations[locationIndex] = updatedLocation
    saveParkingLocations(nextLocations)
    saveReservations(nextReservations)

    const nextNotifications = pushNotification({
      type: 'CHECK_IN_COMPLETED',
      title: 'Vehicle Checked In',
      message: `${booking.vehicleNumber} (${booking.bookingId}) checked in at ${location.name}${booking.slotId ? ` · Slot ${booking.slotId}` : ''}.`,
      locationId: location.id,
      bookingId: booking.bookingId
    })

    recordActivity(
      'VEHICLE_CHECKED_IN',
      `Checked in ${booking.bookingId} (${booking.vehicleNumber}) at ${location.name}.`,
      { bookingId: booking.bookingId, locationId: location.id, slotId: booking.slotId }
    )

    return ok({
      booking: updatedBooking,
      location: updatedLocation,
      locations: nextLocations,
      reservations: nextReservations,
      notifications: nextNotifications
    })
  },

  async checkOutVehicle(bookingId) {
    const normalizedId = extractBookingIdFromInput(bookingId)
    const reservations = loadReservations()
    const bookingIndex = reservations.findIndex(
      (item) => item.bookingId === normalizedId
    )
    if (bookingIndex === -1) {
      return fail('RESERVATION_NOT_FOUND', 'Booking or gate entry not found.', 404)
    }

    const booking = reservations[bookingIndex]
    if (booking.status !== 'Checked In') {
      return fail(
        'NOT_CHECKED_IN',
        `Cannot check out: current status is "${booking.status}".`,
        409
      )
    }

    const now = new Date().toISOString()
    const updatedBooking = {
      ...booking,
      status: 'Checked Out',
      checkedOutAt: now,
      updatedAt: now
    }
    const nextReservations = [...reservations]
    nextReservations[bookingIndex] = updatedBooking

    const locations = loadParkingLocations()
    const locationIndex = findLocationIndex(locations, booking.locationId)
    let nextLocations = locations
    let nextWaitlist = loadWaitlist()

    if (locationIndex !== -1) {
      const location = locations[locationIndex]
      const currentMetrics = getZoneMetrics(location)
      const nextOverrides = { ...(location.slotOverrides || {}) }
      if (booking.slotId && nextOverrides[booking.slotId] === 'occupied') {
        delete nextOverrides[booking.slotId]
      }

      const updatedLocation = normalizeParkingLocation({
        ...location,
        slotOverrides: nextOverrides,
        occupiedSlots: Math.max(
          currentMetrics.reservedSlots,
          location.occupiedSlots - 1
        ),
        updatedAt: now
      })

      nextLocations = [...locations]
      nextLocations[locationIndex] = updatedLocation
      saveParkingLocations(nextLocations)
      nextWaitlist = promoteWaitlistForLocation(updatedLocation)
    }

    saveReservations(nextReservations)
    const nextNotifications = pushNotification({
      type: 'CHECK_OUT_COMPLETED',
      title: 'Vehicle Checked Out',
      message: `${booking.vehicleNumber} (${booking.bookingId}) checked out from ${booking.locationName}.`,
      locationId: booking.locationId,
      bookingId: booking.bookingId
    })
    recordActivity(
      'VEHICLE_CHECKED_OUT',
      `Checked out ${booking.bookingId} (${booking.vehicleNumber}) from ${booking.locationName}.`,
      { bookingId: booking.bookingId, locationId: booking.locationId }
    )

    return ok({
      booking: updatedBooking,
      locations: nextLocations,
      reservations: nextReservations,
      waitlist: computeWaitlistWithPositions(nextWaitlist),
      notifications: nextNotifications
    })
  },

  async registerWalkInEntry(payload) {
    const locations = loadParkingLocations()
    const reservations = loadReservations()
    const index = findLocationIndex(locations, payload?.locationId)
    if (index === -1) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }

    const location = locations[index]
    if (location.status !== 'open') {
      return fail(
        'ZONE_UNAVAILABLE',
        `Cannot register entry: ${location.name} is ${location.status}.`,
        409
      )
    }

    const metrics = getZoneMetrics(location)
    if (metrics.availableSlots <= 0) {
      return fail('ZONE_FULL', `${location.name} has no available capacity.`, 409)
    }

    const { cleaned: vehicleNumber, isValid } = validateRegistrationNumber(
      payload?.vehicleNumber
    )
    if (!isValid) {
      return fail(
        'INVALID_VEHICLE_NUMBER',
        'Enter a valid vehicle registration number (5-12 alphanumeric characters).',
        400
      )
    }

    const alreadyInside = reservations.find(
      (b) =>
        b.status === 'Checked In' &&
        String(b.locationId) === String(location.id) &&
        String(b.vehicleNumber || '').toUpperCase() === vehicleNumber
    )
    if (alreadyInside) {
      return fail(
        'DUPLICATE_ENTRY',
        `Vehicle ${vehicleNumber} is already checked in at ${location.name} (${alreadyInside.bookingId}).`,
        409
      )
    }

    const slotId = payload?.slotId ? String(payload.slotId).trim().toUpperCase() : null
    if (slotId) {
      const slot = buildVisualSlots(location).find((s) => s.id === slotId)
      if (!slot || slot.status !== 'available') {
        return fail(
          'SLOT_UNAVAILABLE',
          `Slot ${slotId} is not available for walk-in assignment.`,
          409
        )
      }
    }

    const now = new Date()
    const iso = now.toISOString()
    const gateEntry = {
      bookingId: `PSF-GATE-${now.getTime().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      visitorName: String(payload?.visitorName || '').trim() || 'Walk-In Visitor',
      visitorPhone: '',
      vehicleNumber,
      vehicleType: String(payload?.vehicleType || 'Car'),
      arrivalDate: getTodayDateString(now),
      arrivalTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      arrivalWindowMinutes: appConfig.arrivalWindowMinutes,
      locationId: location.id,
      locationName: location.name,
      locationAddress: location.address,
      slotId,
      isWalkIn: true,
      status: 'Checked In',
      checkedInAt: iso,
      isDemoReservation: true,
      createdAt: iso,
      updatedAt: iso
    }

    const nextOverrides = { ...(location.slotOverrides || {}) }
    if (slotId) {
      nextOverrides[slotId] = 'occupied'
    }

    const updatedLocation = normalizeParkingLocation({
      ...location,
      occupiedSlots: Math.min(location.totalSlots, location.occupiedSlots + 1),
      slotOverrides: nextOverrides,
      updatedAt: iso
    })

    const nextLocations = [...locations]
    nextLocations[index] = updatedLocation
    const nextReservations = [gateEntry, ...reservations]

    saveParkingLocations(nextLocations)
    saveReservations(nextReservations)
    recordActivity(
      'WALK_IN_ENTRY',
      `Registered walk-in entry ${gateEntry.bookingId} (${vehicleNumber}) at ${location.name}${slotId ? ` · Slot ${slotId}` : ''}.`,
      { bookingId: gateEntry.bookingId, locationId: location.id }
    )

    return ok({
      booking: gateEntry,
      location: updatedLocation,
      locations: nextLocations,
      reservations: nextReservations
    })
  },

  async getReservations(filters = {}) {
    let list = loadReservations()
    if (filters.status && filters.status !== 'All') {
      list = list.filter((item) => item.status === filters.status)
    }
    if (filters.locationId) {
      list = list.filter(
        (item) => String(item.locationId) === String(filters.locationId)
      )
    }
    if (filters.query) {
      const q = String(filters.query).trim().toLowerCase()
      list = list.filter((item) =>
        `${item.bookingId} ${item.visitorName} ${item.vehicleNumber} ${item.locationName} ${item.slotId || ''}`
          .toLowerCase()
          .includes(q)
      )
    }
    return ok(list)
  },

  async getWaitlist() {
    const list = loadWaitlist()
    return ok(computeWaitlistWithPositions(list))
  },

  async joinWaitlist(payload) {
    const locations = loadParkingLocations()
    const index = findLocationIndex(locations, payload?.locationId)
    if (index === -1) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }

    const location = locations[index]
    const metrics = getZoneMetrics(location)
    if (location.status === 'open' && metrics.availableSlots > 0) {
      return fail(
        'SLOTS_AVAILABLE',
        `${location.name} currently has ${metrics.availableSlots} open slot(s) — you can reserve directly.`,
        409
      )
    }

    const visitorName = String(payload?.visitorName || '').trim()
    if (visitorName.length < 2) {
      return fail('INVALID_NAME', 'Please enter your full name (at least 2 characters).', 400)
    }

    const { cleaned: vehicleNumber, isValid } = validateRegistrationNumber(
      payload?.vehicleNumber
    )
    if (!isValid) {
      return fail(
        'INVALID_VEHICLE_NUMBER',
        'Enter a valid vehicle registration number (5-12 letters/numbers).',
        400
      )
    }

    const waitlist = loadWaitlist()
    const duplicate = waitlist.find(
      (item) =>
        (item.status === 'Waiting' || item.status === 'Slot Available') &&
        String(item.locationId) === String(location.id) &&
        String(item.vehicleNumber || '').toUpperCase() === vehicleNumber
    )
    if (duplicate) {
      return fail(
        'DUPLICATE_WAITLIST',
        `Vehicle ${vehicleNumber} is already on the waitlist for ${location.name} (${duplicate.waitlistId}).`,
        409
      )
    }

    const now = new Date().toISOString()
    const entry = {
      waitlistId: `WL-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      locationId: location.id,
      locationName: location.name,
      visitorName,
      visitorPhone: String(payload?.visitorPhone || '').trim(),
      vehicleNumber,
      vehicleType: String(payload?.vehicleType || 'Car'),
      status: 'Waiting',
      createdAt: now,
      updatedAt: now
    }

    const nextWaitlist = [...waitlist, entry]
    saveWaitlist(nextWaitlist)
    const withPositions = computeWaitlistWithPositions(nextWaitlist)
    const createdWithPos = withPositions.find(
      (item) => item.waitlistId === entry.waitlistId
    )

    const nextNotifications = pushNotification({
      type: 'WAITLIST_JOINED',
      title: 'Added to Waitlist',
      message: `${visitorName} (${vehicleNumber}) joined waitlist for ${location.name} at position #${createdWithPos?.position || 1}.`,
      locationId: location.id
    })

    recordActivity(
      'WAITLIST_JOINED',
      `Added ${vehicleNumber} to waitlist for ${location.name} (#${createdWithPos?.position || 1}).`,
      { waitlistId: entry.waitlistId, locationId: location.id }
    )

    return ok({
      entry: createdWithPos,
      waitlist: withPositions,
      notifications: nextNotifications
    })
  },

  async cancelWaitlistEntry(waitlistId, actor = 'visitor') {
    const waitlist = loadWaitlist()
    const idx = waitlist.findIndex((item) => item.waitlistId === waitlistId)
    if (idx === -1) {
      return fail('WAITLIST_NOT_FOUND', 'Waitlist entry not found.', 404)
    }
    const entry = waitlist[idx]
    if (entry.status === 'Cancelled') {
      return fail('ALREADY_CANCELLED', 'Waitlist entry is already cancelled.', 409)
    }

    const now = new Date().toISOString()
    const updated = {
      ...entry,
      status: 'Cancelled',
      cancelledBy: actor,
      updatedAt: now
    }
    const nextWaitlist = [...waitlist]
    nextWaitlist[idx] = updated
    saveWaitlist(nextWaitlist)

    const nextNotifications = pushNotification({
      type: 'WAITLIST_CANCELLED',
      title: 'Waitlist Request Cancelled',
      message: `Waitlist entry ${entry.waitlistId} for ${entry.locationName} (${entry.vehicleNumber}) was cancelled.`,
      locationId: entry.locationId
    })

    recordActivity(
      'WAITLIST_CANCELLED',
      `Waitlist ${entry.waitlistId} cancelled by ${actor}.`,
      { waitlistId: entry.waitlistId, locationId: entry.locationId }
    )

    return ok({
      entry: updated,
      waitlist: computeWaitlistWithPositions(nextWaitlist),
      notifications: nextNotifications
    })
  },

  async getNotifications() {
    const reservations = loadReservations()
    const synced = syncArrivalReminders(reservations)
    return ok(synced)
  },

  async markNotificationRead(notificationId) {
    const notifications = loadNotifications()
    const next = notifications.map((item) =>
      item.id === notificationId ? { ...item, read: true } : item
    )
    saveNotifications(next)
    return ok(next)
  },

  async markAllNotificationsRead() {
    const notifications = loadNotifications().map((item) => ({
      ...item,
      read: true
    }))
    saveNotifications(notifications)
    return ok(notifications)
  },

  async dismissNotification(notificationId) {
    const next = loadNotifications().filter((item) => item.id !== notificationId)
    saveNotifications(next)
    return ok(next)
  },

  async clearAllNotifications() {
    saveNotifications([])
    return ok([])
  },

  async pushSystemAlert(payload) {
    const next = pushNotification({
      type: payload?.type || 'SYSTEM_ALERT',
      title: payload?.title || 'ParkSmart Alert',
      message: payload?.message || '',
      category: payload?.category || null,
      priority: payload?.priority || 'medium',
      source: payload?.source || ALERT_SOURCES.SIMULATED,
      locationId: payload?.locationId ?? null,
      bookingId: payload?.bookingId ?? null,
      dedupeKey: payload?.dedupeKey ?? null
    })
    return ok(next)
  },

  async publishAnnouncement(payload) {
    const title = String(payload?.title || '').trim()
    const message = String(payload?.message || '').trim()
    if (title.length < 3 || message.length < 5) {
      return fail(
        'INVALID_ANNOUNCEMENT',
        'Please enter a clear announcement title and message.',
        400
      )
    }
    const nextNotifications = pushNotification({
      type: 'ADMIN_ANNOUNCEMENT',
      title,
      message,
      locationId: payload?.locationId || null
    })
    recordActivity('ADMIN_ANNOUNCEMENT', `Published announcement: "${title}".`)
    return ok({ notifications: nextNotifications })
  },

  async getSafetyReports() {
    return ok(loadSafetyReports())
  },

  async submitSafetyReport(payload) {
    const allowedCategories = [
      'blocked_exit',
      'parking_problem',
      'inaccessible_area',
      'unauthorized_occupation',
      'lane_blocked',
      'safety_concern'
    ]
    const category = allowedCategories.includes(payload?.category)
      ? payload.category
      : 'safety_concern'
    const description = String(payload?.description || '').trim()
    if (description.length < 6) {
      return fail(
        'INVALID_DESCRIPTION',
        'Please describe the issue (at least 6 characters).',
        400
      )
    }

    const locations = loadParkingLocations()
    const location = payload?.locationId
      ? locations.find((loc) => String(loc.id) === String(payload.locationId))
      : null

    let nextLocations = locations
    if (category === 'blocked_exit' && location && payload?.exitId) {
      const res = await this.reportBlockedExit(
        location.id,
        payload.exitId,
        'blocked',
        description
      )
      if (res.ok && res.data?.locations) {
        nextLocations = res.data.locations
      }
    }

    const now = new Date().toISOString()
    const report = {
      reportId: `REP-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      category,
      locationId: location?.id ?? null,
      locationName: location?.name || 'General Festival Area',
      exitId: payload?.exitId || null,
      reporterName: String(payload?.reporterName || '').trim() || 'Anonymous Visitor',
      contactInfo: String(payload?.contactInfo || '').trim(),
      description,
      status: 'Open',
      resolutionNote: '',
      createdAt: now,
      updatedAt: now
    }

    const reports = loadSafetyReports()
    const nextReports = [report, ...reports]
    saveSafetyReports(nextReports)

    const nextNotifications = pushNotification({
      type: 'EMERGENCY_REPORT',
      title: 'Safety / Assistance Report Logged',
      message: `Report ${report.reportId} (${category.replace('_', ' ')}) submitted for ${report.locationName}.`,
      locationId: report.locationId
    })

    recordActivity(
      'SAFETY_REPORT_SUBMITTED',
      `Safety report ${report.reportId} (${category}) logged for ${report.locationName}.`,
      { reportId: report.reportId, category, locationId: report.locationId }
    )

    return ok({
      report,
      reports: nextReports,
      locations: nextLocations,
      notifications: nextNotifications
    })
  },

  async updateSafetyReportStatus(reportId, status, resolutionNote = '') {
    const allowed = ['Open', 'In Progress', 'Resolved']
    if (!allowed.includes(status)) {
      return fail('INVALID_REPORT_STATUS', 'Unsupported report status.', 400)
    }

    const reports = loadSafetyReports()
    const idx = reports.findIndex((item) => item.reportId === reportId)
    if (idx === -1) {
      return fail('REPORT_NOT_FOUND', 'Safety report not found.', 404)
    }

    const now = new Date().toISOString()
    const updated = {
      ...reports[idx],
      status,
      resolutionNote: String(resolutionNote || '').trim() || reports[idx].resolutionNote,
      updatedAt: now
    }
    const nextReports = [...reports]
    nextReports[idx] = updated
    saveSafetyReports(nextReports)

    const nextNotifications = pushNotification({
      type: 'SAFETY_REPORT_UPDATED',
      title: `Report ${reportId} ${status}`,
      message: `Assistance report for ${updated.locationName} is now "${status}".${updated.resolutionNote ? ` ${updated.resolutionNote}` : ''}`,
      locationId: updated.locationId
    })

    recordActivity(
      'SAFETY_REPORT_UPDATED',
      `Safety report ${reportId} marked "${status}".`,
      { reportId, status }
    )

    return ok({
      report: updated,
      reports: nextReports,
      notifications: nextNotifications
    })
  },

  async updateSlotStatus(locationId, slotId, status, note = '') {
    const allowed = [
      'available',
      'occupied',
      'reserved',
      'blocked',
      'unknown',
      'out_of_service'
    ]
    if (!allowed.includes(status)) {
      return fail('INVALID_SLOT_STATUS', `Invalid slot status: ${status}.`, 400)
    }

    const locations = loadParkingLocations()
    const index = findLocationIndex(locations, locationId)
    if (index === -1) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }

    const location = locations[index]
    const nextOverrides = { ...(location.slotOverrides || {}) }
    let nextReservedIds = [...(location.reservedSlotIds || [])]

    if (status === 'available') {
      delete nextOverrides[slotId]
      nextReservedIds = nextReservedIds.filter((id) => id !== slotId)
    } else if (status === 'reserved') {
      nextOverrides[slotId] = 'reserved'
      if (!nextReservedIds.includes(slotId)) nextReservedIds.push(slotId)
    } else {
      nextOverrides[slotId] = status
      nextReservedIds = nextReservedIds.filter((id) => id !== slotId)
    }

    const updatedLocation = normalizeParkingLocation({
      ...location,
      slotOverrides: nextOverrides,
      reservedSlotIds: nextReservedIds,
      updatedAt: new Date().toISOString()
    })

    const nextLocations = [...locations]
    nextLocations[index] = updatedLocation
    saveParkingLocations(nextLocations)

    recordActivity(
      'SLOT_STATUS_UPDATED',
      `Slot ${slotId} in ${location.name} set to ${status}.${note ? ` (${note})` : ''}`,
      { locationId: location.id, slotId, status }
    )

    return ok({ location: updatedLocation, locations: nextLocations })
  },

  async getRecommendations(criteria = {}) {
    const locations = loadParkingLocations()
    const evaluated = locations.map((loc) =>
      evaluateZoneRecommendation(loc, criteria)
    )
    const recommended = evaluated
      .filter((loc) => loc.eligible)
      .sort((a, b) => b.recommendedScore - a.recommendedScore)

    return ok({
      criteria,
      recommended,
      allEvaluated: evaluated,
      methodology:
        'Weighted rule-based score using simulated availability, congestion, distance, entrance proximity, vehicle compatibility, and AccessPark criteria.'
    })
  },

  async getDemandPredictions(options = {}) {
    const locations = loadParkingLocations()
    return ok(forecastDemand(locations, options))
  },

  async addLocation(payload) {
    const locations = loadParkingLocations()
    const totalSlots = Number(payload.totalSlots)
    const occupiedSlots = Number(payload.occupiedSlots)
    const lat = Number(payload.lat)
    const lng = Number(payload.lng)

    if (
      !String(payload.name || '').trim() ||
      !String(payload.address || '').trim() ||
      !String(payload.distance || '').trim() ||
      !Number.isInteger(totalSlots) ||
      totalSlots <= 0 ||
      !Number.isInteger(occupiedSlots) ||
      occupiedSlots < 0 ||
      occupiedSlots > totalSlots ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lng) ||
      lng < -180 ||
      lng > 180
    ) {
      return fail(
        'INVALID_LOCATION',
        'Please enter valid parking zone details, counts, and coordinates.',
        400
      )
    }

    const newLocation = normalizeParkingLocation({
      ...payload,
      id: Date.now(),
      name: String(payload.name).trim(),
      address: String(payload.address).trim(),
      distance: String(payload.distance).trim(),
      totalSlots,
      occupiedSlots,
      lat,
      lng,
      isDemoLocation: payload.isDemoLocation ?? true,
      updatedAt: new Date().toISOString()
    })

    const nextLocations = [...locations, newLocation]
    saveParkingLocations(nextLocations)
    recordActivity(
      'ZONE_ADDED',
      `Added parking zone "${newLocation.name}" (${newLocation.totalSlots} slots).`,
      { locationId: newLocation.id }
    )
    return ok({ location: newLocation, locations: nextLocations })
  },

  async updateLocation(locationId, updates) {
    const locations = loadParkingLocations()
    const index = findLocationIndex(locations, locationId)
    if (index === -1) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }

    const current = locations[index]
    const currentMetrics = getZoneMetrics(current)
    const nextTotal =
      updates.totalSlots !== undefined
        ? Number(updates.totalSlots)
        : current.totalSlots
    if (!Number.isInteger(nextTotal) || nextTotal <= 0) {
      return fail('INVALID_TOTAL_SLOTS', 'Total slots must be a positive integer.', 400)
    }

    const minOccupied = currentMetrics.reservedSlots
    const requestedOccupied =
      updates.occupiedSlots !== undefined
        ? Number(updates.occupiedSlots)
        : current.occupiedSlots
    if (
      !Number.isInteger(requestedOccupied) ||
      requestedOccupied < minOccupied ||
      requestedOccupied > nextTotal
    ) {
      return fail(
        'INVALID_OCCUPIED_SLOTS',
        `Occupied slots must be between ${minOccupied} (reserved) and ${nextTotal}.`,
        400
      )
    }

    const updatedLocation = normalizeParkingLocation({
      ...current,
      ...updates,
      id: current.id,
      totalSlots: nextTotal,
      occupiedSlots: requestedOccupied,
      updatedAt: new Date().toISOString()
    })

    const nextLocations = [...locations]
    nextLocations[index] = updatedLocation
    saveParkingLocations(nextLocations)

    let nextNotifications = loadNotifications()
    if (updates.status && updates.status !== current.status) {
      nextNotifications = pushNotification({
        type: 'ZONE_STATUS_CHANGED',
        title: `${updatedLocation.name} Status: ${updatedLocation.status.toUpperCase()}`,
        message: `${updatedLocation.name} changed from ${current.status} to ${updatedLocation.status}.${updatedLocation.blockedReason ? ` Note: ${updatedLocation.blockedReason}` : ''}`,
        locationId: updatedLocation.id
      })
    }

    const nextWaitlist = promoteWaitlistForLocation(updatedLocation)

    recordActivity(
      'ZONE_UPDATED',
      `Updated parking zone "${updatedLocation.name}".`,
      { locationId: updatedLocation.id }
    )
    return ok({
      location: updatedLocation,
      locations: nextLocations,
      waitlist: computeWaitlistWithPositions(nextWaitlist),
      notifications: nextNotifications
    })
  },

  async deleteLocation(locationId) {
    const locations = loadParkingLocations()
    const index = findLocationIndex(locations, locationId)
    if (index === -1) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }

    const removed = locations[index]
    const nextLocations = locations.filter(
      (loc) => String(loc.id) !== String(locationId)
    )
    saveParkingLocations(nextLocations)

    const reservations = loadReservations()
    let cancelledCount = 0
    const nextReservations = reservations.map((booking) => {
      if (
        String(booking.locationId) === String(locationId) &&
        booking.status === 'Confirmed'
      ) {
        cancelledCount += 1
        return {
          ...booking,
          status: 'Cancelled',
          cancelledBy: 'admin-zone-delete',
          cancellationReason: `Parking zone "${removed.name}" was removed.`,
          cancelledAt: new Date().toISOString()
        }
      }
      return booking
    })
    if (cancelledCount > 0) {
      saveReservations(nextReservations)
    }

    // Cancel active waitlist entries for removed zone
    const waitlist = loadWaitlist()
    const nextWaitlist = waitlist.map((item) =>
      String(item.locationId) === String(locationId) &&
      (item.status === 'Waiting' || item.status === 'Slot Available')
        ? { ...item, status: 'Cancelled', updatedAt: new Date().toISOString() }
        : item
    )
    saveWaitlist(nextWaitlist)

    recordActivity(
      'ZONE_DELETED',
      `Deleted parking zone "${removed.name}"${cancelledCount > 0 ? ` (${cancelledCount} active reservation(s) cancelled)` : ''}.`,
      { locationId: removed.id, cancelledCount }
    )

    return ok({
      deletedId: removed.id,
      cancelledReservations: cancelledCount,
      locations: nextLocations,
      reservations: nextReservations,
      waitlist: computeWaitlistWithPositions(nextWaitlist)
    })
  },

  async reportBlockedExit(locationId, exitId, status, note = '') {
    const locations = loadParkingLocations()
    const index = findLocationIndex(locations, locationId)
    if (index === -1) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }

    const location = locations[index]
    const exits = (location.exits || []).map((exit) =>
      exit.id === exitId
        ? {
            ...exit,
            status: status === 'blocked' ? 'blocked' : 'open',
            congestionLevel:
              status === 'blocked' ? 'Heavy' : exit.congestionLevel,
            note: note || exit.note
          }
        : exit
    )

    const updatedLocation = normalizeParkingLocation({
      ...location,
      exits,
      updatedAt: new Date().toISOString()
    })

    const nextLocations = [...locations]
    nextLocations[index] = updatedLocation
    saveParkingLocations(nextLocations)

    const nextNotifications = pushNotification({
      type: 'ZONE_STATUS_CHANGED',
      title: `Exit ${status === 'blocked' ? 'Blocked' : 'Reopened'} · ${location.name}`,
      message: `Exit ${exitId} at ${location.name} was marked ${status}.${note ? ` ${note}` : ''}`,
      locationId: location.id
    })

    recordActivity(
      status === 'blocked' ? 'EXIT_BLOCKED' : 'EXIT_REOPENED',
      `Exit ${exitId} at ${location.name} marked ${status}.${note ? ` ${note}` : ''}`,
      { locationId: location.id, exitId, status }
    )

    return ok({
      location: updatedLocation,
      locations: nextLocations,
      notifications: nextNotifications
    })
  },

  async getActivityLog() {
    return ok(loadActivityLog())
  },

  async getParkedVehicles() {
    return ok(loadParkedVehicles())
  },

  async saveParkedVehicle(payload) {
    const locations = loadParkingLocations()
    const location = locations.find(
      (loc) => String(loc.id) === String(payload?.locationId)
    )
    if (!location) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }

    const slotId = payload?.slotId
      ? String(payload.slotId).trim().toUpperCase()
      : null
    const now = new Date().toISOString()
    const entry = {
      parkedId: `PB-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
      bookingId: payload?.bookingId || null,
      locationId: location.id,
      locationName: location.name,
      locationAddress: location.address,
      slotId,
      vehicleNumber: String(payload?.vehicleNumber || '')
        .trim()
        .toUpperCase(),
      vehicleType: String(payload?.vehicleType || 'Car'),
      note: String(payload?.note || '').trim(),
      gpsReference: payload?.gpsReference || null,
      parkedAt: payload?.parkedAt || now,
      retrievedAt: null,
      status: 'Parked'
    }

    const existing = loadParkedVehicles()
    const nextRecords = [entry, ...existing]
    saveParkedVehicles(nextRecords)
    recordActivity(
      'PARKBACK_SAVED',
      `Saved parked vehicle location at ${location.name}${slotId ? ` · Bay ${slotId}` : ''}.`,
      { parkedId: entry.parkedId, locationId: location.id, slotId }
    )

    return ok({ record: entry, parkedVehicles: nextRecords })
  },

  async markVehicleRetrieved(parkedId) {
    const records = loadParkedVehicles()
    const idx = records.findIndex((item) => item.parkedId === parkedId)
    if (idx === -1) {
      return fail('PARKED_RECORD_NOT_FOUND', 'Parked vehicle record not found.', 404)
    }
    const now = new Date().toISOString()
    const target = records[idx]
    if (target.status === 'Retrieved') {
      return fail('ALREADY_RETRIEVED', 'Vehicle has already been marked retrieved.', 409)
    }

    const updated = { ...target, status: 'Retrieved', retrievedAt: now }
    const nextRecords = [...records]
    nextRecords[idx] = updated
    saveParkedVehicles(nextRecords)

    // If linked to an active Checked In reservation, check it out cleanly too
    let locations = loadParkingLocations()
    let reservations = loadReservations()
    if (target.bookingId) {
      const linked = reservations.find(
        (b) => b.bookingId === target.bookingId && b.status === 'Checked In'
      )
      if (linked) {
        const res = await this.checkOutVehicle(linked.bookingId)
        if (res.ok) {
          locations = res.data.locations
          reservations = res.data.reservations
        }
      }
    }

    recordActivity(
      'PARKBACK_RETRIEVED',
      `Marked vehicle retrieved from ${target.locationName}${target.slotId ? ` · Bay ${target.slotId}` : ''}.`,
      { parkedId }
    )

    return ok({
      record: updated,
      parkedVehicles: nextRecords,
      locations,
      reservations
    })
  },

  async releaseExpiredReservations() {
    const reservations = loadReservations()
    const overdue = reservations.filter((b) => isReservationExpired(b))
    if (overdue.length === 0) {
      return ok({ releasedCount: 0, locations: loadParkingLocations(), reservations })
    }

    let latestLocations = loadParkingLocations()
    let latestReservations = reservations
    let latestWaitlist = loadWaitlist()
    let latestNotifications = loadNotifications()

    for (const booking of overdue) {
      const res = await this.cancelReservation(
        booking.bookingId,
        'Auto-released past arrival window (SlotGuard no-show)',
        'slotguard-no-show'
      )
      if (res.ok) {
        latestLocations = res.data.locations
        latestReservations = res.data.reservations
        latestWaitlist = res.data.waitlist
        latestNotifications = res.data.notifications
      }
    }

    return ok({
      releasedCount: overdue.length,
      locations: latestLocations,
      reservations: latestReservations,
      waitlist: latestWaitlist,
      notifications: latestNotifications
    })
  },

  async updateZoneQueue(locationId, { queueLengthVehicles, estimatedWaitMinutes, congestionLevel }) {
    const updates = {}
    if (queueLengthVehicles !== undefined) {
      updates.queueLengthVehicles = Math.max(0, Math.floor(Number(queueLengthVehicles) || 0))
    }
    if (estimatedWaitMinutes !== undefined) {
      updates.estimatedWaitMinutes = Math.max(0, Math.floor(Number(estimatedWaitMinutes) || 0))
    }
    if (congestionLevel) {
      updates.congestionLevel = congestionLevel
    }
    return this.updateLocation(locationId, updates)
  },

  async saveZoneCamera(locationId, cameraPayload) {
    const locations = loadParkingLocations()
    const index = findLocationIndex(locations, locationId)
    if (index === -1) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }
    const name = String(cameraPayload?.name || '').trim()
    const url = String(cameraPayload?.url || '').trim()
    if (!name || !url) {
      return fail('INVALID_CAMERA', 'Camera name and stream URL are required.', 400)
    }

    const location = locations[index]
    const cam = {
      id: cameraPayload?.id || `CAM-${Date.now().toString().slice(-5)}`,
      name,
      url,
      type: cameraPayload?.type === 'image' ? 'image' : 'video',
      position: cameraPayload?.position || 'Entrance Gate',
      addedAt: new Date().toISOString()
    }
    const nextCameras = [...(location.cameras || []), cam]
    return this.updateLocation(locationId, { cameras: nextCameras })
  },

  async removeZoneCamera(locationId, cameraId) {
    const locations = loadParkingLocations()
    const index = findLocationIndex(locations, locationId)
    if (index === -1) {
      return fail('LOCATION_NOT_FOUND', 'Parking zone not found.', 404)
    }
    const location = locations[index]
    const nextCameras = (location.cameras || []).filter((c) => c.id !== cameraId)
    return this.updateLocation(locationId, { cameras: nextCameras })
  }
}
