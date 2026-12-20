/**
 * Universal Parking Facility Provider Service.
 *
 * Supplies a clean, provider-agnostic adapter layer for discovering real
 * parking facilities near ANY coordinates globally:
 * 1. Custom registered JS provider (`registerParkingProvider`)
 * 2. Configured backend proxy (`VITE_PARKING_SEARCH_API_URL` / AWS Lambda)
 * 3. OpenStreetMap Overpass API (`amenity=parking` / `charging_station`)
 *
 * TRUTH & INTEGRITY RULES:
 * - Never fabricates live slot counts or hourly fees.
 * - When a provider only knows lot geometry/location without a live sensor feed,
 *   `isAvailabilityVerified` MUST remain `false` and `availabilityLabel` MUST
 *   report `"Availability unknown"`.
 */
import { appConfig } from '../config/appConfig.js'
import {
  calculateGeoDistanceMeters,
  formatGeoDistance,
  getZoneMetrics,
  getZoneStatus
} from '../utils/parkingMetrics.js'

let externalParkingProvider = null

export function registerParkingProvider(provider) {
  externalParkingProvider = provider || null
}

function estimateWalkMinutes(meters) {
  if (!Number.isFinite(meters) || meters < 0) return null
  return Math.max(1, Math.round(meters / 78))
}

function parseOsmPriceInfo(tags = {}) {
  const fee = String(tags.fee || '').toLowerCase()
  const charge = tags.charge ? String(tags.charge).trim() : ''
  if (fee === 'no' || fee === 'free') {
    return {
      pricePerHour: 0,
      feeInfo: 'Free (OSM tagged)',
      isFeeKnown: true
    }
  }
  if (charge) {
    const numMatch = charge.match(/(\d+(?:\.\d+)?)/)
    return {
      pricePerHour: numMatch ? Number(numMatch[1]) : null,
      feeInfo: `${charge} (OSM tagged)`,
      isFeeKnown: true
    }
  }
  if (fee === 'yes') {
    return {
      pricePerHour: null,
      feeInfo: 'Paid — exact rate unknown (OSM)',
      isFeeKnown: false
    }
  }
  return {
    pricePerHour: null,
    feeInfo: 'Price unknown',
    isFeeKnown: false
  }
}

