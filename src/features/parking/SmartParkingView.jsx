import { useEffect, useMemo, useRef, useState } from 'react'
import { appConfig } from '../../config/appConfig'
import { VEHICLE_CATEGORIES } from '../../data/parkingData'
import {
  buildVisualSlots,
  calculateGeoDistanceMeters,
  formatGeoDistance,
  getZoneMetrics,
  getZoneStatus
} from '../../utils/parkingMetrics'
import { LOCATION_STATUS } from '../../services/locationService'
import { useLiveGps } from '../../hooks/useLiveGps'
import StatusBanner from '../../components/common/StatusBanner'
import ParkingLotCanvas, {
  buildLaneRoutePoints,
  buildTurnInstructions,
  computePolylineSegments
} from './ParkingLotCanvas'
import { normalizeSlotModel } from '../../services/occupancyService'
import ParkingCameraSection from './ParkingCameraSection'
import './SmartParkingView.css'

function SmartParkingView({
  location,
  locations = [],
  reservations = [],
  initialSlotId = null,
  liveGps = null,
  onSelectZone,
  onBack,
  onReserve,
  onViewBookings,
  onViewExploreMap,
  onSaveParkBack,
  onReportSlotIssue,
  onOpenSafeWalk
}) {
  const [selectedSlotId, setSelectedSlotId] = useState(initialSlotId || null)
  const [vehicleFilter, setVehicleFilter] = useState('All')
  const [accessibleOnly, setAccessibleOnly] = useState(false)
  const [evOnly, setEvOnly] = useState(false)
  const [navigating, setNavigating] = useState(false)
  const [progress, setProgress] = useState(0)
  const [arrived, setArrived] = useState(false)
  const [parkBackSaved, setParkBackSaved] = useState(false)
  const [actionBanner, setActionBanner] = useState(null)

  const localGps = useLiveGps()
  const gps = liveGps || localGps
  const gpsPosition = gps.position
  const gpsEnabled =
    gps.status === LOCATION_STATUS.ACTIVE ||
    gps.status === LOCATION_STATUS.REQUESTING
  const gpsError = gps.error
  const [outdoorRouteInfo, setOutdoorRouteInfo] = useState(null)

  const rafRef = useRef(null)
  const currentLocationIdRef = useRef(location?.id)

  const slots = useMemo(() => buildVisualSlots(location), [location])
  const metrics = useMemo(() => getZoneMetrics(location), [location])
  const zoneStatus = getZoneStatus(location)

  const userZoneReservations = useMemo(() => {
    if (!location) return []
    return reservations.filter(
      (booking) =>
        String(booking.locationId) === String(location.id) &&
        (booking.status === 'Confirmed' || booking.status === 'Checked In')
    )
  }, [reservations, location])

  const userReservedSlotIds = useMemo(
    () =>
      userZoneReservations
        .map((booking) => booking.slotId)
        .filter(Boolean),
    [userZoneReservations]
  )

  useEffect(() => {
    if (currentLocationIdRef.current !== location?.id) {
      currentLocationIdRef.current = location?.id
      setSelectedSlotId(initialSlotId || userReservedSlotIds[0] || null)
      setNavigating(false)
      setProgress(0)
      setArrived(false)
      setParkBackSaved(false)
      setActionBanner(null)
    } else if (!selectedSlotId && (initialSlotId || userReservedSlotIds[0])) {
      setSelectedSlotId(initialSlotId || userReservedSlotIds[0])
    }
  }, [location?.id, initialSlotId, userReservedSlotIds, selectedSlotId])

  const selectedSlot = useMemo(
    () => slots.find((slot) => slot.id === selectedSlotId) || null,
    [slots, selectedSlotId]
  )

  const routePoints = useMemo(
    () => buildLaneRoutePoints(selectedSlot),
    [selectedSlot]
  )

  const estimatedDistance = useMemo(() => {
    if (!selectedSlot) return 0
    const { totalLength } = computePolylineSegments(routePoints)
    return Math.round(totalLength * 0.9)
  }, [selectedSlot, routePoints])

  const remainingDistance = Math.ceil(
    estimatedDistance * (1 - progress / 100)
  )

  const estimatedSeconds = useMemo(() => {
    if (!selectedSlot) return 0
    return Math.max(4, Math.round(estimatedDistance / 12))
  }, [selectedSlot, estimatedDistance])

  const remainingSeconds = Math.ceil(
    estimatedSeconds * (1 - progress / 100)
  )

  const turnDirection = useMemo(
    () =>
      buildTurnInstructions(
        selectedSlot,
        location?.entrancePoint?.name || 'Main Vehicle Gate'
      ),
    [selectedSlot, location?.entrancePoint?.name]
  )

  useEffect(() => {
    if (!gpsPosition || !location) {
      setOutdoorRouteInfo(null)
      return undefined
    }

    const entryLat = location.entrancePoint?.lat ?? location.lat
    const entryLng = location.entrancePoint?.lng ?? location.lng
    const straightMeters = calculateGeoDistanceMeters(
      gpsPosition.latitude,
      gpsPosition.longitude,
      entryLat,
      entryLng
    )

    if (!appConfig.routingApiUrl) {
      setOutdoorRouteInfo({
        isRealRouting: false,
        straightMeters,
        distanceText: formatGeoDistance(straightMeters),
        etaText:
          straightMeters !== null
            ? `~${Math.max(1, Math.round(straightMeters / 400))} min (straight-line estimate)`
            : 'N/A'
      })
      return undefined
    }

    const controller = new AbortController()
    const url = `${appConfig.routingApiUrl}/route/v1/driving/${gpsPosition.longitude},${gpsPosition.latitude};${entryLng},${entryLat}?overview=false`
    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Routing unavailable'))))
      .then((json) => {
        const route = json?.routes?.[0]
        if (route) {
          setOutdoorRouteInfo({
            isRealRouting: true,
            distanceText: formatGeoDistance(Math.round(route.distance)),
            etaText: `${Math.max(1, Math.round(route.duration / 60))} min drive`
          })
        }
      })
      .catch(() => {
        setOutdoorRouteInfo({
          isRealRouting: false,
          distanceText: formatGeoDistance(straightMeters),
          etaText:
            straightMeters !== null
              ? `~${Math.max(1, Math.round(straightMeters / 400))} min (straight-line fallback)`
              : 'N/A'
        })
      })

    return () => controller.abort()
  }, [gpsPosition, location])

  useEffect(() => {
    if (!navigating) return undefined

    const durationMs = 2800
    const startTime = performance.now()

    const tick = (now) => {
      const elapsed = now - startTime
      const pct = Math.min(100, (elapsed / durationMs) * 100)
      setProgress(pct)

      if (pct >= 100) {
        setNavigating(false)
        setArrived(true)
        rafRef.current = null
        return
      }
      rafRef.current = requestAnimationFrame(tick)
    }

    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
    }
  }, [navigating])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
      }
    }
  }, [])

  if (!location) {
    return (
      <div className="smart-parking-page">
        {onBack && (
          <button type="button" className="smart-back-button" onClick={onBack}>
            ← Back
          </button>
        )}
        <div className="parking-visual-card">
          <h2>Parking zone not found.</h2>
          <p>Select a valid parking zone from the dashboard.</p>
        </div>
      </div>
    )
  }

  const startGpsTracking = () => gps.startTracking()

  const stopGpsTracking = () => {
    gps.stopTracking()
    setOutdoorRouteInfo(null)
  }

  const handleNavigation = () => {
    if (!selectedSlot || navigating) return
    setProgress(0)
    setArrived(false)
    setNavigating(true)
  }

  const handleResetRoute = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
    setNavigating(false)
    setProgress(0)
    setArrived(false)
  }

  const handleSelectSlot = (slot) => {
    setSelectedSlotId(slot.id)
    setParkBackSaved(false)
    handleResetRoute()
  }

  const handleReserve = () => {
    if (selectedSlot?.status === 'available' && onReserve) {
      onReserve(selectedSlot)
    }
  }

  const handleSaveToParkBack = async () => {
    if (!onSaveParkBack || !selectedSlot) return
    const matchingBooking = userZoneReservations.find(
      (b) => b.slotId === selectedSlot.id
    ) || userZoneReservations[0]

    const res = await onSaveParkBack({
      locationId: location.id,
      slotId: selectedSlot.id,
      bookingId: matchingBooking?.bookingId || null,
      vehicleNumber: matchingBooking?.vehicleNumber || '',
      vehicleType: matchingBooking?.vehicleType || 'Car',
      note: `Saved after arrival at ${selectedSlot.id}`,
      gpsReference: gpsPosition || null
    })

    if (res?.ok) {
      setParkBackSaved(true)
      setActionBanner({
        variant: 'success',
        message: `Saved ${location.name} · Bay ${selectedSlot.id} to ParkBack so you can find your car later.`
      })
    } else {
      setActionBanner({
        variant: 'error',
        message: res?.error?.message || 'Unable to save location to ParkBack.'
      })
    }
  }

  const handleReportSlotGuard = async (category) => {
    if (!onReportSlotIssue) return
    const res = await onReportSlotIssue({
      category,
      locationId: location.id,
      description:
        category === 'unauthorized_occupation'
          ? `SlotGuard alert: Unauthorized vehicle occupying ${selectedSlot ? `bay ${selectedSlot.id}` : 'reserved bay'} in ${location.name}.`
          : `SlotGuard alert: Internal driving lane obstruction reported in ${location.name}${selectedSlot ? ` near bay ${selectedSlot.id}` : ''}.`
    })

    if (res?.ok) {
      setActionBanner({
        variant: 'warning',
        message:
          'SlotGuard report logged for parking security & admin review.'
      })
    } else {
      setActionBanner({
        variant: 'error',
        message: res?.error?.message || 'Unable to submit SlotGuard report.'
      })
    }
  }

  const visualCounts = slots.reduce(
    (acc, slot) => {
      acc[slot.status] = (acc[slot.status] || 0) + 1
      return acc
    },
    { available: 0, occupied: 0, reserved: 0, blocked: 0 }
  )

  const selectedSlotModel = useMemo(
    () => (selectedSlot ? normalizeSlotModel(selectedSlot, location) : null),
    [selectedSlot, location]
  )

  const selectedSlotBookedByUser =
    selectedSlot && userReservedSlotIds.includes(selectedSlot.id)

  const arrivalStatusText = !selectedSlot
    ? 'Select a bay'
    : arrived
      ? 'Arrived at Bay ✓'
      : navigating
        ? `Navigating (${Math.round(progress)}%)`
        : 'Ready to navigate'

  return (
    <div className="smart-parking-page">
      {onBack && (
        <button type="button" className="smart-back-button" onClick={onBack}>
          ← Back
        </button>
      )}

      <header className="smart-parking-header">
        <div className="smart-header-top">
          <div>
            <span>SMART NAVIGATION / LIVE VISUAL FACILITY</span>
            <h1>{location.name}</h1>
            <p>
              Explore the physical parking layout, filter EV or accessible bays,
              preview lane routing, and save your parked spot to ParkBack.
            </p>
          </div>

          {locations.length > 1 && onSelectZone && (
            <label className="zone-switcher">
              Switch parking zone
              <select
                value={location.id}
                onChange={(event) => onSelectZone(event.target.value)}
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name} ({getZoneMetrics(loc).availableSlots} free)
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </header>

      {actionBanner && (
        <StatusBanner
          variant={actionBanner.variant}
          message={actionBanner.message}
          onDismiss={() => setActionBanner(null)}
        />
      )}

      {(zoneStatus === 'Blocked' || zoneStatus === 'Maintenance') && (
        <div className="smart-zone-alert" role="alert">
          <strong>Zone {zoneStatus}:</strong>{' '}
          {location.blockedReason ||
            'Reservations are temporarily disabled for this parking zone.'}
        </div>
      )}

      {userZoneReservations.length > 0 && (
        <div className="smart-user-booking-banner" role="status">
          <div>
            <strong>Your Active Reservation Here:</strong>{' '}
            {userZoneReservations[0].bookingId} ·{' '}
            {userZoneReservations[0].slotId
              ? `Slot ${userZoneReservations[0].slotId} (highlighted in blue with YOURS badge)`
              : 'Zone auto-assigned slot'}{' '}
            · {userZoneReservations[0].arrivalDate}{' '}
            {userZoneReservations[0].arrivalTime}
          </div>
          <div className="smart-banner-btns">
            {userZoneReservations[0].slotId && (
              <button
                type="button"
                className="smart-banner-btn"
                onClick={() => {
                  setSelectedSlotId(userZoneReservations[0].slotId)
                  handleResetRoute()
                }}
              >
                Route to My Slot
              </button>
            )}
            {onViewBookings && (
              <button
                type="button"
                className="smart-banner-btn secondary"
                onClick={onViewBookings}
              >
                My Bookings
              </button>
            )}
          </div>
        </div>
      )}

      <div className="smart-parking-summary">
        <div>
          <span>Zone capacity</span>
          <strong>{metrics.totalSlots}</strong>
        </div>
        <div>
          <span>Available</span>
          <strong className="smart-green">{metrics.availableSlots}</strong>
        </div>
        <div>
          <span>Occupied</span>
          <strong className="smart-red">{metrics.occupiedSlots}</strong>
        </div>
        <div>
          <span>Reserved</span>
          <strong className="smart-blue">{metrics.reservedSlots}</strong>
        </div>
      </div>

      {/* Navigation Experience Summary Strip */}
      <section className="navigation-hud-card" aria-label="Parking navigation summary">
        <div className="navigation-hud-head">
          <h2>Parking Navigation Overview</h2>
          <span className="demo-label">ILLUSTRATIVE INDOOR ROUTING</span>
        </div>

        <div className="navigation-hud-grid">
          <div>
            <span>Current Location</span>
            <strong>
              {gpsPosition
                ? `${gpsPosition.latitude.toFixed(4)}, ${gpsPosition.longitude.toFixed(4)}`
                : 'Device GPS off'}
            </strong>
          </div>
          <div>
            <span>Parking Entrance</span>
            <strong>{location.entrancePoint?.name || 'Main Vehicle Gate'}</strong>
          </div>
          <div>
            <span>Selected Zone</span>
            <strong>{location.name}</strong>
          </div>
          <div>
            <span>Selected Slot</span>
            <strong>{selectedSlot ? selectedSlot.id : 'None selected'}</strong>
          </div>
          <div>
            <span>Distance</span>
            <strong>
              {selectedSlot ? `~${estimatedDistance}m indoor` : '—'}
              {outdoorRouteInfo ? ` · ${outdoorRouteInfo.distanceText} to gate` : ''}
            </strong>
          </div>
          <div>
            <span>Estimated Time</span>
            <strong>
              {selectedSlot
                ? `~${navigating ? remainingSeconds : estimatedSeconds}s bay (sim)`
                : '—'}
              {outdoorRouteInfo ? ` · ${outdoorRouteInfo.etaText}` : ''}
            </strong>
          </div>
          <div>
            <span>Arrival Status</span>
            <strong>{arrivalStatusText}</strong>
          </div>
          <div>
            <span>Entry Queue (Demo)</span>
            <strong>
              ~{location.estimatedWaitMinutes ?? 5} min ({location.queueLengthVehicles ?? 0} cars)
            </strong>
          </div>
        </div>

        <p className="navigation-direction-line">
          <strong>Route Direction:</strong> {turnDirection}
        </p>
      </section>

      <section className="parking-visual-card">
        <div className="parking-visual-heading">
          <div>
            <h2>Physical Parking Area View</h2>
            <p>
              24 illustrative bays · {visualCounts.available} free ·{' '}
              {visualCounts.occupied} occupied · {visualCounts.reserved} reserved
            </p>
          </div>
          <span className="demo-label">SIMULATED VEHICLE MOVEMENT</span>
        </div>

        <div className="smart-filters-bar">
          <label>
            Vehicle compatibility
            <select
              value={vehicleFilter}
              onChange={(event) => setVehicleFilter(event.target.value)}
            >
              <option value="All">All vehicles</option>
              <option value="Two-Wheeler">Two-Wheeler (Bike/Scooter)</option>
              <option value="Four-Wheeler">Four-Wheeler (Car/EV/Van)</option>
              {VEHICLE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>

          <label className="smart-checkbox">
            <input
              type="checkbox"
              checked={accessibleOnly}
              onChange={(event) => setAccessibleOnly(event.target.checked)}
            />
            ♿ Accessible &amp; drop-off bays
          </label>

          <label className="smart-checkbox">
            <input
              type="checkbox"
              checked={evOnly}
              onChange={(event) => setEvOnly(event.target.checked)}
            />
            ⚡ EV charging bays
          </label>
        </div>

        <ParkingLotCanvas
          location={location}
          slots={slots}
          selectedSlotId={selectedSlotId}
          userReservedSlotIds={userReservedSlotIds}
          navigating={navigating}
          progress={progress}
          vehicleFilter={vehicleFilter}
          accessibleOnly={accessibleOnly}
          evOnly={evOnly}
          onSelectSlot={handleSelectSlot}
        />

        <div className="parking-selection">
          <div>
            <span>Selected space</span>
            <strong>
              {selectedSlot
                ? `${selectedSlot.id} · ${selectedSlot.slotCategory}`
                : 'No space selected'}
            </strong>
            {selectedSlot && selectedSlotModel && (
              <small className="selected-meta">
                Status: <strong>{selectedSlotModel.occupancyStatus}</strong> ·
                Reservation: <strong>{selectedSlotModel.reservationStatus}</strong> ·
                Source: <strong>{selectedSlotModel.dataSource}</strong>
                {selectedSlotModel.isStale ? ' (Stale data >5m)' : ''} ·
                Compatible: {selectedSlot.compatibleVehicles.join(', ')}
              </small>
            )}
          </div>

          <div className="parking-actions">
            <button
              type="button"
              className="parking-navigation-button"
              disabled={!selectedSlot || navigating || arrived}
              onClick={handleNavigation}
            >
              {navigating
                ? 'Navigating Lanes...'
                : arrived
                  ? 'Arrived ✓'
                  : 'Start Lane Navigation'}
            </button>

            {(navigating || arrived || progress > 0) && (
              <button
                type="button"
                className="parking-reset-button"
                onClick={handleResetRoute}
              >
                Reset
              </button>
            )}

            {selectedSlot && onSaveParkBack && (
              <button
                type="button"
                className="parking-parkback-button"
                disabled={parkBackSaved}
                onClick={handleSaveToParkBack}
              >
                {parkBackSaved ? 'Saved to ParkBack ✓' : 'Save Spot (ParkBack)'}
              </button>
            )}

            <button
              type="button"
              className="parking-reserve-button"
              disabled={
                !selectedSlot ||
                (selectedSlot.status !== 'available' && !selectedSlotBookedByUser) ||
                navigating ||
                zoneStatus === 'Blocked' ||
                zoneStatus === 'Maintenance'
              }
              onClick={
                selectedSlotBookedByUser && onViewBookings
                  ? onViewBookings
                  : handleReserve
              }
            >
              {selectedSlotBookedByUser
                ? 'View My Booking Pass'
                : 'Reserve Selected Slot'}
            </button>
          </div>
        </div>

        {(navigating || arrived || progress > 0) && (
          <div className="journey-status" role="status">
            <div className="journey-distance">
              <span>
                {arrived
                  ? 'Simulated arrival confirmed'
                  : 'Simulated remaining lane distance'}
              </span>
              <strong>
                {arrived
                  ? `Arrived at ${selectedSlot?.id} ✓`
                  : `${remainingDistance} m · ~${remainingSeconds}s`}
              </strong>
            </div>

            <div className="journey-progress">
              <div style={{ width: `${Math.round(progress)}%` }} />
            </div>

            <p>
              {arrived
                ? `Simulated vehicle reached bay ${selectedSlot?.id}. Save your spot to ParkBack or open SafeWalk for pedestrian directions to the festival venue.`
                : `Following parking lanes to bay ${selectedSlot?.id}...`}
            </p>

            {arrived && onOpenSafeWalk && (
              <div className="arrived-next-actions">
                <button
                  type="button"
                  className="smart-banner-btn"
                  onClick={() => onOpenSafeWalk(location.id, selectedSlot?.id)}
                >
                  Open SafeWalk to Festival Venue →
                </button>
              </div>
            )}
          </div>
        )}

        {/* SlotGuard Security Actions */}
        {onReportSlotIssue && (
          <div className="slotguard-strip">
            <span>
              <strong>SlotGuard:</strong> Notice a blocked lane or unauthorized
              car in a reserved bay?
            </span>
            <div className="slotguard-strip-btns">
              <button
                type="button"
                className="slotguard-btn"
                onClick={() => handleReportSlotGuard('unauthorized_occupation')}
              >
                Report Unauthorized Occupation
              </button>
              <button
                type="button"
                className="slotguard-btn"
                onClick={() => handleReportSlotGuard('lane_blocked')}
              >
                Report Blocked Lane
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="gps-card">
        <div>
          <h2>Device GPS Location (Outdoor Reference Only)</h2>
          <p>
            Reads your browser&apos;s Geolocation API to measure distance to{' '}
            {location.entrancePoint?.name || location.name}.{' '}
            <strong>
              Browser GPS does not provide precise indoor parking slot tracking.
            </strong>
          </p>
        </div>

        {!gpsEnabled ? (
          <button type="button" onClick={startGpsTracking}>
            Enable Device GPS
          </button>
        ) : (
          <button type="button" onClick={stopGpsTracking}>
            Stop GPS
          </button>
        )}

        {gpsPosition && (
          <div className="gps-coordinates">
            {outdoorRouteInfo &&
              outdoorRouteInfo.straightMeters !== null &&
              outdoorRouteInfo.straightMeters > 500 && (
                <div className="smart-zone-alert" role="status" style={{ marginBottom: 10 }}>
                  <strong>Outside Simulated Facility ({outdoorRouteInfo.distanceText} away):</strong>{' '}
                  Your actual GPS is outside this simulated Anakapalle parking lot. You are{' '}
                  <strong>not</strong> placed inside a parking bay, and lane animation remains a manual simulation.
                  {onViewExploreMap && (
                    <button
                      type="button"
                      className="smart-banner-btn"
                      style={{ marginLeft: 10 }}
                      onClick={onViewExploreMap}
                    >
                      View My GPS on Explore Map →
                    </button>
                  )}
                </div>
              )}
            <p>
              Status: <strong>{gps.statusLabel}</strong> · Last update:{' '}
              <strong>
                {gpsPosition.timestamp
                  ? new Date(gpsPosition.timestamp).toLocaleTimeString()
                  : 'Just now'}
              </strong>
            </p>
            <p>
              Latitude: <strong>{gpsPosition.latitude.toFixed(6)}</strong> · Longitude:{' '}
              <strong>{gpsPosition.longitude.toFixed(6)}</strong>
            </p>
            <p>
              Reported accuracy:{' '}
              <strong>{gps.accuracyInfo.label}</strong>
            </p>
            {outdoorRouteInfo && (
              <p>
                Distance to simulated entrance:{' '}
                <strong>
                  {outdoorRouteInfo.distanceText} ({outdoorRouteInfo.etaText})
                </strong>
              </p>
            )}
            <span className="gps-live-label">● BROWSER GPS ACTIVE (APPROX. PHONE POSITION)</span>
            <p
              className={
                gpsPosition.accuracy <= 30
                  ? 'gps-quality-good'
                  : gpsPosition.accuracy <= 120
                    ? 'gps-quality-medium'
                    : 'gps-quality-poor'
              }
            >
              {gps.accuracyInfo.note}
            </p>
          </div>
        )}

        {gpsError && <p className="gps-error">{gpsError}</p>}

        <small>
          GPS coordinates are read locally in your browser and never identify
          exact indoor parking bays.
        </small>
      </section>

      <ParkingCameraSection location={location} />

      <p className="smart-parking-disclaimer">
        Device GPS is read directly from your browser when enabled. Indoor bay
        layout, lane distances, vehicle animation, and exit congestion are
        illustrative simulated data. Accessible bay tags do not certify legal
        accessibility compliance.
      </p>
    </div>
  )
}

export default SmartParkingView
