/**
 * Modular Parking Occupancy Architecture (Part 3).
 *
 * Unifies occupancy telemetry across:
 * - Ultrasonic parking bay sensors
 * - IoT Core occupancy gateways
 * - Authorized CCTV / Computer Vision detections
 * - AWS Backend / DynamoDB API updates
 * - Local Demo simulator
 *
 * CRITICAL SAFETY RULE:
 * `UNKNOWN` bays must NEVER be treated or booked as `AVAILABLE`.
 */
import { buildVisualSlots } from '../utils/parkingMetrics.js'

export const OCCUPANCY_STATUSES = {
  AVAILABLE: 'AVAILABLE',
  OCCUPIED: 'OCCUPIED',
  RESERVED: 'RESERVED',
  UNKNOWN: 'UNKNOWN',
  OUT_OF_SERVICE: 'OUT_OF_SERVICE'
}

export const OCCUPANCY_DATA_SOURCES = [
  'demo-simulator',
  'ultrasonic-sensor',
  'iot-gateway',
  'cv-camera',
  'backend-api'
]

export const DEFAULT_STALE_THRESHOLD_MS = 5 * 60 * 1000 // 5 minutes

export function mapRawStatusToOccupancyStatus(rawStatus) {
  const s = String(rawStatus || '').trim().toLowerCase()
  if (s === 'available' || s === 'free') return OCCUPANCY_STATUSES.AVAILABLE
  if (s === 'occupied') return OCCUPANCY_STATUSES.OCCUPIED
  if (s === 'reserved') return OCCUPANCY_STATUSES.RESERVED
  if (s === 'blocked' || s === 'out_of_service' || s === 'maintenance') {
    return OCCUPANCY_STATUSES.OUT_OF_SERVICE
  }
  return OCCUPANCY_STATUSES.UNKNOWN
}

export function isOccupancyStale(
  lastUpdated,
  nowMs = Date.now(),
  thresholdMs = DEFAULT_STALE_THRESHOLD_MS
) {
  if (!lastUpdated) return true
  const ts = new Date(lastUpdated).getTime()
  if (!Number.isFinite(ts)) return true
  return nowMs - ts > thresholdMs
}

export function isSlotBookable(slotModel) {
  return slotModel?.occupancyStatus === OCCUPANCY_STATUSES.AVAILABLE
}

export function normalizeSlotModel(rawSlot, location = {}, nowMs = Date.now()) {
  const occupancyStatus = mapRawStatusToOccupancyStatus(
    rawSlot?.occupancyStatus ?? rawSlot?.status
  )
  const lastUpdated =
    rawSlot?.lastUpdated || location?.updatedAt || new Date(nowMs).toISOString()
  const stale = isOccupancyStale(lastUpdated, nowMs)
  const dataSource =
    rawSlot?.dataSource ||
    (location?.isDemoLocation !== false ? 'demo-simulator' : 'backend-api')

  return {
    slotId: rawSlot?.slotId || rawSlot?.id,
    facilityId: String(location?.id ?? rawSlot?.facilityId ?? ''),
    zone: rawSlot?.zone || location?.name || 'Parking Zone',
    coordinates:
      rawSlot?.coordinates ||
      (Number.isFinite(rawSlot?.row) && Number.isFinite(rawSlot?.col)
        ? {
            gridRow: rawSlot.row + 1,
            gridCol: rawSlot.col + 1,
            facilityLat: location?.lat ?? null,
            facilityLng: location?.lng ?? null
          }
        : null),
    occupancyStatus,
    reservationStatus:
      occupancyStatus === OCCUPANCY_STATUSES.RESERVED
        ? 'RESERVED'
        : occupancyStatus === OCCUPANCY_STATUSES.OCCUPIED
          ? 'IN_USE'
          : occupancyStatus === OCCUPANCY_STATUSES.OUT_OF_SERVICE
            ? 'DISABLED'
            : occupancyStatus === OCCUPANCY_STATUSES.UNKNOWN
              ? 'UNVERIFIED'
              : 'NONE',
    vehicleTypes: Array.isArray(rawSlot?.compatibleVehicles)
      ? rawSlot.compatibleVehicles
      : ['Car'],
    isEvCharging: Boolean(rawSlot?.isEvCharging),
    isAccessible: Boolean(rawSlot?.isAccessible),
    isFamilyDropOff: Boolean(rawSlot?.isFamilyDropOff),
    lastUpdated,
    isStale: stale,
    dataSource,
    confidence:
      typeof rawSlot?.confidence === 'number' ? rawSlot.confidence : null
  }
}

export function buildNormalizedFacilityOccupancy(
  location,
  nowMs = Date.now()
) {
  if (!location) return null
  const visualSlots = buildVisualSlots(location)
  const normalizedSlots = visualSlots.map((slot) =>
    normalizeSlotModel(slot, location, nowMs)
  )

  const counts = normalizedSlots.reduce(
    (acc, slot) => {
      acc[slot.occupancyStatus] = (acc[slot.occupancyStatus] || 0) + 1
      if (slot.isStale) acc.staleCount += 1
      return acc
    },
    {
      AVAILABLE: 0,
      OCCUPIED: 0,
      RESERVED: 0,
      UNKNOWN: 0,
      OUT_OF_SERVICE: 0,
      staleCount: 0
    }
  )

  return {
    facilityId: String(location.id),
    facilityName: location.name,
    isDemoLocation: location.isDemoLocation !== false,
    lastUpdated: location.updatedAt || null,
    isStale: isOccupancyStale(location.updatedAt, nowMs),
    dataSource:
      location.isDemoLocation !== false ? 'demo-simulator' : 'backend-api',
    slots: normalizedSlots,
    counts
  }
}

/**
 * Prepares an adapter interface so external ultrasonic / IoT Core / CV updates
 * can patch facility slot overrides safely in one place.
 */
export function applyOccupancySensorUpdates(location, updates = []) {
  if (!location || !Array.isArray(updates) || updates.length === 0) {
    return location
  }
  const nextOverrides = { ...(location.slotOverrides || {}) }
  const nowIso = new Date().toISOString()

  for (const item of updates) {
    if (!item?.slotId) continue
    const normalizedStatus = mapRawStatusToOccupancyStatus(item.occupancyStatus)
    if (normalizedStatus === OCCUPANCY_STATUSES.AVAILABLE) {
      nextOverrides[item.slotId] = 'available'
    } else if (normalizedStatus === OCCUPANCY_STATUSES.OCCUPIED) {
      nextOverrides[item.slotId] = 'occupied'
    } else if (normalizedStatus === OCCUPANCY_STATUSES.RESERVED) {
      nextOverrides[item.slotId] = 'reserved'
    } else if (normalizedStatus === OCCUPANCY_STATUSES.OUT_OF_SERVICE) {
      nextOverrides[item.slotId] = 'blocked'
    } else {
      nextOverrides[item.slotId] = 'unknown'
    }
  }

  return {
    ...location,
    slotOverrides: nextOverrides,
    updatedAt: nowIso
  }
}
