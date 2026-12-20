import {
  initialParkingLocations,
  DATA_SCHEMA_VERSION
} from '../data/parkingData.js'

export const STORAGE_KEYS = {
  locations: 'parksmart-parking-locations',
  reservations: 'parksmart-reservations',
  waitlist: 'parksmart-waitlist',
  notifications: 'parksmart-notifications',
  safetyReports: 'parksmart-safety-reports',
  parkedVehicles: 'parksmart-parked-vehicles',
  activity: 'parksmart-activity-log',
  schemaVersion: 'parksmart-schema-version'
}

const MAX_ACTIVITY_ENTRIES = 100

const VALID_ZONE_STATUSES = ['open', 'blocked', 'maintenance']
const VALID_CONGESTION_LEVELS = ['Low', 'Moderate', 'Heavy']
const DEFAULT_VEHICLE_TYPES = ['Car', 'Bike', 'Scooter', 'Other']

function parseDistanceKm(distance, fallbackKm) {
  if (Number.isFinite(fallbackKm) && fallbackKm >= 0) return fallbackKm
  const parsed = Number.parseFloat(String(distance ?? ''))
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1
}

function buildDefaultExits(locationId, congestionLevel = 'Moderate') {
  return [
    {
      id: `EX-${locationId}A`,
      name: 'Primary Exit',
      direction: 'Main exit lane',
      congestionLevel,
      status: 'open',
      note: 'Simulated default exit.'
    },
    {
      id: `EX-${locationId}B`,
      name: 'Secondary Exit',
      direction: 'Alternative exit lane',
      congestionLevel: 'Low',
      status: 'open',
      note: 'Simulated backup exit.'
    }
  ]
}