export function normalizeUniversalFacility(
  raw,
  { destLat, destLng, userPosition = null } = {}
) {
  const lat = Number(raw.latitude ?? raw.lat)
  const lng = Number(raw.longitude ?? raw.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const destMeters =
    Number.isFinite(destLat) && Number.isFinite(destLng)
      ? calculateGeoDistanceMeters(lat, lng, destLat, destLng)
      : null

  const userMeters =
    userPosition &&
    Number.isFinite(userPosition.latitude) &&
    Number.isFinite(userPosition.longitude)
      ? calculateGeoDistanceMeters(
          userPosition.latitude,
          userPosition.longitude,
          lat,
          lng
        )
      : null

  const isSimulated = Boolean(raw.isSimulated || raw.isDemoLocation)
  const isAvailabilityVerified = Boolean(raw.isAvailabilityVerified)
  const availableSlots =
    Number.isFinite(Number(raw.availableSlots)) &&
    (isAvailabilityVerified || isSimulated)
      ? Math.max(0, Math.floor(Number(raw.availableSlots)))
      : null
  const totalSlots = Number.isFinite(Number(raw.totalSlots))
    ? Math.max(0, Math.floor(Number(raw.totalSlots)))
    : null
  const occupiedSlots =
    Number.isFinite(Number(raw.occupiedSlots)) &&
    (isAvailabilityVerified || isSimulated)
      ? Math.max(0, Math.floor(Number(raw.occupiedSlots)))
      : null

  let availabilityStatus = 'unknown'
  let availabilityLabel = 'Availability unknown'
  if (raw.status === 'blocked' || raw.status === 'maintenance') {
    availabilityStatus = 'out_of_service'
    availabilityLabel = raw.status === 'blocked' ? 'Blocked' : 'Maintenance'
  } else if (isAvailabilityVerified && availableSlots !== null) {
    availabilityStatus = availableSlots > 0 ? 'verified' : 'full'
    availabilityLabel =
      availableSlots > 0 ? `${availableSlots} verified free` : 'Full (0 free)'
  } else if (isSimulated && availableSlots !== null) {
    availabilityStatus = availableSlots > 0 ? 'simulated' : 'full'
    availabilityLabel =
      availableSlots > 0
        ? `${availableSlots} free (Simulated Demo)`
        : 'Full (Simulated Demo)'
  } else if (totalSlots !== null) {
    availabilityLabel = `Availability unknown (~${totalSlots} mapped total spaces)`
  }

  return {
    id: String(raw.id),
    name: raw.name || 'Public Parking Facility',
    address: raw.address || 'Address unavailable (mapped coordinates)',
    latitude: lat,
    longitude: lng,
    destinationDistanceMeters: destMeters,
    destinationDistanceText:
      destMeters !== null ? formatGeoDistance(destMeters) : 'N/A',
    walkingDistanceMeters: destMeters,
    walkingDistanceText:
      destMeters !== null ? formatGeoDistance(destMeters) : 'N/A',
    walkingMinutes: estimateWalkMinutes(destMeters),
    drivingDistanceMeters: userMeters,
    drivingDistanceText:
      userMeters !== null ? formatGeoDistance(userMeters) : 'Start location not set',
    totalSlots,
    availableSlots,
    occupiedSlots,
    isAvailabilityVerified,
    availabilityStatus,
    availabilityLabel,
    pricePerHour:
      raw.pricePerHour !== undefined && raw.pricePerHour !== null
        ? Number(raw.pricePerHour)
        : null,
    feeInfo: raw.feeInfo || raw.pricingNote || 'Price unknown',
    isFeeKnown: Boolean(
      raw.isFeeKnown ||
        (raw.pricePerHour !== undefined && raw.pricePerHour !== null)
    ),
    operatingHours: raw.operatingHours || raw.openingHours || null,
    isOpeningVerified: Boolean(raw.isOpeningVerified),
    evCharging: raw.evCharging ?? 'unknown',
    accessible: raw.accessible ?? 'unknown',
    parkingType: raw.parkingType || 'surface',
    dataSource: raw.dataSource || 'External Provider',
    lastUpdated: raw.lastUpdated || null,
    isSimulated,
    demoLocationId: isSimulated ? raw.demoLocationId ?? raw.id : null
  }
}

export function normalizeDemoLocationToUniversal(
  loc,
  { destLat, destLng, userPosition = null } = {}
) {
  const metrics = getZoneMetrics(loc)
  const zoneStatus = getZoneStatus(loc)
  return normalizeUniversalFacility(
    {
      id: `demo-${loc.id}`,
      demoLocationId: loc.id,
      name: `${loc.name} (Simulated Demo)`,
      address: loc.address,
      latitude: loc.lat,
      longitude: loc.lng,
      totalSlots: metrics.totalSlots,
      availableSlots: metrics.availableSlots,
      occupiedSlots: metrics.occupiedSlots,
      isAvailabilityVerified: false,
      status: loc.status,
      zoneStatus,
      pricePerHour: loc.pricePerHour ?? null,
      pricingNote: loc.pricingNote || 'Rate unverified (Demo)',
      isFeeKnown: loc.pricePerHour !== undefined && loc.pricePerHour !== null,
      operatingHours: loc.openingHours || '06:00 AM – 11:30 PM',
      isOpeningVerified: false,
      evCharging:
        Array.isArray(loc.evChargingSlots) && loc.evChargingSlots.length > 0
          ? true
          : false,
      accessible: Boolean(loc.accessible),
      dataSource: 'Local Simulated Demo Dataset',
      lastUpdated: loc.updatedAt || null,
      isSimulated: true
    },
    { destLat, destLng, userPosition }
  )
}

function normalizeOverpassElement(el) {
  const lat = Number(el?.lat ?? el?.center?.lat)
  const lng = Number(el?.lon ?? el?.center?.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null

  const tags = el.tags || {}
  const isEvHub = tags.amenity === 'charging_station'
  const rawName =
    tags.name ||
    tags.operator ||
    (isEvHub ? 'EV Charging Parking Station' : 'Public Parking Area')

  const addrParts = [
    tags['addr:housenumber'],
    tags['addr:street'],
    tags['addr:suburb'],
    tags['addr:city']
  ].filter(Boolean)

  const capacityNum = Number.parseInt(String(tags.capacity || ''), 10)
  const totalSlots =
    Number.isFinite(capacityNum) && capacityNum > 0 ? capacityNum : null
  const { pricePerHour, feeInfo, isFeeKnown } = parseOsmPriceInfo(tags)

  const evCharging =
    isEvHub ||
    tags['socket:type2'] ||
    tags['motorcar:charging'] ||
    tags['capacity:charging']
      ? true
      : 'unknown'

  const accessible =
    tags.wheelchair === 'yes' ||
    tags.wheelchair === 'designated' ||
    Number(tags['capacity:disabled']) > 0
      ? true
      : tags.wheelchair === 'no'
        ? false
        : 'unknown'

  return {
    id: `osm-${el.type}-${el.id}`,
    name: rawName,
    address:
      addrParts.length > 0
        ? addrParts.join(', ')
        : tags.parking
          ? `${tags.parking} parking · OpenStreetMap`
          : 'Mapped on OpenStreetMap',
    latitude: lat,
    longitude: lng,
    totalSlots,
    availableSlots: null,
    occupiedSlots: null,
    isAvailabilityVerified: false,
    pricePerHour,
    feeInfo,
    isFeeKnown,
    operatingHours: tags.opening_hours || null,
    isOpeningVerified: Boolean(tags.opening_hours),
    evCharging,
    accessible,
    parkingType: tags.parking || (isEvHub ? 'ev_charging' : 'public'),
    dataSource: 'OpenStreetMap (Overpass)',
    lastUpdated: new Date().toISOString(),
    isSimulated: false
  }
}

export async function discoverNearbyParking({
  destLat,
  destLng,
  radiusMeters = 3000,
  userPosition = null,
  signal
} = {}) {
  if (!Number.isFinite(destLat) || !Number.isFinite(destLng)) {
    return {
      ok: false,
      facilities: [],
      source: 'none',
      error: 'Valid destination coordinates are required.'
    }
  }

  // 1. Custom JS provider override
  if (
    externalParkingProvider &&
    typeof externalParkingProvider.searchNearby === 'function'
  ) {
    try {
      const rawList = await externalParkingProvider.searchNearby({
        destLat,
        destLng,
        radiusMeters,
        userPosition,
        signal
      })
      const facilities = (Array.isArray(rawList) ? rawList : [])
        .map((item) =>
          normalizeUniversalFacility(item, { destLat, destLng, userPosition })
        )
        .filter(Boolean)
      return {
        ok: true,
        facilities,
        source: externalParkingProvider.sourceName || 'External Parking Provider',
        error: null
      }
    } catch (err) {
      return {
        ok: false,
        facilities: [],
        source: externalParkingProvider.sourceName || 'External Parking Provider',
        error: err?.message || 'External parking provider error.'
      }
    }
  }

  // 2. Configured AWS API Gateway / Lambda parking discovery endpoint
  if (appConfig.parkingSearchApiUrl) {
    try {
      const params = new URLSearchParams({
        destLat: String(destLat),
        destLng: String(destLng),
        radiusMeters: String(radiusMeters)
      })
      if (userPosition && Number.isFinite(userPosition.latitude)) {
        params.set('userLat', String(userPosition.latitude))
        params.set('userLng', String(userPosition.longitude))
      }
      const res = await fetch(
        `${appConfig.parkingSearchApiUrl}?${params.toString()}`,
        { signal }
      )
      if (!res.ok) throw new Error(`Parking discovery API HTTP ${res.status}`)
      const json = await res.json()
      const items = json?.data?.facilities || json?.facilities || json?.data || []
      const facilities = (Array.isArray(items) ? items : [])
        .map((item) =>
          normalizeUniversalFacility(item, { destLat, destLng, userPosition })
        )
        .filter(Boolean)
      return {
        ok: true,
        facilities,
        source: 'Configured Backend Parking API',
        error: null
      }
    } catch (err) {
      return {
        ok: false,
        facilities: [],
        source: 'Configured Backend Parking API',
        error: err?.message || 'Configured backend parking API unavailable.'
      }
    }
  }

  // 3. Keyless OpenStreetMap Overpass real parking discovery
  try {
    const query = `[out:json][timeout:12];(node["amenity"="parking"](around:${Math.round(radiusMeters)},${destLat},${destLng});way["amenity"="parking"](around:${Math.round(radiusMeters)},${destLat},${destLng});node["amenity"="charging_station"](around:${Math.round(radiusMeters)},${destLat},${destLng}););out center tags 35;`
    const controller = signal ? null : new AbortController()
    const timer = controller
      ? setTimeout(() => controller.abort(), 12000)
      : null

    const response = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        Accept: 'application/json'
      },
      body: `data=${encodeURIComponent(query)}`,
      signal: signal || controller?.signal
    })
    if (timer) clearTimeout(timer)

    if (!response.ok) {
      throw new Error(`Overpass API returned HTTP ${response.status}`)
    }
    const data = await response.json()
    const elements = Array.isArray(data?.elements) ? data.elements : []
    const facilities = elements
      .map(normalizeOverpassElement)
      .filter(Boolean)
      .map((item) =>
        normalizeUniversalFacility(item, { destLat, destLng, userPosition })
      )
      .filter(Boolean)

    return {
      ok: true,
      facilities,
      source: 'OpenStreetMap (Overpass)',
      error: null
    }
  } catch (err) {
    if (err?.name === 'AbortError') {
      return {
        ok: false,
        facilities: [],
        source: 'OpenStreetMap (Overpass)',
        error: 'Parking search timed out or was cancelled.'
      }
    }
    return {
      ok: false,
      facilities: [],
      source: 'OpenStreetMap (Overpass)',
      error:
        'Live OSM parking discovery is unreachable right now. Connect internet or configure an AWS parking discovery API.'
    }
  }
}
