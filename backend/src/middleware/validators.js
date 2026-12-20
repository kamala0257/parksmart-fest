export const VALID_LOCATION_STATUSES = ['open', 'blocked', 'maintenance']
export const VALID_CONGESTION_LEVELS = ['Low', 'Moderate', 'Heavy']
export const VALID_EXIT_STATUSES = ['open', 'blocked']
export const VALID_SLOT_STATUSES = [
  'available',
  'occupied',
  'reserved',
  'blocked',
  'unknown',
  'out_of_service'
]

export const ALLOWED_LOCATION_UPDATE_FIELDS = new Set([
  'name',
  'address',
  'totalSlots',
  'occupiedSlots',
  'distance',
  'distanceKm',
  'lat',
  'lng',
  'isDemoLocation',
  'coordinateNote',
  'status',
  'blockedReason',
  'congestionLevel',
  'nearestEntrance',
  'vehicleTypes',
  'accessible',
  'accessibleSlots',
  'familyDropOff',
  'familyDropOffSlots',
  'specialVehicles',
  'evChargingSlots',
  'queueLengthVehicles',
  'estimatedWaitMinutes',
  'cameras',
  'exits',
  'pricePerHour',
  'pricingNote',
  'openingHours'
])

export function isArrivalDateTimeInFuture(arrivalDate, arrivalTime, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(arrivalDate || ''))) return false
  if (!/^\d{2}:\d{2}$/.test(String(arrivalTime || ''))) return false
  const [hours, minutes] = arrivalTime.split(':').map(Number)
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return false

  const candidateMs = new Date(`${arrivalDate}T${arrivalTime}:00`).getTime()
  if (!Number.isFinite(candidateMs)) return false
  return candidateMs >= now.getTime()
}

export function validateReservationPayload(payload = {}, now = new Date()) {
  const errors = []
  const visitorName = String(payload.visitorName || '').trim()
  const vehicleNumber = String(payload.vehicleNumber || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
  const arrivalDate = String(payload.arrivalDate || '').trim()
  const arrivalTime = String(payload.arrivalTime || '').trim()

  if (!payload.locationId) errors.push('locationId is required.')
  if (visitorName.length < 2) errors.push('visitorName must be at least 2 characters.')
  if (!/^[A-Z0-9-]{5,12}$/.test(vehicleNumber)) {
    errors.push('vehicleNumber must be 5-12 alphanumeric characters.')
  }
  const hasValidDate = /^\d{4}-\d{2}-\d{2}$/.test(arrivalDate)
  const hasValidTime = /^\d{2}:\d{2}$/.test(arrivalTime)
  if (!hasValidDate) {
    errors.push('arrivalDate must use YYYY-MM-DD format.')
  }
  if (!hasValidTime) {
    errors.push('arrivalTime must use HH:mm format.')
  }
  if (hasValidDate && hasValidTime && !isArrivalDateTimeInFuture(arrivalDate, arrivalTime, now)) {
    errors.push('Arrival date and time must be in the future.')
  }

  return {
    valid: errors.length === 0,
    errors,
    normalized: {
      ...payload,
      visitorName,
      vehicleNumber,
      arrivalDate,
      arrivalTime,
      vehicleType: String(payload.vehicleType || 'Car'),
      slotId: payload.slotId ? String(payload.slotId).trim().toUpperCase() : null
    }
  }
}

export function validateLocationPayload(payload = {}, partial = false) {
  const errors = []

  if (!partial || payload.name !== undefined) {
    if (!String(payload.name || '').trim()) errors.push('name is required.')
  }
  if (!partial || payload.address !== undefined) {
    if (!String(payload.address || '').trim()) errors.push('address is required.')
  }
  if (!partial || payload.totalSlots !== undefined) {
    const total = Number(payload.totalSlots)
    if (!Number.isInteger(total) || total <= 0) {
      errors.push('totalSlots must be a positive integer.')
    }
  }
  if (!partial || payload.occupiedSlots !== undefined) {
    const occ = Number(payload.occupiedSlots)
    if (!Number.isInteger(occ) || occ < 0) {
      errors.push('occupiedSlots must be a non-negative integer.')
    }
  }
  if (
    payload.totalSlots !== undefined &&
    payload.occupiedSlots !== undefined &&
    Number(payload.occupiedSlots) > Number(payload.totalSlots)
  ) {
    errors.push('occupiedSlots cannot exceed totalSlots.')
  }
  if (!partial || payload.lat !== undefined) {
    const lat = Number(payload.lat)
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      errors.push('lat must be between -90 and 90.')
    }
  }
  if (!partial || payload.lng !== undefined) {
    const lng = Number(payload.lng)
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      errors.push('lng must be between -180 and 180.')
    }
  }
  if (payload.status !== undefined && !VALID_LOCATION_STATUSES.includes(payload.status)) {
    errors.push(`status must be one of: ${VALID_LOCATION_STATUSES.join(', ')}.`)
  }
  if (
    payload.congestionLevel !== undefined &&
    !VALID_CONGESTION_LEVELS.includes(payload.congestionLevel)
  ) {
    errors.push(`congestionLevel must be one of: ${VALID_CONGESTION_LEVELS.join(', ')}.`)
  }

  return { valid: errors.length === 0, errors }
}

export function validateSlotStatus(status) {
  return VALID_SLOT_STATUSES.includes(status)
}

export function validateExitStatus(status) {
  return VALID_EXIT_STATUSES.includes(status)
}

export function pickAllowedLocationUpdates(updates = {}) {
  const safe = {}
  for (const [key, val] of Object.entries(updates)) {
    if (ALLOWED_LOCATION_UPDATE_FIELDS.has(key) && val !== undefined) {
      safe[key] = val
    }
  }
  return safe
}