export function normalizeParkingLocation(location, defaultsById = new Map()) {
  const base = defaultsById.get(location.id) || {}
  const totalSlots = Math.max(0, Math.floor(Number(location.totalSlots) || 0))
  const reservedSlotIds = Array.isArray(location.reservedSlotIds)
    ? [...new Set(location.reservedSlotIds.filter(Boolean))]
    : []
  const reservedCount = Math.max(
    reservedSlotIds.length,
    Math.min(totalSlots, Math.floor(Number(location.reservedCount) || 0))
  )
  const rawOccupied = Math.floor(Number(location.occupiedSlots) || 0)
  const occupiedSlots = Math.max(
    reservedCount,
    Math.min(totalSlots, rawOccupied)
  )

  const accessible =
    location.accessible ?? base.accessible ?? [1, 3].includes(location.id)
  const congestionLevel = VALID_CONGESTION_LEVELS.includes(
    location.congestionLevel
  )
    ? location.congestionLevel
    : base.congestionLevel || 'Moderate'
  const status = VALID_ZONE_STATUSES.includes(location.status)
    ? location.status
    : 'open'

  const lat = Number.isFinite(Number(location.lat))
    ? Number(location.lat)
    : base.lat ?? 17.6915
  const lng = Number.isFinite(Number(location.lng))
    ? Number(location.lng)
    : base.lng ?? 83.003

  const defaultBoundary = [
    [lat + 0.0006, lng - 0.0008],
    [lat + 0.0006, lng + 0.0008],
    [lat - 0.0006, lng + 0.0008],
    [lat - 0.0006, lng - 0.0008]
  ]

  const exits =
    Array.isArray(location.exits) && location.exits.length > 0
      ? location.exits.map((exit, index) => ({
          id: exit.id || `EX-${location.id}-${index + 1}`,
          name: exit.name || `Exit ${index + 1}`,
          direction: exit.direction || 'Exit lane',
          congestionLevel: VALID_CONGESTION_LEVELS.includes(
            exit.congestionLevel
          )
            ? exit.congestionLevel
            : 'Moderate',
          status: exit.status === 'blocked' ? 'blocked' : 'open',
          lat: Number.isFinite(Number(exit.lat))
            ? Number(exit.lat)
            : base.exits?.[index]?.lat ?? lat + 0.0005,
          lng: Number.isFinite(Number(exit.lng))
            ? Number(exit.lng)
            : base.exits?.[index]?.lng ?? lng + (index === 0 ? 0.0007 : -0.0007),
          note: exit.note || ''
        }))
      : base.exits || buildDefaultExits(location.id, congestionLevel)

  return {
    ...base,
    ...location,
    totalSlots,
    occupiedSlots,
    distance:
      typeof location.distance === 'string' && location.distance.trim()
        ? location.distance.trim()
        : base.distance || '1 km',
    distanceKm: parseDistanceKm(location.distance, location.distanceKm ?? base.distanceKm),
    lat,
    lng,
    boundary:
      Array.isArray(location.boundary) && location.boundary.length >= 3
        ? location.boundary
        : base.boundary || defaultBoundary,
    entrancePoint:
      location.entrancePoint && Number.isFinite(Number(location.entrancePoint.lat))
        ? location.entrancePoint
        : base.entrancePoint || {
            name: 'Main Gate Entrance',
            lat: lat - 0.0005,
            lng
          },
    surroundingRoads: Array.isArray(location.surroundingRoads)
      ? location.surroundingRoads
      : base.surroundingRoads || ['Adjacent Local Road'],
    nearbyLandmarks: Array.isArray(location.nearbyLandmarks)
      ? location.nearbyLandmarks
      : base.nearbyLandmarks || ['Festival Access Corridor'],
    cameras: Array.isArray(location.cameras)
      ? location.cameras
      : base.cameras || [],
    isDemoLocation: location.isDemoLocation ?? base.isDemoLocation ?? true,
    coordinateNote:
      location.coordinateNote ||
      base.coordinateNote ||
      'Simulated demo location (not verified).',
    status,
    blockedReason:
      typeof location.blockedReason === 'string' ? location.blockedReason : '',
    congestionLevel,
    nearestEntrance:
      location.nearestEntrance ||
      base.nearestEntrance ||
      'Main Festival Entrance',
    vehicleTypes:
      Array.isArray(location.vehicleTypes) && location.vehicleTypes.length > 0
        ? [...new Set(location.vehicleTypes)]
        : base.vehicleTypes || DEFAULT_VEHICLE_TYPES,
    accessible: Boolean(accessible),
    accessibleSlots: Array.isArray(location.accessibleSlots)
      ? [...location.accessibleSlots]
      : accessible
        ? base.accessibleSlots || ['A01', 'A02']
        : [],
    evChargingSlots: Array.isArray(location.evChargingSlots)
      ? [...location.evChargingSlots]
      : base.evChargingSlots || [],
    familyDropOff: Boolean(location.familyDropOff ?? base.familyDropOff ?? false),
    familyDropOffSlots: Array.isArray(location.familyDropOffSlots)
      ? [...location.familyDropOffSlots]
      : base.familyDropOffSlots || [],
    specialVehicles: Array.isArray(location.specialVehicles)
      ? [...location.specialVehicles]
      : base.specialVehicles || [],
    queueLengthVehicles: Math.max(
      0,
      Math.floor(
        Number(location.queueLengthVehicles ?? base.queueLengthVehicles ?? 0) || 0
      )
    ),
    estimatedWaitMinutes: Math.max(
      0,
      Math.floor(
        Number(location.estimatedWaitMinutes ?? base.estimatedWaitMinutes ?? 0) || 0
      )
    ),
    pricePerHour:
      location.pricePerHour !== undefined
        ? Number(location.pricePerHour)
        : base.pricePerHour ?? null,
    pricingNote:
      location.pricingNote || base.pricingNote || 'Rate unverified (Demo)',
    openingHours:
      location.openingHours || base.openingHours || '06:00 AM – 11:30 PM',
    isOpeningVerified:
      location.isOpeningVerified ?? base.isOpeningVerified ?? false,
    isAvailabilityVerified:
      location.isAvailabilityVerified ?? base.isAvailabilityVerified ?? false,
    alternativeEntrances: Array.isArray(location.alternativeEntrances)
      ? location.alternativeEntrances
      : base.alternativeEntrances || [],
    emergencyAssemblyPoint:
      location.emergencyAssemblyPoint || base.emergencyAssemblyPoint || null,
    reservedSlotIds,
    reservedCount,
    slotOverrides:
      location.slotOverrides && typeof location.slotOverrides === 'object'
        ? { ...location.slotOverrides }
        : {},
    exits,
    updatedAt: location.updatedAt || new Date().toISOString()
  }
}

