/**
 * Intelligent Route Comparison & Smart Congestion Reduction Engine (Parts 5 & 6).
 *
 * Evaluates parking routes & destination distribution across:
 * - Geographic / straight-line or OSRM routing distance
 * - Road segment travel time + congestion delay
 * - Entrance queue waiting time
 * - Open slot availability & full-facility prevention
 * - Accessible / EV / vehicle compatibility
 *
 * Every output carries transparent scoring reasons and `isSimulatedTraffic` /
 * `isSimulatedRouting` provenance flags.
 */
import {
  calculateGeoDistanceMeters,
  evaluateZoneRecommendation,
  formatGeoDistance,
  getZoneMetrics,
  getZoneStatus
} from '../utils/parkingMetrics.js'
import { TRAFFIC_LEVEL_META } from './trafficService.js'

const CONGESTION_WAIT_WEIGHT = {
  flowing: 0,
  moderate: 5,
  heavy: 14,
  severe: 26,
  unknown: 8
}

export function compareRoutesForZone({
  zone,
  userPosition = null,
  trafficSegments = []
}) {
  if (!zone) return null

  const matchingSegments = trafficSegments.filter(
    (seg) =>
      Array.isArray(seg.servesLocationIds) &&
      seg.servesLocationIds.includes(Number(zone.id)) ||
      (zone.surroundingRoads || []).some((road) =>
        seg.roadName.toLowerCase().includes(road.toLowerCase())
      )
  )

  const candidates = (
    matchingSegments.length > 0 ? matchingSegments : trafficSegments.slice(0, 2)
  ).map((seg) => {
    const queueWait = Number(zone.estimatedWaitMinutes ?? 0)
    const totalApproachMinutes = seg.totalMinutes + queueWait
    const penaltyScore =
      totalApproachMinutes +
      (CONGESTION_WAIT_WEIGHT[seg.congestionLevel] ?? 6)

    return {
      segmentId: seg.id,
      roadName: seg.roadName,
      corridorName: seg.name,
      direction: seg.direction,
      distanceKm: seg.distanceKm,
      baseTravelMinutes: seg.baseTravelMinutes,
      delayMinutes: seg.delayMinutes,
      queueWaitMinutes: queueWait,
      totalApproachMinutes,
      congestionLevel: seg.congestionLevel,
      congestionLabel: seg.congestionLabel,
      color: seg.color,
      coordinates: seg.coordinates,
      penaltyScore
    }
  })

  if (candidates.length === 0) {
    return {
      zoneId: zone.id,
      zoneName: zone.name,
      hasRouteComparison: false,
      fastestRoute: null,
      leastCongestedRoute: null,
      alternatives: [],
      gpsDistanceText: null
    }
  }

  const fastestRoute = [...candidates].sort(
    (a, b) => a.totalApproachMinutes - b.totalApproachMinutes
  )[0]

  const leastCongestedRoute = [...candidates].sort((a, b) => {
    const rankA = TRAFFIC_LEVEL_META[a.congestionLevel]?.rank ?? 2
    const rankB = TRAFFIC_LEVEL_META[b.congestionLevel]?.rank ?? 2
    if (rankA !== rankB) return rankA - rankB
    return a.delayMinutes - b.delayMinutes
  })[0]

  let gpsDistanceMeters = null
  if (userPosition && Number.isFinite(userPosition.latitude)) {
    const targetLat = zone.entrancePoint?.lat ?? zone.lat
    const targetLng = zone.entrancePoint?.lng ?? zone.lng
    gpsDistanceMeters = calculateGeoDistanceMeters(
      userPosition.latitude,
      userPosition.longitude,
      targetLat,
      targetLng
    )
  }

  return {
    zoneId: zone.id,
    zoneName: zone.name,
    hasRouteComparison: true,
    fastestRoute,
    leastCongestedRoute,
    alternatives: candidates,
    gpsDistanceMeters,
    gpsDistanceText:
      gpsDistanceMeters !== null ? formatGeoDistance(gpsDistanceMeters) : null,
    isSimulated: true
  }
}

/**
 * Part 6 Smart Congestion Reduction:
 * Balances arrivals across open facilities by factoring corridor traffic delay,
 * queue wait time, occupancy pressure (>85% nearly full warning), and verified
 * alternative entrances.
 */
