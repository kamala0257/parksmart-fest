import { getZoneMetrics, getZoneStatus } from '../../utils/parkingMetrics.js'

/**
 * FestCast baseline demand prediction heuristic.
 *
 * IMPORTANT: No historical festival parking dataset or trained ML model
 * is connected. This module provides a transparent, deterministic rule-based
 * baseline so it can be replaced later by an AWS Lambda or SageMaker endpoint
 * using the same input/output contract.
 */

const HOURLY_DEMAND_CURVE = {
  8: 0.72,
  9: 0.82,
  10: 0.94,
  11: 1.04,
  12: 1.08,
  13: 1.0,
  14: 0.96,
  15: 1.04,
  16: 1.14,
  17: 1.24,
  18: 1.32,
  19: 1.3,
  20: 1.22,
  21: 1.06,
  22: 0.84
}

const INTENSITY_MULTIPLIERS = {
  Light: 0.88,
  Normal: 1.0,
  Peak: 1.18
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.round(value)))
}

function classifyRisk(occupancyPct) {
  if (occupancyPct >= 85) return 'High'
  if (occupancyPct >= 60) return 'Moderate'
  return 'Low'
}

export function getBestArrivalHours(zone, eventIntensity = 'Normal') {
  const intensityFactor = INTENSITY_MULTIPLIERS[eventIntensity] || 1.0
  const { occupancyPercentage } = getZoneMetrics(zone)
  const congestionBias =
    zone.congestionLevel === 'Heavy'
      ? 6
      : zone.congestionLevel === 'Low'
        ? -5
        : 0

  const candidates = [8, 9, 10, 13, 14, 15, 21, 22].map((hour) => {
    const multiplier = HOURLY_DEMAND_CURVE[hour] || 1.0
    const predicted = clampPercent(
      occupancyPercentage * multiplier * intensityFactor + congestionBias
    )
    return {
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      predictedOccupancyPct: predicted
    }
  })

  return candidates
    .sort((a, b) => a.predictedOccupancyPct - b.predictedOccupancyPct)
    .slice(0, 2)
}

export function forecastDemand(locations = [], options = {}) {
  const rawHour = Number(options.targetHour)
  const targetHour =
    Number.isFinite(rawHour) && rawHour >= 8 && rawHour <= 22
      ? Math.floor(rawHour)
      : 18
  const eventIntensity = INTENSITY_MULTIPLIERS[options.eventIntensity]
    ? options.eventIntensity
    : 'Normal'

  const hourMultiplier = HOURLY_DEMAND_CURVE[targetHour] || 1.0
  const intensityMultiplier = INTENSITY_MULTIPLIERS[eventIntensity]

  const zones = locations.map((zone) => {
    const metrics = getZoneMetrics(zone)
    const status = getZoneStatus(zone)
    const congestionBias =
      zone.congestionLevel === 'Heavy'
        ? 6
        : zone.congestionLevel === 'Low'
          ? -5
          : 0

    const predictedOccupancyPct =
      status === 'Blocked' || status === 'Maintenance'
        ? 100
        : clampPercent(
            metrics.occupancyPercentage * hourMultiplier * intensityMultiplier +
              congestionBias
          )

    const estimatedOpenSlots =
      status === 'Blocked' || status === 'Maintenance'
        ? 0
        : Math.max(
            0,
            Math.round(metrics.totalSlots * (1 - predictedOccupancyPct / 100))
          )

    const suggestedArrivalWindows = getBestArrivalHours(zone, eventIntensity)

    return {
      locationId: zone.id,
      locationName: zone.name,
      zoneStatus: status,
      currentOccupancyPct: metrics.occupancyPercentage,
      predictedOccupancyPct,
      estimatedOpenSlots,
      totalSlots: metrics.totalSlots,
      congestionLevel: zone.congestionLevel || 'Moderate',
      riskLevel: classifyRisk(predictedOccupancyPct),
      suggestedArrivalWindows,
      rationale: `Current ${metrics.occupancyPercentage}% × time factor ${hourMultiplier.toFixed(2)} × ${eventIntensity.toLowerCase()} intensity (${intensityMultiplier.toFixed(2)})${congestionBias !== 0 ? ` ${congestionBias > 0 ? '+' : ''}${congestionBias}% congestion adjustment` : ''}.`
    }
  })

  const hourlyTrend = Object.keys(HOURLY_DEMAND_CURVE).map((hourKey) => {
    const hour = Number(hourKey)
    const factor = HOURLY_DEMAND_CURVE[hour]
    const avgCurrent =
      locations.length > 0
        ? locations.reduce(
            (sum, loc) => sum + getZoneMetrics(loc).occupancyPercentage,
            0
          ) / locations.length
        : 0

    return {
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      predictedOccupancyPct: clampPercent(
        avgCurrent * factor * intensityMultiplier
      )
    }
  })

  const crowdedZones = zones.filter((zone) => zone.riskLevel === 'High')

  return {
    modelType: 'Baseline Heuristic (Non-ML)',
    isHeuristic: true,
    confidence: 'Low — illustrative estimate without historical data',
    limitations: [
      'No historical festival parking dataset or trained AI/SageMaker model is connected.',
      'Does not account for live weather, stage schedules, road closures, or sudden crowd surges.',
      'Interface is modular so an AWS Lambda or SageMaker endpoint can replace this engine later.'
    ],
    targetHour,
    eventIntensity,
    zones,
    crowdedZones,
    hourlyTrend
  }
}