export function loadParkingLocations() {
  const defaultsById = new Map(
    initialParkingLocations.map((location) => [location.id, location])
  )

  try {
    const savedData = localStorage.getItem(STORAGE_KEYS.locations)

    if (savedData) {
      const parsedData = JSON.parse(savedData)

      if (Array.isArray(parsedData)) {
        const migrated = parsedData.map((location) =>
          normalizeParkingLocation(location, defaultsById)
        )
        localStorage.setItem(
          STORAGE_KEYS.schemaVersion,
          String(DATA_SCHEMA_VERSION)
        )
        return migrated
      }
    }
  } catch (error) {
    console.error('Unable to load parking data:', error)
  }

  return initialParkingLocations.map((location) =>
    normalizeParkingLocation(location, defaultsById)
  )
}

export function saveParkingLocations(locations) {
  try {
    localStorage.setItem(STORAGE_KEYS.locations, JSON.stringify(locations))
    localStorage.setItem(
      STORAGE_KEYS.schemaVersion,
      String(DATA_SCHEMA_VERSION)
    )
  } catch (error) {
    console.error('Unable to save parking data:', error)
  }
}

export function loadReservations() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.reservations)
    if (!saved) return []
    const parsed = JSON.parse(saved)
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    console.error('Unable to load reservations:', error)
    return []
  }
}

export function saveReservations(reservations) {
  try {
    localStorage.setItem(
      STORAGE_KEYS.reservations,
      JSON.stringify(reservations)
    )
  } catch (error) {
    console.error('Unable to save reservations:', error)
  }
}

export function loadActivityLog() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.activity)
    if (!saved) return []
    const parsed = JSON.parse(saved)
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    console.error('Unable to load activity log:', error)
    return []
  }
}

export function saveActivityLog(entries) {
  try {
    localStorage.setItem(
      STORAGE_KEYS.activity,
      JSON.stringify(entries.slice(0, MAX_ACTIVITY_ENTRIES))
    )
  } catch (error) {
    console.error('Unable to save activity log:', error)
  }
}

export function createActivityEvent(type, message, details = {}) {
  return {
    id: `ACT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    type,
    message,
    details,
    timestamp: new Date().toISOString()
  }
}

export function loadWaitlist() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.waitlist)
    if (!saved) return []
    const parsed = JSON.parse(saved)
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    console.error('Unable to load waitlist:', error)
    return []
  }
}

export function saveWaitlist(entries) {
  try {
    localStorage.setItem(STORAGE_KEYS.waitlist, JSON.stringify(entries))
  } catch (error) {
    console.error('Unable to save waitlist:', error)
  }
}

export function loadNotifications() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.notifications)
    if (!saved) return []
    const parsed = JSON.parse(saved)
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    console.error('Unable to load notifications:', error)
    return []
  }
}

export function saveNotifications(items) {
  try {
    localStorage.setItem(
      STORAGE_KEYS.notifications,
      JSON.stringify(items.slice(0, 120))
    )
  } catch (error) {
    console.error('Unable to save notifications:', error)
  }
}

export function loadSafetyReports() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.safetyReports)
    if (!saved) return []
    const parsed = JSON.parse(saved)
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    console.error('Unable to load safety reports:', error)
    return []
  }
}

export function saveSafetyReports(reports) {
  try {
    localStorage.setItem(STORAGE_KEYS.safetyReports, JSON.stringify(reports))
  } catch (error) {
    console.error('Unable to save safety reports:', error)
  }
}

export function loadParkedVehicles() {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.parkedVehicles)
    if (!saved) return []
    const parsed = JSON.parse(saved)
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    console.error('Unable to load parked vehicles:', error)
    return []
  }
}

export function saveParkedVehicles(records) {
  try {
    localStorage.setItem(STORAGE_KEYS.parkedVehicles, JSON.stringify(records))
  } catch (error) {
    console.error('Unable to save parked vehicles:', error)
  }
}