export function computeSmartDistributionPlan({
  locations = [],
  trafficSegments = [],
  userPosition = null,
  criteria = {}
} = {}) {
  const evaluated = locations.map((loc) => {
    const base = evaluateZoneRecommendation(loc, criteria)
    const metrics = getZoneMetrics(loc)
    const zoneStatus = getZoneStatus(loc)
    const routeComp = compareRoutesForZone({
      zone: loc,
      userPosition,
      trafficSegments
    })
    const bestCorridor = routeComp?.leastCongestedRoute || null
    const trafficPenalty = bestCorridor
      ? (CONGESTION_WAIT_WEIGHT[bestCorridor.congestionLevel] ?? 4)
      : 0
    const queueWait = Number(loc.estimatedWaitMinutes ?? 0)
    const nearlyFullPenalty = metrics.occupancyPercentage >= 85 ? 16 : 0
    const fullOrBlocked =
      zoneStatus === 'Full' ||
      zoneStatus === 'Blocked' ||
      zoneStatus === 'Maintenance'

    const adjustedScore = fullOrBlocked
      ? 0
      : Math.max(
          1,
          Math.round(
            base.recommendedScore - trafficPenalty * 0.6 - queueWait * 0.8 - nearlyFullPenalty
          )
        )

    const distributionReasons = [...base.reasons]
    if (bestCorridor) {
      distributionReasons.push(
        `Approach via ${bestCorridor.roadName}: ${bestCorridor.congestionLabel} (~+${bestCorridor.delayMinutes} min delay)`
      )
    }
    if (metrics.occupancyPercentage >= 85 && !fullOrBlocked) {
      distributionReasons.push('High occupancy (>85%) — consider overflow zone')
    }
    if (Array.isArray(loc.alternativeEntrances) && loc.alternativeEntrances.length > 0) {
      distributionReasons.push(
        `Alternative entrance: ${loc.alternativeEntrances[0].name}`
      )
    }

    return {
      ...base,
      metrics,
      zoneStatus,
      routeComparison: routeComp,
      distributionScore: adjustedScore,
      isFull: zoneStatus === 'Full',
      isNearlyFull: !fullOrBlocked && metrics.occupancyPercentage >= 85,
      distributionReasons
    }
  })

  const openRanked = evaluated
    .filter((item) => item.eligible && item.metrics.availableSlots > 0)
    .sort((a, b) => b.distributionScore - a.distributionScore)

  const primaryRecommendation = openRanked[0] || null
  const alternativeRecommendations = openRanked.slice(1, 3)

  const overflowWarnings = evaluated
    .filter((item) => item.isFull || item.isNearlyFull || item.congestionLevel === 'Heavy')
    .map((item) => ({
      locationId: item.id,
      locationName: item.name,
      issue: item.isFull
        ? 'Facility full — avoid entrance circulation'
        : item.isNearlyFull
          ? `Nearly full (${item.metrics.occupancyPercentage}%)`
          : `Heavy gate congestion (~${item.estimatedWaitMinutes ?? 0} min wait)`,
      redirectZoneName: primaryRecommendation?.name || 'Check other open zones',
      redirectZoneId: primaryRecommendation?.id || null
    }))

  return {
    primaryRecommendation,
    alternativeRecommendations,
    overflowWarnings,
    rankedZones: evaluated.sort((a, b) => b.distributionScore - a.distributionScore),
    isSimulated: true
  }
}

const PUBLIC_OSRM_BASE = 'https://router.project-osrm.org'

/**
 * Fetches a single driving or walking route leg using a configured routing API
 * (`VITE_ROUTING_API_URL`) or public OSRM, falling back cleanly to straight-line
 * illustrative geometry when offline or unreachable.
 */
