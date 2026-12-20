import { useMemo } from 'react'
import { getZoneMetrics, getZoneStatus } from '../../utils/parkingMetrics'
import DataModeBadge from '../../components/common/DataModeBadge'
import './QueueSensePanel.css'

function QueueSensePanel({
  locations = [],
  onBack,
  onReserve,
  onOpenSmartParking
}) {
  const queueList = useMemo(() => {
    return locations
      .map((loc) => {
        const metrics = getZoneMetrics(loc)
        const status = getZoneStatus(loc)
        const queueCount = Number(loc.queueLengthVehicles ?? 0)
        const waitMinutes = Number(loc.estimatedWaitMinutes ?? 0)
        const congestion = loc.congestionLevel || 'Moderate'
        return {
          ...loc,
          metrics,
          zoneStatus: status,
          queueCount,
          waitMinutes,
          congestion
        }
      })
      .sort((a, b) => a.waitMinutes - b.waitMinutes)
  }, [locations])

  const fastestOpenZone = useMemo(
    () =>
      queueList.find(
        (z) =>
          z.zoneStatus !== 'Blocked' &&
          z.zoneStatus !== 'Maintenance' &&
          z.metrics.availableSlots > 0
      ) || null,
    [queueList]
  )

  const avgWait = useMemo(() => {
    if (queueList.length === 0) return 0
    return Math.round(
      queueList.reduce((sum, z) => sum + z.waitMinutes, 0) / queueList.length
    )
  }, [queueList])

  return (
    <div className="queuesense-page">
      {onBack && (
        <button type="button" className="queuesense-back-btn" onClick={onBack}>
          ← Back
        </button>
      )}

      <header className="queuesense-header">
        <div>
          <span className="queuesense-eyebrow">
            PARKSMART FEST / QUEUESENSE — ENTRANCE QUEUE MANAGEMENT
          </span>
          <h1>Entrance Queue &amp; Wait-Time Monitor</h1>
          <p>
            Compare entrance queue lengths, estimated wait times, and choose
            less-congested arrival entrances or scheduled reservation slots.
          </p>
        </div>
        <DataModeBadge />
      </header>

      <div className="queuesense-disclaimer" role="note">
        <strong>Simulated Queue Estimates:</strong> Entry queue lengths and
        wait times reflect admin/demo settings until live gate ANPR cameras or
        loop sensors are connected.
      </div>

      <section className="queuesense-summary">
        <div>
          <span>Average Entry Wait (Demo)</span>
          <strong>~{avgWait} min</strong>
        </div>
        <div>
          <span>Fastest Open Entrance</span>
          <strong className="qs-green">
            {fastestOpenZone ? fastestOpenZone.name : 'None open'}
          </strong>
        </div>
        <div>
          <span>Lowest Wait Time</span>
          <strong>
            {fastestOpenZone ? `~${fastestOpenZone.waitMinutes} min` : '—'}
          </strong>
        </div>
      </section>

      <div className="queuesense-grid">
        {queueList.map((zone) => {
          const isFastest = fastestOpenZone?.id === zone.id
          const blocked =
            zone.zoneStatus === 'Blocked' || zone.zoneStatus === 'Maintenance'

          return (
            <article
              key={zone.id}
              className={`queuesense-card ${isFastest ? 'qs-best' : ''}`}
            >
              <div className="qs-top">
                <div>
                  <h3>{zone.name}</h3>
                  <small>
                    Entry: {zone.entrancePoint?.name || zone.nearestEntrance}
                  </small>
                </div>
                <div className="qs-badges">
                  {isFastest && (
                    <span className="qs-pill qs-pill-best">Lowest Queue</span>
                  )}
                  <span
                    className={`qs-pill qs-${zone.congestion.toLowerCase()}`}
                  >
                    {zone.congestion} congestion
                  </span>
                </div>
              </div>

              <div className="qs-metrics">
                <div>
                  <span>Queue Length (Sim)</span>
                  <strong>{zone.queueCount} vehicles</strong>
                </div>
                <div>
                  <span>Est. Wait Time (Sim)</span>
                  <strong>~{zone.waitMinutes} mins</strong>
                </div>
                <div>
                  <span>Open Capacity</span>
                  <strong>{zone.metrics.availableSlots} free</strong>
                </div>
              </div>

              {zone.congestion === 'Heavy' && fastestOpenZone && fastestOpenZone.id !== zone.id && (
                <p className="qs-alt-tip">
                  Alternative entrance suggestion: Try{' '}
                  <strong>{fastestOpenZone.name}</strong> (~
                  {fastestOpenZone.waitMinutes} min wait,{' '}
                  {fastestOpenZone.metrics.availableSlots} free).
                </p>
              )}

              <div className="qs-actions">
                {onOpenSmartParking && (
                  <button
                    type="button"
                    className="qs-btn-secondary"
                    onClick={() => onOpenSmartParking(zone.id)}
                  >
                    Facility View
                  </button>
                )}
                {onReserve && (
                  <button
                    type="button"
                    className="qs-btn-primary"
                    disabled={blocked}
                    onClick={() => onReserve(zone.id)}
                  >
                    {blocked
                      ? zone.zoneStatus
                      : zone.metrics.availableSlots > 0
                        ? 'Schedule Arrival →'
                        : 'Join Waitlist →'}
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </div>
  )
}

export default QueueSensePanel
