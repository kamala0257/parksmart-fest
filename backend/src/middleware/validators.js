const VALID_STATUSES = ['open', 'blocked', 'maintenance']
const VALID_CONGESTION = ['Low', 'Moderate', 'Heavy']
const VALID_SLOT_STATUSES = ['available', 'occupied', 'reserved', 'blocked']

export function validateReservationPayload(payload = {}) {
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(arrivalDate)) {
    errors.push('arrivalDate must use YYYY-MM-DD format.')
  }
  if (!/^\d{2}:\d{2}$/.test(arrivalTime)) {
    errors.push('arrivalTime must use HH:mm format.')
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
  if (payload.status !== undefined && !VALID_STATUSES.includes(payload.status)) {
    errors.push(`status must be one of: ${VALID_STATUSES.join(', ')}.`)
  }
  if (
    payload.congestionLevel !== undefined &&
    !VALID_CONGESTION.includes(payload.congestionLevel)
  ) {
    errors.push(`congestionLevel must be one of: ${VALID_CONGESTION.join(', ')}.`)
  }

  return { valid: errors.length === 0, errors }
}

export function validateSlotStatus(status) {
  return VALID_SLOT_STATUSES.includes(status)
}