export async function fetchRouteLeg({
  from,
  to,
  mode = 'driving',
  routingApiUrl = '',
  trafficDelayMinutes = 0,
  signal
} = {}) {
  if (
    !from ||
    !to ||
    !Number.isFinite(from.latitude) ||
    !Number.isFinite(from.longitude) ||
    !Number.isFinite(to.latitude) ||
    !Number.isFinite(to.longitude)
  ) {
    return null
  }

  const straightMeters = calculateGeoDistanceMeters(
    from.latitude,
    from.longitude,
    to.latitude,
    to.longitude
  )
  const fallbackSpeedMPerMin = mode === 'walking' ? 78 : 420
  const fallbackMinutes = Math.max(
    1,
    Math.round((straightMeters || 0) / fallbackSpeedMPerMin) +
      (mode === 'driving' ? Number(trafficDelayMinutes || 0) : 0)
  )

  const fallbackResult = {
    mode,
    isRealRouting: false,
    isSimulatedRoute: true,
    distanceMeters: straightMeters,
    distanceText: formatGeoDistance(straightMeters),
    durationMinutes: fallbackMinutes,
    durationText: `~${fallbackMinutes} min (straight-line estimate)`,
    trafficDelayMinutes: mode === 'driving' ? Number(trafficDelayMinutes || 0) : 0,
    polyline: [
      [from.latitude, from.longitude],
      [to.latitude, to.longitude]
    ],
    sourceLabel: 'Illustrative straight-line estimate (routing provider unavailable)'
  }

  // Avoid cross-ocean OSRM requests if user is testing across continents (>500 km away)
  if (straightMeters !== null && straightMeters > 500000 && !routingApiUrl) {
    return fallbackResult
  }

  const base = routingApiUrl || PUBLIC_OSRM_BASE
  const profile = mode === 'walking' ? 'foot' : 'driving'
  const url = `${base}/route/v1/${profile}/${from.longitude},${from.latitude};${to.longitude},${to.latitude}?overview=full&geometries=geojson`

  try {
    const controller = signal ? null : new AbortController()
    const timer = controller
      ? setTimeout(() => controller.abort(), 8000)
      : null
    const res = await fetch(url, { signal: signal || controller?.signal })
    if (timer) clearTimeout(timer)
    if (!res.ok) throw new Error(`Routing returned HTTP ${res.status}`)

    const json = await res.json()
    const route = json?.routes?.[0]
    const coords = route?.geometry?.coordinates
    if (!route || !Array.isArray(coords) || coords.length < 2) {
      return fallbackResult
    }

    const baseMin = Math.max(1, Math.round(route.duration / 60))
    const delay = mode === 'driving' ? Number(trafficDelayMinutes || 0) : 0
    return {
      mode,
      isRealRouting: true,
      isSimulatedRoute: false,
      distanceMeters: Math.round(route.distance),
      distanceText: formatGeoDistance(Math.round(route.distance)),
      durationMinutes: baseMin + delay,
      durationText: `${baseMin + delay} min${delay > 0 ? ` (+${delay}m delay)` : ''}`,
      trafficDelayMinutes: delay,
      polyline: coords.map(([lng, lat]) => [lat, lng]),
      sourceLabel: routingApiUrl ? 'Configured Routing API' : 'OpenStreetMap OSRM'
    }
  } catch {
    return fallbackResult
  }
}

/**
 * Plans the complete two-section journey:
 * A. Starting / Current Location -> Selected Parking Facility (Driving)
 * B. Selected Parking Facility -> Destination (Walking)
 */
export async function planTwoLegJourney({
  currentLocation,
  parkingFacility,
  destination,
  routingApiUrl = '',
  trafficDelayMinutes = 0,
  signal
} = {}) {
  if (!parkingFacility) {
    return { drivingLeg: null, walkingLeg: null }
  }

  const facilityPoint = {
    latitude: parkingFacility.latitude,
    longitude: parkingFacility.longitude
  }

  const [drivingLeg, walkingLeg] = await Promise.all([
    currentLocation && Number.isFinite(currentLocation.latitude)
      ? fetchRouteLeg({
          from: currentLocation,
          to: facilityPoint,
          mode: 'driving',
          routingApiUrl,
          trafficDelayMinutes,
          signal
        })
      : Promise.resolve(null),
    destination && Number.isFinite(destination.latitude)
      ? fetchRouteLeg({
          from: facilityPoint,
          to: destination,
          mode: 'walking',
          routingApiUrl,
          signal
        })
      : Promise.resolve(null)
  ])

  return { drivingLeg, walkingLeg }
}
