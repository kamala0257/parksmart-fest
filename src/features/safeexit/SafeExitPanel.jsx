import { useEffect, useMemo, useState } from 'react'
import { appConfig, isApiMode } from '../../config/appConfig'
import {
  getCurrentAuthUser,
  isAdminUser,
  subscribeAuthState
} from '../../services/authService'
import { getBestAlternativeExit } from '../../utils/parkingMetrics'
import DataModeBadge from '../../components/common/DataModeBadge'
import StatusBanner from '../../components/common/StatusBanner'
import './SafeExitPanel.css'

function getExitColor(exit) {
  if (exit.status === 'blocked') return '#b91c1c'
  if (exit.congestionLevel === 'Heavy') return '#dc2626'
  if (exit.congestionLevel === 'Moderate') return '#d97706'
  return '#15803d'
}

function SafeExitPanel({
  locations = [],
  initialZoneId = null,
  initialSlotId = null,
  onBack,
  onReportExitStatus,
  onOpenEmergency
}) {
  const apiMode = isApiMode()
  const [canManageExits, setCanManageExits] = useState(!apiMode)
  const [selectedZoneId, setSelectedZoneId] = useState(
    initialZoneId ?? locations[0]?.id ?? null
  )
  const [reportNote, setReportNote] = useState('')
  const [feedback, setFeedback] = useState(null)
  const [busyExitId, setBusyExitId] = useState(null)

  useEffect(() => {
    if (!apiMode) return undefined
    let active = true
    getCurrentAuthUser()
      .then((user) => {
        if (active) setCanManageExits(isAdminUser(user))
      })
      .catch(() => {
        if (active) setCanManageExits(false)
      })
    const unsubscribe = subscribeAuthState((event) => {
      if (!active) return
      if (event.reason === 'signed_in' && event.user) {
        setCanManageExits(isAdminUser(event.user))
      } else if (event.reason === 'signed_out' || event.reason === 'expired') {
        setCanManageExits(false)
      }
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [apiMode])

  useEffect(() => {
    if (initialZoneId !== null && initialZoneId !== undefined) {
      setSelectedZoneId(initialZoneId)
    } else if (!selectedZoneId && locations[0]?.id) {
      setSelectedZoneId(locations[0].id)
    }
  }, [initialZoneId, locations, selectedZoneId])

  const activeZone = useMemo(() => {
    if (!locations.length) return null
    return (
      locations.find((loc) => String(loc.id) === String(selectedZoneId)) ||
      locations[0]
    )
  }, [locations, selectedZoneId])

  const exits = useMemo(() => activeZone?.exits || [], [activeZone])
  const recommendedExit = useMemo(
    () => getBestAlternativeExit(exits),
    [exits]
  )

  const pedestrianSteps = useMemo(() => {
    if (!activeZone) return []
    const landmarks = activeZone.nearbyLandmarks || []
    return [
      `${initialSlotId ? `Leave your parked vehicle at Bay ${initialSlotId} and exit` : 'Park your vehicle and exit'} via the separated Pedestrian Walkway along the North-West perimeter of ${activeZone.name}.`,
      `Avoid the vehicle exit lanes (${exits.map((e) => e.name).join(' / ') || 'main vehicle gate'}) using the marked pedestrian crossing.`,
      `Walk ${activeZone.distance} toward ${activeZone.nearestEntrance || 'Main Festival Entrance'}.`,
      landmarks.length > 0
        ? `Key landmarks along the corridor (demo): ${landmarks.join(' → ')}.`
        : 'Follow festival directional signage to the main grounds.'
    ]
  }, [activeZone, exits])

  const handleToggleExit = async (exit) => {
    if (!activeZone || !onReportExitStatus) return
    const nextStatus = exit.status === 'blocked' ? 'open' : 'blocked'
    setBusyExitId(exit.id)
    setFeedback(null)

    try {
      const note =
        reportNote.trim() ||
        (nextStatus === 'blocked'
          ? 'Reported blocked via SafeExit (simulated demo report).'
          : 'Reported reopened via SafeExit.')
      const result = await onReportExitStatus(
        activeZone.id,
        exit.id,
        nextStatus,
        note
      )
      if (result?.ok) {
        setFeedback({
          variant: nextStatus === 'blocked' ? 'warning' : 'success',
          message:
            nextStatus === 'blocked'
              ? `${exit.name} marked blocked. Alternative exit routing updated below.`
              : `${exit.name} marked open again.`
        })
        setReportNote('')
      } else {
        setFeedback({
          variant: 'error',
          message: result?.error?.message || 'Unable to update exit status.'
        })
      }
    } catch (err) {
      setFeedback({
        variant: 'error',
        message: err?.message || 'Unexpected error while reporting exit.'
      })
    } finally {
      setBusyExitId(null)
    }
  }

  return (
    <div className="safeexit-page">
      {onBack && (
        <button
          type="button"
          className="safeexit-back-button"
          onClick={onBack}
        >
          ← Back
        </button>
      )}

      <header className="safeexit-header">
        <div>
          <span className="safeexit-eyebrow">
            PARKSMART FEST / SAFEWALK &amp; SAFEEXIT
          </span>
          <h1>SafeWalk Pedestrian Path &amp; SafeExit Routing</h1>
          <p>
            View separated pedestrian walking paths to the festival venue,
            compare simulated vehicle exit congestion, and report blocked exits.
          </p>
        </div>
        <DataModeBadge />
      </header>

      <div className="safeexit-disclaimer" role="note">
        <strong>Simulated Traffic &amp; Corridor Notice:</strong> Exit congestion
        indicators and pedestrian path diagrams are illustrative local data
        until connected to live traffic/operations feeds.
      </div>

      {feedback && (
        <StatusBanner
          variant={feedback.variant}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {locations.length === 0 ? (
        <div className="safeexit-card">
          <p>No parking zones available.</p>
        </div>
      ) : (
        <>
          <section className="safeexit-controls">
            <label>
              Select parking zone
              <select
                value={activeZone?.id ?? ''}
                onChange={(event) => setSelectedZoneId(event.target.value)}
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Optional incident note (for blocked exit report)
              <input
                type="text"
                placeholder="Example: Temporary barricade or waterlogging..."
                value={reportNote}
                onChange={(event) => setReportNote(event.target.value)}
              />
            </label>
          </section>

          <section className="safeexit-layout">
            <div className="safeexit-card">
              <h2>Vehicle Exit &amp; Pedestrian Separation Schematic</h2>
              <p className="safeexit-sub">
                Recommended vehicle exit:{' '}
                <strong>
                  {recommendedExit
                    ? `${recommendedExit.name} (${recommendedExit.congestionLevel} traffic)`
                    : 'All vehicle exits currently blocked — alert on-site staff'}
                </strong>
              </p>

              <svg
                className="safeexit-svg"
                viewBox="0 0 480 250"
                role="img"
                aria-label="Schematic showing separated pedestrian walkway and vehicle exits"
              >
                {/* Separated SafeWalk Pedestrian Corridor on Left */}
                <path
                  d="M 150 185 L 48 185 L 48 48"
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="4"
                  strokeDasharray="5 4"
                />
                <rect
                  x="10"
                  y="14"
                  width="134"
                  height="38"
                  rx="8"
                  fill="#e0f2fe"
                  stroke="#0284c7"
                  strokeWidth="2"
                />
                <text
                  x="77"
                  y="31"
                  textAnchor="middle"
                  fill="#075985"
                  fontSize="10"
                  fontWeight="700"
                >
                  🚶 SAFEWALK PATH
                </text>
                <text
                  x="77"
                  y="44"
                  textAnchor="middle"
                  fill="#0369a1"
                  fontSize="9"
                >
                  To {activeZone?.nearestEntrance || 'Venue'}
                </text>

                {/* Emergency Assembly Point */}
                <path
                  d="M 155 212 L 56 212 L 56 125"
                  fill="none"
                  stroke="#d97706"
                  strokeWidth="2.5"
                  strokeDasharray="4 3"
                />
                <rect
                  x="10"
                  y="92"
                  width="130"
                  height="34"
                  rx="7"
                  fill="#fef3c7"
                  stroke="#d97706"
                  strokeWidth="1.5"
                />
                <text
                  x="75"
                  y="107"
                  textAnchor="middle"
                  fill="#92400e"
                  fontSize="9"
                  fontWeight="700"
                >
                  🛡️ ASSEMBLY POINT
                </text>
                <text
                  x="75"
                  y="119"
                  textAnchor="middle"
                  fill="#b45309"
                  fontSize="8"
                >
                  {activeZone?.emergencyAssemblyPoint
                    ? `~${activeZone.emergencyAssemblyPoint.distanceMeters}m safe zone`
                    : 'Open grounds (demo)'}
                </text>

                {/* Parking Zone Box */}
                <rect
                  x="155"
                  y="165"
                  width="180"
                  height="58"
                  rx="10"
                  fill="#e4f6e9"
                  stroke="#168653"
                  strokeWidth="2"
                />
                <text
                  x="245"
                  y="190"
                  textAnchor="middle"
                  fill="#183328"
                  fontSize="12"
                  fontWeight="700"
                >
                  {activeZone?.name}
                </text>
                <text
                  x="245"
                  y="208"
                  textAnchor="middle"
                  fill="#52675b"
                  fontSize="10"
                >
                  Parking Facility
                </text>

                {/* Vehicle Exit Lanes on Right / Top-Right */}
                {exits.slice(0, 2).map((exit, idx) => {
                  const targetX = idx === 0 ? 225 : 395
                  const targetY = 58
                  const isRecommended = recommendedExit?.id === exit.id
                  const strokeColor = getExitColor(exit)

                  return (
                    <g key={exit.id}>
                      <path
                        d={`M 260 165 L 260 112 L ${targetX} 112 L ${targetX} ${targetY + 26}`}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isRecommended ? 4 : 2.5}
                        strokeDasharray={exit.status === 'blocked' ? '6 5' : undefined}
                      />
                      <rect
                        x={targetX - 76}
                        y={targetY - 26}
                        width="152"
                        height="52"
                        rx="9"
                        fill={exit.status === 'blocked' ? '#ffe2e2' : '#ffffff'}
                        stroke={strokeColor}
                        strokeWidth={isRecommended ? 3 : 2}
                      />
                      <text
                        x={targetX}
                        y={targetY - 4}
                        textAnchor="middle"
                        fill="#183328"
                        fontSize="10"
                        fontWeight="700"
                      >
                        {exit.name}
                      </text>
                      <text
                        x={targetX}
                        y={targetY + 14}
                        textAnchor="middle"
                        fill={strokeColor}
                        fontSize="9"
                        fontWeight="700"
                      >
                        {exit.status === 'blocked'
                          ? '⛔ BLOCKED'
                          : isRecommended
                            ? `✓ RECOMMENDED (${exit.congestionLevel})`
                            : `${exit.congestionLevel} traffic`}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </div>

            <div className="safeexit-exits-list">
              {exits.map((exit) => {
                const isRecommended = recommendedExit?.id === exit.id
                const isBlocked = exit.status === 'blocked'
                return (
                  <article
                    key={exit.id}
                    className={`exit-card ${isBlocked ? 'exit-blocked' : ''} ${
                      isRecommended ? 'exit-recommended' : ''
                    }`}
                  >
                    <div className="exit-card-top">
                      <div>
                        <h3>{exit.name}</h3>
                        <span className="exit-direction">
                          {exit.direction}
                        </span>
                      </div>
                      <div className="exit-badges">
                        {isRecommended && (
                          <span className="exit-badge recommended">
                            Recommended
                          </span>
                        )}
                        <span
                          className={`exit-badge ${
                            isBlocked
                              ? 'blocked'
                              : exit.congestionLevel.toLowerCase()
                          }`}
                        >
                          {isBlocked
                            ? 'Blocked'
                            : `${exit.congestionLevel} traffic`}
                        </span>
                      </div>
                    </div>

                    {exit.note && <p className="exit-note">{exit.note}</p>}

                    {canManageExits ? (
                      <button
                        type="button"
                        className={isBlocked ? 'exit-reopen-btn' : 'exit-report-btn'}
                        disabled={busyExitId === exit.id}
                        onClick={() => handleToggleExit(exit)}
                      >
                        {busyExitId === exit.id
                          ? 'Updating...'
                          : isBlocked
                            ? 'Mark Exit Reopened'
                            : 'Report Blocked Exit'}
                      </button>
                    ) : (
                      <p className="exit-note" style={{ marginTop: 8 }}>
                        Admin sign-in (Cognito <code>Admins</code> group) is required to update exit status in API mode.
                      </p>
                    )}
                  </article>
                )
              })}
            </div>
          </section>

          {/* SafeWalk Pedestrian Guide & Configurable Emergency Contact Box */}
          <section className="safewalk-grid">
            <div className="safeexit-card">
              <span className="safeexit-eyebrow">SAFEWALK PEDESTRIAN GUIDE</span>
              <h2>Walking Directions to Festival Venue</h2>
              <ol className="safewalk-steps">
                {pedestrianSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              {activeZone?.emergencyAssemblyPoint && (
                <p className="exit-note" style={{ marginTop: 10 }}>
                  <strong>Emergency Assembly Point (Demo):</strong>{' '}
                  {activeZone.emergencyAssemblyPoint.name} (~
                  {activeZone.emergencyAssemblyPoint.distanceMeters}m from lot).
                </p>
              )}
            </div>

            <div className="safeexit-card">
              <span className="safeexit-eyebrow">EMERGENCY CONTACTS (CONFIGURABLE)</span>
              <h2>On-Site Assistance Desk</h2>
              <p className="safeexit-sub">
                Configured via public <code>VITE_EMERGENCY_*</code> environment
                variables (not verified official dispatch numbers).
              </p>
              <div className="safewalk-contacts">
                <p>
                  <strong>{appConfig.emergencyContacts.controlRoomName}:</strong>{' '}
                  {appConfig.emergencyContacts.controlRoomPhone}
                </p>
                <p>
                  <strong>Security Desk:</strong>{' '}
                  {appConfig.emergencyContacts.securityContact}
                </p>
              </div>
              {onOpenEmergency && (
                <button
                  type="button"
                  className="safewalk-emergency-btn"
                  onClick={onOpenEmergency}
                >
                  Open Emergency &amp; Incident Reporting →
                </button>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

export default SafeExitPanel
