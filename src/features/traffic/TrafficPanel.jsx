import { useCallback, useEffect, useMemo, useState } from 'react'
import { appConfig } from '../../config/appConfig'
import { TRAFFIC_SCENARIOS } from '../../data/demoTrafficData'
import {
  getTrafficSnapshot,
  getTrafficSummary,
  TRAFFIC_LEVEL_META
} from '../../services/trafficService'
import {
  compareRoutesForZone,
  computeSmartDistributionPlan
} from '../../services/routingService'
import ParkingMap from '../../components/map/ParkingMap'
import DataModeBadge from '../../components/common/DataModeBadge'
import './TrafficPanel.css'

function TrafficPanel({
  locations = [],
  onBack,
  onReserve,
  onOpenSmartParking,
  onTriggerAlert
}) {
  const [scenarioId, setScenarioId] = useState('festival-evening')
  const [selectedZoneId, setSelectedZoneId] = useState(
    locations[0]?.id ?? null
  )
  const [snapshot, setSnapshot] = useState(null)
  const [loading, setLoading] = useState(true)

  const loadTraffic = useCallback(
    async (targetScenario) => {
      setLoading(true)
      const snap = await getTrafficSnapshot({
        scenarioId: targetScenario,
        trafficApiUrl: appConfig.trafficApiUrl
      })
      setSnapshot(snap)
      setLoading(false)

      const summary = getTrafficSummary(snap)
      if (snap.available && summary.hasSevereOrHeavy && onTriggerAlert) {
        const hasSevere = summary.counts.severe > 0
        onTriggerAlert({
          type: hasSevere ? 'SEVERE_CONGESTION' : 'HEAVY_TRAFFIC_AHEAD',
          title: hasSevere
            ? 'Severe Corridor Congestion Detected'
            : 'Heavy Approach Traffic Ahead',
          message: `${summary.counts.severe} severe and ${summary.counts.heavy} heavy corridor(s) active in ${snap.sourceLabel}. Consider CrowdFlow bypass routes.`,
          category: 'Traffic & Queue',
          priority: hasSevere ? 'high' : 'medium',
          source: snap.isSimulated ? 'Simulated' : 'Provider-reported',
          dedupeKey: `TRAFFIC-${targetScenario}-${hasSevere ? 'SEV' : 'HVY'}`
        })
      }
    },
    [onTriggerAlert]
  )

  useEffect(() => {
    loadTraffic(scenarioId)
  }, [scenarioId, loadTraffic])

  const selectedZone = useMemo(() => {
    if (!locations.length) return null
    return (
      locations.find((loc) => String(loc.id) === String(selectedZoneId)) ||
      locations[0]
    )
  }, [locations, selectedZoneId])

  const segments = useMemo(() => snapshot?.segments || [], [snapshot])
  const trafficSummary = useMemo(() => getTrafficSummary(snapshot), [snapshot])

  const routeComparison = useMemo(
    () =>
      compareRoutesForZone({
        zone: selectedZone,
        trafficSegments: segments
      }),
    [selectedZone, segments]
  )

  const distributionPlan = useMemo(
    () =>
      computeSmartDistributionPlan({
        locations,
        trafficSegments: segments
      }),
    [locations, segments]
  )

  const verifiedIncidents = snapshot?.verifiedIncidents || []

  return (
    <div className="traffic-page">
      {onBack && (
        <button type="button" className="traffic-back-btn" onClick={onBack}>
          ← Back
        </button>
      )}

      <header className="traffic-header">
        <div>
          <span className="traffic-eyebrow">
            PARTS 4, 5 &amp; 6 · TRAFFIC, ROUTING &amp; CONGESTION REDUCTION
          </span>
          <h1>Corridor Traffic &amp; Intelligent Route Advisor</h1>
          <p>
            Compare flowing vs congested approach roads, inspect travel delays,
            balance facility arrivals, and switch corridors before circulating
            near full zones.
          </p>
        </div>
        <DataModeBadge />
      </header>

      <div className="traffic-source-bar" role="status">
        <div>
          <strong>Source:</strong>{' '}
          {snapshot?.sourceLabel || 'Loading traffic source...'} ·{' '}
          <span>
            Last updated:{' '}
            {snapshot?.lastUpdated
              ? new Date(snapshot.lastUpdated).toLocaleTimeString()
              : '—'}
          </span>
        </div>

        <div className="traffic-controls">
          {!appConfig.trafficApiUrl && (
            <select
              aria-label="Select simulated traffic scenario"
              value={scenarioId}
              onChange={(e) => setScenarioId(e.target.value)}
            >
              {TRAFFIC_SCENARIOS.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  {sc.label}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="traffic-refresh-btn"
            disabled={loading}
            onClick={() => loadTraffic(scenarioId)}
          >
            {loading ? 'Refreshing...' : '↻ Refresh Traffic'}
          </button>
        </div>
      </div>

      {snapshot && !snapshot.available && (
        <div className="traffic-error-box" role="alert">
          <strong>Traffic Service Unavailable:</strong> {snapshot.error}
        </div>
      )}

      {/* Traffic Legend & KPI Summary */}
      <section className="traffic-kpis">
        <div>
          <span>Flowing (Green)</span>
          <strong style={{ color: TRAFFIC_LEVEL_META.flowing.color }}>
            {trafficSummary.counts.flowing}
          </strong>
        </div>
        <div>
          <span>Moderate (Orange)</span>
          <strong style={{ color: TRAFFIC_LEVEL_META.moderate.color }}>
            {trafficSummary.counts.moderate}
          </strong>
        </div>
        <div>
          <span>Heavy (Red)</span>
          <strong style={{ color: TRAFFIC_LEVEL_META.heavy.color }}>
            {trafficSummary.counts.heavy}
          </strong>
        </div>
        <div>
          <span>Severe (Dark Red)</span>
          <strong style={{ color: TRAFFIC_LEVEL_META.severe.color }}>
            {trafficSummary.counts.severe}
          </strong>
        </div>
      </section>

      <div className="traffic-workspace">
        <div className="traffic-card">
          <div className="traffic-map-head">
            <div>
              <h2>Live-Ready Corridor Congestion Map</h2>
              <small>
                Green flowing · Orange moderate · Red heavy · Dark red severe
              </small>
            </div>
          </div>

          <ParkingMap
            locations={locations}
            selectedLocationId={selectedZone?.id}
            trafficSegments={segments}
            showTrafficOverlay={true}
            showFacilityOverlays={true}
            height="420px"
            onSelectLocation={(loc) => setSelectedZoneId(loc.id)}
            onOpenSmartParking={(loc) => onOpenSmartParking?.(loc.id)}
            onReserve={(loc) => onReserve?.(loc.id)}
          />
        </div>

        <aside className="traffic-sidebar">
          <div className="traffic-card">
            <div className="traffic-zone-select-row">
              <h2>Route Comparison</h2>
              <select
                aria-label="Target parking zone"
                value={selectedZone?.id ?? ''}
                onChange={(e) => setSelectedZoneId(e.target.value)}
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            {routeComparison?.hasRouteComparison ? (
              <div className="route-compare-cards">
                <div className="route-box fastest">
                  <span className="route-tag">FASTEST APPROACH (SIM)</span>
                  <strong>{routeComparison.fastestRoute.corridorName}</strong>
                  <p>
                    {routeComparison.fastestRoute.direction} ·{' '}
                    <strong>
                      ~{routeComparison.fastestRoute.totalApproachMinutes} min
                    </strong>{' '}
                    ({routeComparison.fastestRoute.baseTravelMinutes}m drive +{' '}
                    {routeComparison.fastestRoute.delayMinutes}m delay +{' '}
                    {routeComparison.fastestRoute.queueWaitMinutes}m gate queue)
                  </p>
                </div>

                <div className="route-box calmest">
                  <span className="route-tag">LEAST-CONGESTED ROUTE (SIM)</span>
                  <strong>
                    {routeComparison.leastCongestedRoute.corridorName}
                  </strong>
                  <p>
                    Status:{' '}
                    <span
                      style={{
                        color: routeComparison.leastCongestedRoute.color,
                        fontWeight: 700
                      }}
                    >
                      {routeComparison.leastCongestedRoute.congestionLabel}
                    </span>{' '}
                    (~+{routeComparison.leastCongestedRoute.delayMinutes} min
                    delay)
                  </p>
                </div>

                {selectedZone?.alternativeEntrances?.length > 0 && (
                  <div className="alt-entrance-note">
                    <strong>Verified Alternative Entrance (Demo):</strong>{' '}
                    {selectedZone.alternativeEntrances[0].name} —{' '}
                    {selectedZone.alternativeEntrances[0].note}
                  </div>
                )}
              </div>
            ) : (
              <p className="traffic-muted">
                No corridor segments available for this zone.
              </p>
            )}
          </div>

          <div className="traffic-card">
            <h2>Verified Road Incidents</h2>
            {verifiedIncidents.length === 0 ? (
              <p className="traffic-muted">
                No accidents, road closures, or roadwork warnings have been
                reported by a verified traffic feed.
              </p>
            ) : (
              <ul className="incident-list">
                {verifiedIncidents.map((inc, idx) => (
                  <li key={`${inc.id || idx}`}>
                    <strong>{inc.type}</strong>: {inc.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {/* Road Segment Details Table */}
      <section className="traffic-card">
        <h2>Road Segment Conditions</h2>
        <div className="traffic-segments-grid">
          {segments.map((seg) => (
            <article key={seg.id} className="traffic-segment-card">
              <div className="seg-top">
                <strong>{seg.roadName}</strong>
                <span
                  className="seg-badge"
                  style={{
                    backgroundColor: `${seg.color}18`,
                    color: seg.color,
                    borderColor: `${seg.color}55`
                  }}
                >
                  ● {seg.congestionLabel}
                </span>
              </div>
              <small>{seg.direction}</small>
              <div className="seg-stats">
                <span>Distance: {seg.distanceKm} km</span>
                <span>Base: {seg.baseTravelMinutes} min</span>
                <span>Delay: +{seg.delayMinutes} min</span>
                <strong>Total: {seg.totalMinutes} min</strong>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Part 6 Smart Congestion Distribution */}
      <section className="traffic-card">
        <h2>Smart Congestion Reduction &amp; Facility Distribution</h2>
        <p className="traffic-sub">
          Prevents unnecessary vehicle circulation by pairing road delay, open
          bay count, and gate queue wait time.
        </p>

        {distributionPlan.primaryRecommendation && (
          <div className="dist-primary-banner">
            <div>
              <span className="route-tag">TOP BALANCED FACILITY (DEMO)</span>
              <h3>{distributionPlan.primaryRecommendation.name}</h3>
              <p>
                {distributionPlan.primaryRecommendation.distributionReasons.join(
                  ' · '
                )}
              </p>
            </div>
            <div className="dist-actions">
              {onOpenSmartParking && (
                <button
                  type="button"
                  className="traffic-btn-secondary"
                  onClick={() =>
                    onOpenSmartParking(distributionPlan.primaryRecommendation.id)
                  }
                >
                  Smart View
                </button>
              )}
              {onReserve && (
                <button
                  type="button"
                  className="traffic-btn-primary"
                  onClick={() =>
                    onReserve(distributionPlan.primaryRecommendation.id)
                  }
                >
                  Reserve Slot →
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

export default TrafficPanel
