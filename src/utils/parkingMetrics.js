/**
 * Pure domain calculations and validation helpers for ParkSmart Fest.
 *
 * Kept framework-free so both the React frontend and pure Node tests
 * can import and verify identical logic.
 */

export const VISUAL_SLOT_COUNT = 24

const CONGESTION_ORDER = {
  Low: 0,
  Moderate: 1,
  Heavy: 2
}

export function parseDistanceKm(distance) {
  const parsed = Number.parseFloat(String(distance ?? ''))
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null
}

/**
 * Great-circle Haversine distance (meters) between two lat/lng coordinates.
 */
export function calculateGeoDistanceMeters(lat1, lng1, lat2, lng2) {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return null
  }
  const R = 6371000
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c)
}

export function formatGeoDistance(meters) {
  if (!Number.isFinite(meters) || meters < 0) return 'N/A'
  if (meters < 1000) return `${meters} m`
  return `${(meters / 1000).toFixed(2)} km`
}

export function getZoneMetrics(location) {
  const overrides =
    location?.slotOverrides && typeof location.slotOverrides === 'object'
      ? Object.values(location.slotOverrides)
      : []
  const unknownSlots = overrides.filter((s) => s === 'unknown').length
  const outOfServiceSlots = overrides.filter(
    (s) => s === 'blocked' || s === 'out_of_service'
  ).length

  const totalSlots = Math.max(0, Math.floor(Number(location?.totalSlots) || 0))
  const reservedSlotIds = Array.isArray(location?.reservedSlotIds)
    ? [...new Set(location.reservedSlotIds.filter(Boolean))]
    : []
  const explicitReservedCount = Math.max(
    0,
    Math.floor(Number(location?.reservedSlots ?? location?.reservedCount) || 0)
  )
  const reservedSlots = Math.min(
    totalSlots,
    Math.max(reservedSlotIds.length, explicitReservedCount)
  )
  const occupiedTotal = Math.max(
    reservedSlots,
    Math.min(totalSlots, Math.floor(Number(location?.occupiedSlots) || 0))
  )
  const occupiedWalkInSlots = Math.max(0, occupiedTotal - reservedSlots)
  // Critical safety rule: UNKNOWN or OUT_OF_SERVICE bays are never counted as AVAILABLE
  const unavailableOverrideCount = Math.min(
    Math.max(0, totalSlots - occupiedTotal),
    unknownSlots + outOfServiceSlots
  )
  const availableSlots = Math.max(
    0,
    totalSlots - occupiedTotal - unavailableOverrideCount
  )
  const occupancyPercentage =
    totalSlots > 0 ? Math.round((occupiedTotal / totalSlots) * 100) : 0

  return {
    totalSlots,
    occupiedSlots: occupiedTotal,
    occupiedWalkInSlots,
    reservedSlots,
    reservedSlotIds,
    unknownSlots,
    outOfServiceSlots,
    availableSlots,
    occupancyPercentage
  }
}

export function getZoneStatus(location) {
  if (!location) return 'Unknown'
  if (location.status === 'blocked') return 'Blocked'
  if (location.status === 'maintenance') return 'Maintenance'

  const { totalSlots, availableSlots } = getZoneMetrics(location)
  if (totalSlots <= 0 || availableSlots <= 0) return 'Full'

  const freePercentage = (availableSlots / totalSlots) * 100
  if (freePercentage >= 40) return 'Available'
  if (freePercentage >= 15) return 'Limited'
  return 'Full'
}

export function getFleetSummary(locations = []) {
  return locations.reduce(
    (summary, location) => {
      const metrics = getZoneMetrics(location)
      const status = getZoneStatus(location)

      summary.totalZones += 1
      summary.totalSlots += metrics.totalSlots
      summary.occupiedSlots += metrics.occupiedSlots
      summary.occupiedWalkInSlots += metrics.occupiedWalkInSlots
      summary.reservedSlots += metrics.reservedSlots
      summary.unknownSlots += metrics.unknownSlots
      summary.outOfServiceSlots += metrics.outOfServiceSlots
      summary.availableSlots += metrics.availableSlots

      if (status === 'Blocked') summary.blockedZones += 1
      if (status === 'Maintenance') summary.maintenanceZones += 1
      if (status === 'Full') summary.fullZones += 1

      summary.occupancyPercentage =
        summary.totalSlots > 0
          ? Math.round((summary.occupiedSlots / summary.totalSlots) * 100)
          : 0

      return summary
    },
    {
      totalZones: 0,
      totalSlots: 0,
      occupiedSlots: 0,
      occupiedWalkInSlots: 0,
      reservedSlots: 0,
      unknownSlots: 0,
      outOfServiceSlots: 0,
      availableSlots: 0,
      blockedZones: 0,
      maintenanceZones: 0,
      fullZones: 0,
      occupancyPercentage: 0
    }
  )
}

