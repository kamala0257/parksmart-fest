import { normalizeLocationResponse } from './parkingService.js'

/**
 * Backend intelligence services for CrowdFlow recommendations and FestCast.
 * FestCast currently uses a transparent baseline heuristic; if
 * SAGEMAKER_FESTCAST_ENDPOINT is configured later, plug in InvokeEndpoint here.
 */
export function createIntelligenceService(repo) {
  return {
    async getRecommendations(criteria = {}) {
      const locations = await repo.listLocations()
      const vehicle = criteria.vehicle || 'Car'
      const maxDistance = Number(criteria.maxDistance ?? 5)
      const accessibleOnly = Boolean(criteria.accessibleOnly)
      const familyOnly = Boolean(criteria.familyOnly)
      const destination = criteria.destination || 'Any nearby entrance'

      const evaluated = locations.map((loc) => {
        const available = Math.max(0, loc.totalSlots - loc.occupiedSlots)
        const distanceKm = Number.parseFloat(String(loc.distance ?? ''))
        const traffic = loc.congestionLevel || 'Moderate'
        const eligible =
          loc.status === 'open' &&
          available > 0 &&
          (!accessibleOnly || loc.accessible) &&
          (!familyOnly || loc.familyDropOff) &&
          (vehicle === 'Other' || (loc.vehicleTypes || []).includes(vehicle)) &&
          (!Number.isFinite(distanceKm) || distanceKm <= maxDistance)

        const score =
          (loc.totalSlots > 0 ? (available / loc.totalSlots) * 45 : 0) +
          (traffic === 'Low' ? 28 : traffic === 'Moderate' ? 14 : 0) +
          (Number.isFinite(distanceKm) ? Math.max(0, 20 - distanceKm * 10) : 0) +
          (destination !== 'Any nearby entrance' &&
          loc.nearestEntrance === destination
            ? 18
            : 0)

        return {
          ...normalizeLocationResponse(loc),
          available,
          traffic,
          eligible,
          recommendedScore: Math.round(score)
        }
      })

      return {
        criteria,
        recommended: evaluated
          .filter((item) => item.eligible)
          .sort((a, b) => b.recommendedScore - a.recommendedScore),
        methodology:
          'Weighted heuristic using zone availability, congestion, distance, entrance proximity, and AccessPark criteria.'
      }
    },

    async getDemandPredictions(options = {}) {
      const locations = await repo.listLocations()
      const rawHour = Number(options.targetHour)
      const targetHour =
        Number.isFinite(rawHour) && rawHour >= 8 && rawHour <= 22
          ? Math.floor(rawHour)
          : 18
      const factor =
        targetHour >= 17 && targetHour <= 20
          ? 1.28
          : targetHour >= 11 && targetHour <= 16
            ? 1.05
            : 0.85

      const zones = locations.map((loc) => {
        const currentPct =
          loc.totalSlots > 0
            ? Math.round((loc.occupiedSlots / loc.totalSlots) * 100)
            : 0
        const predictedPct = Math.min(100, Math.round(currentPct * factor))
        return {
          locationId: loc.locationId,
          locationName: loc.name,
          currentOccupancyPct: currentPct,
          predictedOccupancyPct: predictedPct,
          riskLevel:
            predictedPct >= 85
              ? 'High'
              : predictedPct >= 60
                ? 'Moderate'
                : 'Low'
        }
      })

      return {
        modelType: 'Baseline Heuristic (Non-ML)',
        isHeuristic: true,
        confidence: 'Low — illustrative estimate without historical dataset',
        targetHour,
        zones
      }
    }
  }
}
