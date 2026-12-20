/**
 * Intelligent Universal Parking Recommendation Engine.
 *
 * Ranks discovered parking facilities using ONLY real or verified/explicitly
 * normalized fields:
 * - Distance & walking time to destination
 * - Driving distance from starting location (when provided)
 * - Verified available spaces (if available; UNKNOWN is never boosted)
 * - Known pricing (if available; Price Unknown is never treated as Free)
 * - EV charging & accessibility suitability
 * - Real road traffic delay (when a live traffic provider is connected)
 */

export function scoreUniversalFacility(facility, criteria = {}) {
  const {
    evOnly = false,
    accessibleOnly = false,
    trafficDelayMinutes = null
  } = criteria

  const reasons = []
  let score = 50

  // 1. Proximity to destination (up to +35 pts)
  const destM = facility.destinationDistanceMeters
  if (Number.isFinite(destM)) {
    const walkPenalty = Math.min(35, destM / 120)
    score += Math.max(0, 35 - walkPenalty)
    if (destM <= 400) {
      reasons.push(`Very short walk to destination (${facility.destinationDistanceText})`)
    } else if (destM <= 1200) {
      reasons.push(`${facility.destinationDistanceText} from destination`)
    }
  }

  // 2. Driving distance from current location (up to +10 pts)
  const driveM = facility.drivingDistanceMeters
  if (Number.isFinite(driveM) && driveM <= 50000) {
    const driveBonus = Math.max(0, 10 - driveM / 5000)
    score += driveBonus
  }

  // 3. Verified availability (strictly only when verified)
  if (facility.availabilityStatus === 'verified' && facility.availableSlots > 0) {
    score += 20
    reasons.push(`${facility.availableSlots} verified free bays`)
  } else if (facility.availabilityStatus === 'full') {
    score -= 40
    reasons.push('Reported full')
  } else if (facility.availabilityStatus === 'out_of_service') {
    score -= 50
    reasons.push('Temporarily unavailable')
  } else if (facility.isSimulated && facility.availableSlots > 0) {
    score += 4
    reasons.push(`${facility.availableSlots} free bays (simulated demo)`)
  } else {
    reasons.push('Availability unknown (no live bay sensor)')
  }

  // 4. Verified / known pricing
  if (facility.isFeeKnown && facility.pricePerHour === 0) {
    score += 12
    reasons.push('Tagged free parking')
  } else if (facility.isFeeKnown && facility.pricePerHour !== null) {
    score += Math.max(0, 8 - facility.pricePerHour / 20)
    reasons.push(`Known fee: ${facility.feeInfo}`)
  }

  // 5. Suitability & traffic delay
  if (facility.evCharging === true) {
    score += evOnly ? 15 : 4
    reasons.push('EV charging noted')
  }
  if (facility.accessible === true) {
    score += accessibleOnly ? 15 : 4
    reasons.push('Accessible bays noted')
  }
  if (Number.isFinite(trafficDelayMinutes) && trafficDelayMinutes > 0) {
    score -= Math.min(18, trafficDelayMinutes)
    reasons.push(`Traffic delay factor (+${trafficDelayMinutes}m)`)
  }

  return {
    ...facility,
    recommendationScore: Math.max(0, Math.round(score)),
    recommendationReasons: reasons
  }
}

export function buildUniversalRecommendations(
  facilities = [],
  criteria = {}
) {
  if (!Array.isArray(facilities) || facilities.length === 0) {
    return {
      bestOverall: null,
      closest: null,
      cheapest: null,
      cheapestNote: 'No parking facilities found to compare prices.',
      mostAvailable: null,
      mostAvailableNote: 'No parking facilities found.',
      ranked: []
    }
  }

  const scored = facilities
    .map((f) => scoreUniversalFacility(f, criteria))
    .sort((a, b) => b.recommendationScore - a.recommendationScore)

  const bestOverall = scored[0] || null

  const closest =
    [...scored]
      .filter((f) => Number.isFinite(f.destinationDistanceMeters))
      .sort(
        (a, b) => a.destinationDistanceMeters - b.destinationDistanceMeters
      )[0] || null

  const pricedCandidates = scored.filter(
    (f) => f.isFeeKnown && f.pricePerHour !== null
  )
  const cheapest =
    pricedCandidates.sort((a, b) => a.pricePerHour - b.pricePerHour)[0] || null

  const verifiedOpenCandidates = scored.filter(
    (f) => f.isAvailabilityVerified && Number.isFinite(f.availableSlots)
  )
  const mostAvailable =
    verifiedOpenCandidates.sort(
      (a, b) => b.availableSlots - a.availableSlots
    )[0] || null

  return {
    bestOverall,
    closest,
    cheapest,
    cheapestNote: cheapest
      ? `${cheapest.feeInfo} (${cheapest.destinationDistanceText} from destination)`
      : 'No discovered facilities report verified hourly prices.',
    mostAvailable,
    mostAvailableNote: mostAvailable
      ? `${mostAvailable.availableSlots} verified free slots`
      : 'Availability unknown — no facility in this area publishes a live bay sensor feed yet.',
    ranked: scored
  }
}