export function getTodayDateString(now = new Date()) {
  const offset = now.getTimezoneOffset()
  return new Date(now.getTime() - offset * 60000).toISOString().split('T')[0]
}

export function getNowTimeString(now = new Date()) {
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

export function isArrivalDateTimeValid(dateStr, timeStr, now = new Date()) {
  if (!dateStr || !timeStr) return false
  const today = getTodayDateString(now)
  if (dateStr < today) return false
  if (dateStr === today) {
    return timeStr >= getNowTimeString(now)
  }
  return true
}

export function validateRegistrationNumber(rawValue) {
  const cleaned = String(rawValue ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')

  // Accepts standard Indian or general alphanumeric plates (5-12 chars)
  const isValid = /^[A-Z0-9-]{5,12}$/.test(cleaned)
  return {
    cleaned,
    isValid
  }
}

export function extractBookingIdFromInput(rawInput) {
  const text = String(rawInput ?? '').trim()
  if (!text) return ''
  if (text.toUpperCase().startsWith('PSF|')) {
    const parts = text.split('|')
    return String(parts[1] || '').trim().toUpperCase()
  }
  return text.toUpperCase()
}

export function generateBookingId(now = new Date()) {
  const datePart = getTodayDateString(now).replace(/-/g, '')
  let randomPart = ''

  if (
    typeof globalThis !== 'undefined' &&
    globalThis.crypto &&
    typeof globalThis.crypto.randomUUID === 'function'
  ) {
    randomPart = globalThis.crypto.randomUUID().slice(0, 6).toUpperCase()
  } else {
    randomPart = Math.random().toString(36).slice(2, 8).toUpperCase()
  }

  return `PSF-${datePart}-${randomPart}`
}

export function buildVisualSlots(location, slotCount = VISUAL_SLOT_COUNT) {
  if (!location) return []

  const {
    totalSlots,
    occupiedWalkInSlots,
    reservedSlotIds
  } = getZoneMetrics(location)

  const accessibleSet = new Set(location.accessibleSlots || [])
  const evSet = new Set(location.evChargingSlots || [])
  const familySet = new Set(location.familyDropOffSlots || [])
  const overrides =
    location.slotOverrides && typeof location.slotOverrides === 'object'
      ? location.slotOverrides
      : {}
  const vehicleTypes = Array.isArray(location.vehicleTypes)
    ? location.vehicleTypes
    : ['Car', 'Bike', 'Scooter', 'Other']

  const baselineOccupiedVisual = Math.min(
    slotCount,
    Math.round(
      (totalSlots > 0 ? occupiedWalkInSlots / totalSlots : 0) * slotCount
    )
  )

  const zoneBlocked =
    location.status === 'blocked' || location.status === 'maintenance'

  return Array.from({ length: slotCount }, (_, index) => {
    const id = `A${String(index + 1).padStart(2, '0')}`
    const row = Math.floor(index / 6)
    const col = index % 6

    const isAccessible = accessibleSet.has(id)
    const isEvCharging = evSet.has(id)
    const isFamilyDropOff = familySet.has(id)
    const isTwoWheelerBay = row === 3 && col >= 3 && vehicleTypes.includes('Bike')
    const slotCategory = isAccessible
      ? 'Accessible'
      : isEvCharging
        ? 'EV Charging'
        : isFamilyDropOff
          ? 'Family Drop-Off'
          : isTwoWheelerBay
            ? 'Bike/Scooter'
            : 'Standard'

    const compatibleVehicles = isTwoWheelerBay
      ? ['Bike', 'Scooter']
      : isEvCharging
        ? ['EV', 'Car']
        : vehicleTypes

    let status = 'available'
    if (zoneBlocked) {
      status = 'blocked'
    } else if (overrides[id]) {
      status = overrides[id]
    } else if (reservedSlotIds.includes(id)) {
      status = 'reserved'
    } else if (index < baselineOccupiedVisual) {
      status = 'occupied'
    }

    return {
      id,
      index,
      row,
      col,
      status,
      isAccessible,
      isEvCharging,
      isFamilyDropOff,
      slotCategory,
      compatibleVehicles
    }
  })
}

export function getBestAlternativeExit(exits = [], excludeExitId = null) {
  const candidates = exits.filter(
    (exit) => exit.status !== 'blocked' && exit.id !== excludeExitId
  )

  if (candidates.length === 0) return null

  return [...candidates].sort((a, b) => {
    const levelA = CONGESTION_ORDER[a.congestionLevel] ?? 1
    const levelB = CONGESTION_ORDER[b.congestionLevel] ?? 1
    return levelA - levelB
  })[0]
}

export function evaluateZoneRecommendation(location, criteria = {}) {
  const {
    destination = 'Any nearby entrance',
    vehicle = 'Car',
    maxDistance = 5,
    accessibleOnly = false,
    evOnly = false,
    familyOnly = false,
    specialVehicleOnly = false
  } = criteria

  const metrics = getZoneMetrics(location)
  const zoneStatus = getZoneStatus(location)
  const distanceKm = parseDistanceKm(location.distance)
  const traffic = location.congestionLevel || 'Moderate'
  const vehicleTypes = Array.isArray(location.vehicleTypes)
    ? location.vehicleTypes
    : ['Car', 'Bike', 'Scooter', 'Other']
  const supportsVehicle =
    vehicle === 'Other'
      ? true
      : vehicle === 'Two-Wheeler'
        ? vehicleTypes.includes('Bike') || vehicleTypes.includes('Scooter')
        : vehicle === 'Four-Wheeler'
          ? vehicleTypes.includes('Car') || vehicleTypes.includes('Van') || vehicleTypes.includes('EV')
          : vehicleTypes.includes(vehicle)
  const evBayCount = Array.isArray(location.evChargingSlots)
    ? location.evChargingSlots.length
    : 0
  const matchesAccessible = !accessibleOnly || location.accessible === true
  const matchesEv = !evOnly || evBayCount > 0 || vehicleTypes.includes('EV')
  const matchesFamily = !familyOnly || location.familyDropOff === true
  const matchesSpecial =
    !specialVehicleOnly ||
    (Array.isArray(location.specialVehicles) &&
      location.specialVehicles.length > 0)
  const matchesDistance =
    distanceKm === null ? true : distanceKm <= Number(maxDistance)

  const eligible =
    zoneStatus !== 'Blocked' &&
    zoneStatus !== 'Maintenance' &&
    metrics.availableSlots > 0 &&
    supportsVehicle &&
    matchesAccessible &&
    matchesEv &&
    matchesFamily &&
    matchesSpecial &&
    matchesDistance

  const reasons = []
  let score = 0

  if (metrics.totalSlots > 0) {
    const availabilityRatio = metrics.availableSlots / metrics.totalSlots
    score += availabilityRatio * 45
    if (availabilityRatio >= 0.4) {
      reasons.push(`${metrics.availableSlots} open slots (${Math.round(availabilityRatio * 100)}% free)`)
    }
  }

  if (traffic === 'Low') {
    score += 28
    reasons.push('Low simulated entrance congestion')
  } else if (traffic === 'Moderate') {
    score += 14
    reasons.push('Moderate simulated congestion')
  } else {
    reasons.push('Heavy simulated congestion')
  }

  if (distanceKm !== null) {
    score += Math.max(0, 20 - distanceKm * 10)
    if (distanceKm <= 0.8) {
      reasons.push(`Short walk (${location.distance})`)
    }
  }

  if (
    destination !== 'Any nearby entrance' &&
    location.nearestEntrance === destination
  ) {
    score += 18
    reasons.push(`Closest to ${destination}`)
  }

  if (supportsVehicle) {
    score += 8
    reasons.push(`Supports ${vehicle}`)
  }

  if (evBayCount > 0) {
    score += evOnly ? 14 : 4
    reasons.push(`${evBayCount} EV charging bay(s) listed (demo)`)
  }

  if (location.accessible) {
    score += accessibleOnly ? 12 : 4
    reasons.push('Accessible bays listed (demo)')
  }

  if (location.familyDropOff) {
    score += familyOnly ? 10 : 3
    reasons.push('Family drop-off area')
  }

  if (
    Array.isArray(location.specialVehicles) &&
    location.specialVehicles.length > 0 &&
    specialVehicleOnly
  ) {
    score += 10
    reasons.push('Special vehicle bays listed')
  }

  return {
    ...location,
    available: metrics.availableSlots,
    reservedSlots: metrics.reservedSlots,
    occupancyPercentage: metrics.occupancyPercentage,
    zoneStatus,
    traffic,
    distanceKm,
    supportsVehicle,
    eligible,
    recommendedScore: Math.round(score),
    reasons
  }
}
