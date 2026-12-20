/**
 * Modular Traffic & Congestion Intelligence Service (Part 4).
 *
 * Supports:
 * - Future backend-proxied live traffic providers (keeping all API keys strictly
 *   on the backend / Lambda side, never in frontend source code).
 * - Configurable simulated demo traffic scenarios for local testing.
 * - Never generates random fake traffic and claims it is live telemetry.
 * - Verified-only accident / roadwork / road closure reporting.
 */
import {
  BASE_CORRIDOR_SEGMENTS,
  SCENARIO_CONDITIONS,
  TRAFFIC_SCENARIOS
} from '../data/demoTrafficData.js'

export const TRAFFIC_LEVEL_META = {
  flowing: {
    key: 'flowing',
    label: 'Flowing Traffic',
    shortLabel: 'Flowing',
    color: '#16a34a',
    rank: 0
  },
  moderate: {
    key: 'moderate',
    label: 'Moderate Traffic',
    shortLabel: 'Moderate',
    color: '#d97706',
    rank: 1
  },
  heavy: {
    key: 'heavy',
    label: 'Heavy Congestion',
    shortLabel: 'Heavy',
    color: '#dc2626',
    rank: 2
  },
  severe: {
    key: 'severe',
    label: 'Severe Congestion',
    shortLabel: 'Severe',
    color: '#7f1d1d',
    rank: 3
  },
  unknown: {
    key: 'unknown',
    label: 'Traffic Unavailable',
    shortLabel: 'Unavailable',
    color: '#64748b',
    rank: 4
  }
}

let externalTrafficProvider = null

export function registerTrafficProvider(provider) {
  externalTrafficProvider = provider || null
}

export async function getTrafficSnapshot({
  scenarioId = 'festival-evening',
  trafficApiUrl = '',
  customIncidents = []
} = {}) {
  const nowIso = new Date().toISOString()

  if (externalTrafficProvider && typeof externalTrafficProvider.fetchTraffic === 'function') {
    try {
      const live = await externalTrafficProvider.fetchTraffic()
      return {
        available: true,
        isSimulated: false,
        sourceLabel: live.sourceLabel || 'Configured Traffic Provider',
        lastUpdated: live.lastUpdated || nowIso,
        segments: Array.isArray(live.segments) ? live.segments : [],
        verifiedIncidents: Array.isArray(live.verifiedIncidents)
          ? live.verifiedIncidents
          : [],
        error: null
      }
    } catch (err) {
      return {
        available: false,
        isSimulated: false,
        sourceLabel: 'External Traffic Provider',
        lastUpdated: nowIso,
        segments: [],
        verifiedIncidents: [],
        error: err?.message || 'External traffic provider unavailable.'
      }
    }
  }

  if (trafficApiUrl) {
    try {
      const response = await fetch(trafficApiUrl)
      if (!response.ok) {
        throw new Error(`Traffic service returned HTTP ${response.status}`)
      }
      const json = await response.json()
      const payload = json?.data || json
      return {
        available: true,
        isSimulated: false,
        sourceLabel: payload.sourceLabel || 'Backend Traffic Proxy API',
        lastUpdated: payload.lastUpdated || nowIso,
        segments: Array.isArray(payload.segments) ? payload.segments : [],
        verifiedIncidents: Array.isArray(payload.verifiedIncidents)
          ? payload.verifiedIncidents
          : [],
        error: null
      }
    } catch (err) {
      return {
        available: false,
        isSimulated: false,
        sourceLabel: 'Backend Traffic Proxy API',
        lastUpdated: nowIso,
        segments: [],
        verifiedIncidents: [],
        error: err?.message || 'Configured traffic API is unreachable.'
      }
    }
  }

  // Truthful configurable simulated local dataset
  const scenarioKey = SCENARIO_CONDITIONS[scenarioId]
    ? scenarioId
    : 'festival-evening'
  const conditionMap = SCENARIO_CONDITIONS[scenarioKey]
  const scenarioMeta =
    TRAFFIC_SCENARIOS.find((s) => s.id === scenarioKey) || TRAFFIC_SCENARIOS[0]

  const segments = BASE_CORRIDOR_SEGMENTS.map((seg) => {
    const cond = conditionMap[seg.id] || {
      congestionLevel: 'moderate',
      delayMinutes: 3
    }
    const meta =
      TRAFFIC_LEVEL_META[cond.congestionLevel] || TRAFFIC_LEVEL_META.moderate
    const totalMinutes = seg.baseTravelMinutes + cond.delayMinutes
    const verifiedIncident =
      customIncidents.find((inc) => inc.segmentId === seg.id && inc.verified) ||
      null

    return {
      ...seg,
      congestionLevel: meta.key,
      congestionLabel: meta.label,
      color: meta.color,
      delayMinutes: cond.delayMinutes,
      totalMinutes,
      verifiedIncident
    }
  })

  return {
    available: true,
    isSimulated: true,
    scenarioId: scenarioKey,
    scenarioLabel: scenarioMeta.label,
    sourceLabel: `Simulated Traffic Dataset (${scenarioMeta.label})`,
    lastUpdated: nowIso,
    segments,
    verifiedIncidents: customIncidents.filter((inc) => inc?.verified === true),
    error: null
  }
}

export function getTrafficSummary(snapshot) {
  const segments = snapshot?.segments || []
  const counts = {
    flowing: 0,
    moderate: 0,
    heavy: 0,
    severe: 0
  }
  let maxRank = 0
  for (const seg of segments) {
    if (counts[seg.congestionLevel] !== undefined) {
      counts[seg.congestionLevel] += 1
    }
    const rank = TRAFFIC_LEVEL_META[seg.congestionLevel]?.rank ?? 1
    if (rank > maxRank) maxRank = rank
  }

  return {
    totalSegments: segments.length,
    counts,
    hasSevereOrHeavy: counts.heavy > 0 || counts.severe > 0,
    overallLevel:
      Object.values(TRAFFIC_LEVEL_META).find((m) => m.rank === maxRank)?.key ||
      'unknown'
  }
}
