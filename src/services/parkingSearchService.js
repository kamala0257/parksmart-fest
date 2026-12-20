/**
 * Universal Destination-Based Parking Search Service.
 *
 * Searches parking facilities around an arbitrary destination (`destLat, destLng`)
 * within a configurable radius and evaluates honest filters without inventing
 * real slot occupancy or pricing.
 */
import {
  discoverNearbyParking,
  normalizeDemoLocationToUniversal
} from './parkingProviderService.js'

export function filterUniversalFacilities(facilities = [], filters = {}) {
  const {
    availableOnly = false,
    evOnly = false,
    accessibleOnly = false,
    maxPrice = 'any'
  } = filters

  return facilities.filter((f) => {
    if (availableOnly) {
      // Strictly never treat UNKNOWN availability as available when filtering for verified spaces
      const verifiedFree = f.isAvailabilityVerified && Number(f.availableSlots) > 0
      const simulatedFree = f.isSimulated && Number(f.availableSlots) > 0
      if (!verifiedFree && !simulatedFree) return false
    }
    if (evOnly && f.evCharging !== true) return false
    if (accessibleOnly && f.accessible !== true) return false
    if (maxPrice === 'free' && f.pricePerHour !== 0) return false
    if (maxPrice === 'known' && !f.isFeeKnown) return false
    return true
  })
}

export async function searchParkingAroundDestination({
  destination,
  currentLocation = null,
  radiusKm = 3,
  filters = {},
  demoLocations = [],
  includeDemoFallback = false,
  signal
} = {}) {
  if (
    !destination ||
    !Number.isFinite(destination.latitude) ||
    !Number.isFinite(destination.longitude)
  ) {
    return {
      ok: false,
      facilities: [],
      allDiscovered: [],
      unknownAvailabilityCount: 0,
      source: 'none',
      error: 'Select a valid destination first.'
    }
  }

  const radiusMeters = Math.max(200, Math.round(Number(radiusKm || 3) * 1000))
  const providerRes = await discoverNearbyParking({
    destLat: destination.latitude,
    destLng: destination.longitude,
    radiusMeters,
    userPosition: currentLocation,
    signal
  })

  const normalizedDemo = (Array.isArray(demoLocations) ? demoLocations : [])
    .map((loc) =>
      normalizeDemoLocationToUniversal(loc, {
        destLat: destination.latitude,
        destLng: destination.longitude,
        userPosition: currentLocation
      })
    )
    .filter(Boolean)

  // Only include Anakapalle demo lots automatically if the destination itself is within radius of them,
  // or if the user explicitly enabled `includeDemoFallback`
  const nearbyDemo = normalizedDemo.filter(
    (d) =>
      includeDemoFallback ||
      (d.destinationDistanceMeters !== null &&
        d.destinationDistanceMeters <= radiusMeters)
  )

  const combined = [...providerRes.facilities, ...nearbyDemo].sort(
    (a, b) =>
      (a.destinationDistanceMeters ?? 9999999) -
      (b.destinationDistanceMeters ?? 9999999)
  )

  const filtered = filterUniversalFacilities(combined, filters)
  const unknownAvailabilityCount = combined.filter(
    (f) => f.availabilityStatus === 'unknown'
  ).length

  return {
    ok: providerRes.ok || nearbyDemo.length > 0,
    facilities: filtered,
    allDiscovered: combined,
    unknownAvailabilityCount,
    source: providerRes.source,
    usedDemoFallback: nearbyDemo.length > 0 && providerRes.facilities.length === 0,
    error: providerRes.error
  }
}
