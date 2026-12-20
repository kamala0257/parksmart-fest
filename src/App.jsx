import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  useNavigate,
  useLocation,
  useParams
} from 'react-router-dom'
import 'leaflet/dist/leaflet.css'
import './App.css'
import AppShell from './components/layout/AppShell'
import ParkingMap from './components/map/ParkingMap'
import StatusBanner from './components/common/StatusBanner'
import AdminPanel from './features/admin/AdminPanel'
import FindParking from './features/recommendations/FindParking'
import ReservationPanel from './features/reservations/ReservationPanel'
import ReservationHistory from './features/reservations/ReservationHistory'
import SmartParkingView from './features/parking/SmartParkingView'
import FestCastPanel from './features/festcast/FestCastPanel'
import SafeExitPanel from './features/safeexit/SafeExitPanel'
import QueueSensePanel from './features/queuesense/QueueSensePanel'
import ParkBackPanel from './features/parkback/ParkBackPanel'
import TrafficPanel from './features/traffic/TrafficPanel'
import NotificationCenter from './features/notifications/NotificationCenter'
import EmergencyPanel from './features/emergency/EmergencyPanel'
import VoiceParkWidget from './features/voicepark/VoiceParkWidget'
import {
  SIMULATED_FESTIVAL_LANDMARKS,
  VEHICLE_CATEGORIES
} from './data/parkingData'
import { isApiMode } from './config/appConfig'
import { useLiveGps } from './hooks/useLiveGps'
import { getCurrentAuthUser, subscribeAuthState } from './services/authService'
import { LOCATION_STATUS } from './services/locationService'
import { parkingApi } from './services/parkingApi'
import {
  evaluateZoneRecommendation,
  getFleetSummary,
  getZoneMetrics,
  getZoneStatus,
  parseDistanceKm
} from './utils/parkingMetrics'

function DashboardPage({
  locations,
  reservations,
  slotReadyWaitlist,
  liveGps,
  loading,
  error,
  onRetry,
  search,
  onSearchChange
}) {
  const navigate = useNavigate()
  const [vehicleFilter, setVehicleFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')
  const [accessibleOnly, setAccessibleOnly] = useState(false)
  const [familyOnly, setFamilyOnly] = useState(false)
  const [selectedLocationId, setSelectedLocationId] = useState(null)

  const summary = useMemo(() => getFleetSummary(locations), [locations])

  const currentReservation = useMemo(
    () =>
      reservations.find(
        (item) => item.status === 'Confirmed' || item.status === 'Checked In'
      ) || null,
    [reservations]
  )

  const topRecommendedZones = useMemo(
    () =>
      locations
        .map((loc) => evaluateZoneRecommendation(loc, { vehicle: 'Car', maxDistance: 5 }))
        .filter((loc) => loc.eligible)
        .sort((a, b) => b.recommendedScore - a.recommendedScore)
        .slice(0, 2),
    [locations]
  )

  const nearbyZones = useMemo(
    () =>
      [...locations]
        .sort((a, b) => {
          const distA = parseDistanceKm(a.distance) ?? 99
          const distB = parseDistanceKm(b.distance) ?? 99
          return distA - distB
        })
        .slice(0, 2),
    [locations]
  )

  const filteredLocations = useMemo(() => {
    const query = search.trim().toLowerCase()
    return locations.filter((location) => {
      if (
        query &&
        !`${location.name} ${location.address}`.toLowerCase().includes(query)
      ) {
        return false
      }

      if (vehicleFilter !== 'All') {
        const supported = Array.isArray(location.vehicleTypes)
          ? location.vehicleTypes
          : ['Car', 'Bike', 'Scooter', 'Other']
        if (!supported.includes(vehicleFilter)) return false
      }

      if (statusFilter !== 'All') {
        if (getZoneStatus(location) !== statusFilter) return false
      }

      if (accessibleOnly && !location.accessible) return false
      if (familyOnly && !location.familyDropOff) return false

      return true
    })
  }, [locations, search, vehicleFilter, statusFilter, accessibleOnly, familyOnly])

  const hasActiveFilters =
    search.trim() !== '' ||
    vehicleFilter !== 'All' ||
    statusFilter !== 'All' ||
    accessibleOnly ||
    familyOnly

  const resetFilters = () => {
    onSearchChange('')
    setVehicleFilter('All')
    setStatusFilter('All')
    setAccessibleOnly(false)
    setFamilyOnly(false)
    setSelectedLocationId(null)
  }

  return (
    <main className="dashboard-page">
      {/* Welcome & Quick Entry Section */}
      <section className="hero-section" id="dashboard">
        <div className="hero-content">
          <span className="eyebrow">SMART FESTIVAL MOBILITY COMMAND</span>

          <h1>Find Your Parking Spot. Navigate Right to Your Bay.</h1>

          <p>
            Explore zone boundaries and roads on the map, preview bird&apos;s-eye
            parking lanes, reserve slots with QR passes, or join waitlists when
            zones fill up.
          </p>

          <div className="hero-actions">
            <button
              type="button"
              className="hero-button"
              onClick={() => navigate('/explore')}
            >
              Explore Parking Areas →
            </button>
            <button
              type="button"
              className="hero-secondary-button"
              disabled={locations.length === 0}
              onClick={() => {
                if (locations[0]) {
                  navigate(`/smart-parking/${locations[0].id}`)
                }
              }}
            >
              Open Smart Navigation
            </button>
          </div>
        </div>

        <div className="hero-quick-panel">
          {currentReservation ? (
            <div className="current-booking-card">
              <div className="current-booking-top">
                <span className="eyebrow">CURRENT RESERVATION</span>
                <span className="status available">
                  {currentReservation.status}
                </span>
              </div>
              <h3>{currentReservation.locationName}</h3>
              <p>
                Booking <code>{currentReservation.bookingId}</code> ·{' '}
                {currentReservation.slotId
                  ? `Slot ${currentReservation.slotId}`
                  : 'Zone auto-assign'}{' '}
                · {currentReservation.arrivalDate}{' '}
                {currentReservation.arrivalTime}
              </p>
              <div className="current-booking-actions">
                <button
                  type="button"
                  className="card-action-primary"
                  onClick={() =>
                    navigate(`/smart-parking/${currentReservation.locationId}`, {
                      state: {
                        from: '/',
                        selectedSlot: currentReservation.slotId || null
                      }
                    })
                  }
                >
                  Navigate to Slot
                </button>
                <button
                  type="button"
                  className="card-action-secondary"
                  onClick={() => navigate('/reservations')}
                >
                  View QR Pass
                </button>
              </div>
            </div>
          ) : (
            <div className="current-booking-card empty">
              <span className="eyebrow">NO ACTIVE RESERVATION</span>
              <h3>Ready to park?</h3>
              <p>
                Choose a zone below or use Explore Parking to compare capacity,
                traffic, and walking distance before reserving.
              </p>
              <div className="current-booking-actions">
                <button
                  type="button"
                  className="card-action-primary"
                  onClick={() => navigate('/explore')}
                >
                  Find Recommended Zone
                </button>
                <button
                  type="button"
                  className="card-action-secondary"
                  onClick={() => navigate('/reservations')}
                >
                  My Bookings
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {slotReadyWaitlist.length > 0 && (
        <div className="dashboard-banner-wrap">
          <StatusBanner
            variant="success"
            title="Waitlist slot available!"
            message={`${slotReadyWaitlist[0].locationName} now has an opening for ${slotReadyWaitlist[0].vehicleNumber}. Open My Bookings to reserve your slot.`}
            retryLabel="Open Waitlist"
            onRetry={() => navigate('/reservations')}
          />
        </div>
      )}

      {error && (
        <div className="dashboard-banner-wrap">
          <StatusBanner
            variant="error"
            title="Unable to load parking data"
            message={error}
            onRetry={onRetry}
          />
        </div>
      )}

      {/* Fleet Summary KPIs */}
      <section
        className="stats-section stats-six"
        aria-label="Parking summary metrics"
      >
        <div className="stat-card">
          <span>Parking Zones</span>
          <h2>{summary.totalZones}</h2>
        </div>

        <div className="stat-card">
          <span>Total Slots</span>
          <h2>{summary.totalSlots}</h2>
        </div>

        <div className="stat-card">
          <span>Available Slots</span>
          <h2 className="green-text">{summary.availableSlots}</h2>
        </div>

        <div className="stat-card">
          <span>Occupied Slots</span>
          <h2 className="orange-text">{summary.occupiedSlots}</h2>
        </div>

        <div className="stat-card">
          <span>Reserved Slots</span>
          <h2 className="blue-text">{summary.reservedSlots}</h2>
        </div>

        <div className="stat-card">
          <span>Occupancy Rate</span>
          <h2>{summary.occupancyPercentage}%</h2>
        </div>
      </section>

      {/* Recommended & Nearby Highlights */}
      {locations.length > 0 && (
        <section className="highlights-section" aria-label="Recommended and nearby parking">
          <div className="highlight-column">
            <div className="highlight-head">
              <div>
                <span className="eyebrow">CROWDFLOW TOP PICKS</span>
                <h2>Recommended Parking Zones</h2>
              </div>
              <button
                type="button"
                className="highlight-link-btn"
                onClick={() => navigate('/explore')}
              >
                Compare all →
              </button>
            </div>
            <div className="highlight-cards">
              {topRecommendedZones.length === 0 ? (
                <p className="highlight-empty">
                  All zones are currently full or unavailable. Join a waitlist below.
                </p>
              ) : (
                topRecommendedZones.map((zone) => (
                  <div className="highlight-item" key={`rec-${zone.id}`}>
                    <div>
                      <strong>{zone.name}</strong>
                      <small>
                        {zone.available} free · {zone.distance} ·{' '}
                        {zone.traffic} traffic (demo)
                      </small>
                    </div>
                    <div className="highlight-btns">
                      <button
                        type="button"
                        className="card-action-secondary"
                        onClick={() => navigate(`/smart-parking/${zone.id}`)}
                      >
                        Bay View
                      </button>
                      <button
                        type="button"
                        className="card-action-primary"
                        onClick={() => navigate(`/reserve/${zone.id}`)}
                      >
                        Reserve
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="highlight-column">
            <div className="highlight-head">
              <div>
                <span className="eyebrow">CLOSEST TO VENUE</span>
                <h2>Nearby Parking Locations</h2>
              </div>
              <button
                type="button"
                className="highlight-link-btn"
                onClick={() => navigate('/explore')}
              >
                View on map →
              </button>
            </div>
            <div className="highlight-cards">
              {nearbyZones.map((zone) => {
                const metrics = getZoneMetrics(zone)
                const status = getZoneStatus(zone)
                return (
                  <div className="highlight-item" key={`near-${zone.id}`}>
                    <div>
                      <strong>{zone.name}</strong>
                      <small>
                        {zone.distance} · {metrics.availableSlots} available ·{' '}
                        {status}
                      </small>
                    </div>
                    <div className="highlight-btns">
                      <button
                        type="button"
                        className="card-action-secondary"
                        onClick={() => navigate(`/smart-parking/${zone.id}`)}
                      >
                        Smart View
                      </button>
                      <button
                        type="button"
                        className="card-action-secondary"
                        onClick={() => {
                          setSelectedLocationId(zone.id)
                          document
                            .getElementById('map')
                            ?.scrollIntoView({ behavior: 'smooth' })
                        }}
                      >
                        Map
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </section>
      )}

      {/* Searchable & Filterable Zones */}
      <section className="parking-section" id="parking">
        <div className="section-heading">
          <div>
            <span className="eyebrow">ALL PARKING ZONES</span>
            <h2>Live Zone Status &amp; Availability</h2>
            <p>
              Search or filter by vehicle category, status, and AccessPark
              options.
            </p>
          </div>

          <input
            type="text"
            aria-label="Search parking locations"
            placeholder="Search parking locations..."
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>

        <div className="dashboard-filters" aria-label="Parking filters">
          <label>
            Vehicle category
            <select
              value={vehicleFilter}
              onChange={(event) => setVehicleFilter(event.target.value)}
            >
              <option value="All">All vehicles</option>
              {VEHICLE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>

          <label>
            Zone status
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
            >
              <option value="All">All statuses</option>
              <option value="Available">Available</option>
              <option value="Limited">Limited</option>
              <option value="Full">Full</option>
              <option value="Blocked">Blocked</option>
              <option value="Maintenance">Maintenance</option>
            </select>
          </label>

          <label className="filter-check">
            <input
              type="checkbox"
              checked={accessibleOnly}
              onChange={(event) => setAccessibleOnly(event.target.checked)}
            />
            Accessible bays (demo)
          </label>

          <label className="filter-check">
            <input
              type="checkbox"
              checked={familyOnly}
              onChange={(event) => setFamilyOnly(event.target.checked)}
            />
            Family drop-off
          </label>

          {hasActiveFilters && (
            <button
              type="button"
              className="filter-reset-button"
              onClick={resetFilters}
            >
              Reset filters
            </button>
          )}
        </div>

        {loading ? (
          <div className="loading-state" role="status">
            Loading parking zones...
          </div>
        ) : (
          <div className="parking-grid">
            {filteredLocations.map((location) => {
              const metrics = getZoneMetrics(location)
              const status = getZoneStatus(location)
              const isSelected =
                selectedLocationId !== null &&
                String(selectedLocationId) === String(location.id)
              const zoneBlocked =
                status === 'Blocked' || status === 'Maintenance'
              const isFull = !zoneBlocked && metrics.availableSlots <= 0
              const canReserve = !zoneBlocked && metrics.availableSlots > 0

              return (
                <article
                  className={`parking-card ${isSelected ? 'selected-card' : ''}`}
                  key={location.id}
                  onClick={() => setSelectedLocationId(location.id)}
                >
                  <div className="card-top">
                    <span className="parking-icon" aria-hidden="true">
                      🅿️
                    </span>
                    <div className="card-badges">
                      <span
                        className={`congestion-pill ${(location.congestionLevel || 'Moderate').toLowerCase()}`}
                      >
                        {location.congestionLevel || 'Moderate'} traffic
                      </span>
                      <span className={`status ${status.toLowerCase()}`}>
                        {status}
                      </span>
                    </div>
                  </div>

                  <h3>{location.name}</h3>
                  <p className="address">📍 {location.address}</p>

                  <div className="zone-feature-chips">
                    {location.accessible && (
                      <span className="feature-chip">♿ Accessible</span>
                    )}
                    {location.familyDropOff && (
                      <span className="feature-chip">Family Drop-Off</span>
                    )}
                    {(location.vehicleTypes || []).map((v) => (
                      <span key={v} className="feature-chip subtle">
                        {v}
                      </span>
                    ))}
                  </div>

                  <div className="parking-details">
                    <div>
                      <span>Total</span>
                      <strong>{metrics.totalSlots}</strong>
                    </div>
                    <div>
                      <span>Available</span>
                      <strong className="green-text">
                        {metrics.availableSlots}
                      </strong>
                    </div>
                    <div>
                      <span>Reserved</span>
                      <strong className="blue-text">
                        {metrics.reservedSlots}
                      </strong>
                    </div>
                    <div>
                      <span>Distance</span>
                      <strong>{location.distance}</strong>
                    </div>
                  </div>

                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${metrics.occupancyPercentage}%` }}
                    />
                  </div>

                  <p className="occupancy">
                    {metrics.occupiedSlots} of {metrics.totalSlots} occupied (
                    {metrics.occupancyPercentage}%)
                  </p>

                  <div className="parking-card-actions">
                    <button
                      type="button"
                      className="card-action-secondary"
                      onClick={(event) => {
                        event.stopPropagation()
                        navigate(`/smart-parking/${location.id}`)
                      }}
                    >
                      Smart View
                    </button>
                    <button
                      type="button"
                      className="card-action-secondary"
                      onClick={(event) => {
                        event.stopPropagation()
                        navigate('/explore', {
                          state: { selectedZoneId: location.id }
                        })
                      }}
                    >
                      Explore Area
                    </button>
                    <button
                      type="button"
                      className={`card-action-primary ${isFull ? 'card-action-waitlist' : ''}`}
                      disabled={zoneBlocked}
                      onClick={(event) => {
                        event.stopPropagation()
                        navigate(`/reserve/${location.id}`, {
                          state: { from: '/' }
                        })
                      }}
                    >
                      {zoneBlocked
                        ? status
                        : canReserve
                          ? 'Reserve'
                          : 'Join Waitlist'}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {!loading && filteredLocations.length === 0 && (
          <div className="empty-message">
            <p>No parking locations match your current search or filters.</p>
            {hasActiveFilters && (
              <button
                type="button"
                className="filter-reset-button"
                onClick={resetFilters}
              >
                Clear filters
              </button>
            )}
          </div>
        )}
      </section>

      {/* Overview Map */}
      <section className="map-section" id="map">
        <div className="section-heading">
          <div>
            <span className="eyebrow">PARKING MAP OVERVIEW</span>
            <h2>Area Map &amp; Zone Boundaries</h2>
            <p>
              Click any zone marker to inspect details, or open Explore Parking
              for full entrance/exit routing and landmarks.
            </p>
          </div>
          <button
            type="button"
            className="hero-secondary-button"
            onClick={() => navigate('/explore')}
          >
            Open Full Explorer →
          </button>
        </div>

        <div className="map-legend">
          <span>🟢 Available</span>
          <span>🟡 Limited</span>
          <span>🔴 Full / Blocked</span>
          <span>⚪ Maintenance</span>
          <span>🟣 Landmark (Demo)</span>
        </div>

        <div className="dashboard-gps-bar" role="region" aria-label="Live browser GPS map control">
          <div className="dashboard-gps-meta">
            <strong>
              Live GPS Location: {liveGps.statusLabel}
            </strong>
            <small>
              {liveGps.position
                ? `Lat ${liveGps.position.latitude.toFixed(6)}, Lng ${liveGps.position.longitude.toFixed(6)} · ${liveGps.accuracyInfo.label} · Updated ${new Date(liveGps.position.timestamp).toLocaleTimeString()}`
                : 'Click "Find My Location" to plot your real device coordinates on the map.'}
            </small>
          </div>

          <div className="dashboard-gps-actions">
            {liveGps.status === LOCATION_STATUS.ACTIVE ? (
              <>
                <button
                  type="button"
                  className="dashboard-gps-btn-secondary"
                  onClick={liveGps.recenterMap}
                >
                  Recenter on Me
                </button>
                <button
                  type="button"
                  className="dashboard-gps-btn-stop"
                  onClick={liveGps.stopTracking}
                >
                  Stop GPS
                </button>
              </>
            ) : (
              <button
                type="button"
                className="dashboard-gps-btn-primary"
                disabled={liveGps.status === LOCATION_STATUS.REQUESTING}
                onClick={liveGps.startTracking}
              >
                {liveGps.status === LOCATION_STATUS.REQUESTING
                  ? 'Searching GPS...'
                  : '📍 Find My Location'}
              </button>
            )}
          </div>

          {liveGps.error && (
            <div className="dashboard-gps-error" role="alert">
              {liveGps.error}
            </div>
          )}
        </div>

        <ParkingMap
          locations={filteredLocations}
          selectedLocationId={selectedLocationId}
          landmarks={SIMULATED_FESTIVAL_LANDMARKS}
          userPosition={liveGps.position}
          userTrail={liveGps.trail}
          showUserTrail={liveGps.showTrail}
          recenterTrigger={liveGps.recenterTrigger}
          showFacilityOverlays={true}
          onSelectLocation={(loc) => setSelectedLocationId(loc.id)}
          onExploreZone={(loc) =>
            navigate('/explore', { state: { selectedZoneId: loc?.id || null } })
          }
          onOpenSmartParking={(loc) => navigate(`/smart-parking/${loc.id}`)}
          onReserve={(loc) =>
            navigate(`/reserve/${loc.id}`, { state: { from: '/' } })
          }
        />
      </section>
    </main>
  )
}

function FindParkingRoute({ locations, liveGps, onTriggerAlert }) {
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const initialZoneId = routerLocation.state?.selectedZoneId ?? null

  return (
    <FindParking
      locations={locations}
      initialZoneId={initialZoneId}
      liveGps={liveGps}
      onTriggerAlert={onTriggerAlert}
      onOpenSmartParking={(location) =>
        navigate(`/smart-parking/${location.id}`, {
          state: { from: '/explore' }
        })
      }
      onReserve={(location) =>
        navigate(`/reserve/${location.id}`, {
          state: { from: '/explore', traffic: location.traffic }
        })
      }
    />
  )
}

function FestCastRoute({ locations }) {
  const navigate = useNavigate()
  return (
    <FestCastPanel
      locations={locations}
      onBack={() => navigate('/')}
      onReserve={(locationId) =>
        navigate(`/reserve/${locationId}`, {
          state: { from: '/festcast' }
        })
      }
    />
  )
}

function SafeExitRoute({ locations, onReportExitStatus }) {
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const searchParams = new URLSearchParams(routerLocation.search)
  const initialZoneId =
    routerLocation.state?.locationId || searchParams.get('zone') || null
  const initialSlotId =
    routerLocation.state?.slotId || searchParams.get('slot') || null

  return (
    <SafeExitPanel
      locations={locations}
      initialZoneId={initialZoneId}
      initialSlotId={initialSlotId}
      onBack={() => navigate('/')}
      onReportExitStatus={onReportExitStatus}
      onOpenEmergency={() => navigate('/emergency')}
    />
  )
}

function QueueSenseRoute({ locations }) {
  const navigate = useNavigate()
  return (
    <QueueSensePanel
      locations={locations}
      onBack={() => navigate('/')}
      onOpenSmartParking={(locId) => navigate(`/smart-parking/${locId}`)}
      onReserve={(locId) =>
        navigate(`/reserve/${locId}`, { state: { from: '/queuesense' } })
      }
    />
  )
}

function ParkBackRoute({
  locations,
  reservations,
  parkedVehicles,
  onSaveParkedVehicle,
  onMarkRetrieved
}) {
  const navigate = useNavigate()
  return (
    <ParkBackPanel
      locations={locations}
      reservations={reservations}
      parkedVehicles={parkedVehicles}
      onBack={() => navigate('/')}
      onSaveParkedVehicle={onSaveParkedVehicle}
      onMarkRetrieved={onMarkRetrieved}
      onOpenSmartParking={(locId, slotId = null) =>
        navigate(`/smart-parking/${locId}`, {
          state: { from: '/parkback', selectedSlot: slotId }
        })
      }
      onOpenSafeWalk={(locId, slotId = null) =>
        navigate('/safe-exit', {
          state: { locationId: locId, slotId }
        })
      }
    />
  )
}

function TrafficRoute({ locations, onTriggerAlert }) {
  const navigate = useNavigate()
  return (
    <TrafficPanel
      locations={locations}
      onBack={() => navigate('/')}
      onTriggerAlert={onTriggerAlert}
      onOpenSmartParking={(locId) =>
        navigate(`/smart-parking/${locId}`, { state: { from: '/traffic' } })
      }
      onReserve={(locId) =>
        navigate(`/reserve/${locId}`, { state: { from: '/traffic' } })
      }
    />
  )
}

function NotificationsRoute({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onDismissNotification,
  onClearAll
}) {
  const navigate = useNavigate()
  return (
    <NotificationCenter
      notifications={notifications}
      onBack={() => navigate('/')}
      onMarkRead={onMarkRead}
      onMarkAllRead={onMarkAllRead}
      onDismissNotification={onDismissNotification}
      onClearAll={onClearAll}
      onOpenZone={(locId) =>
        navigate(`/smart-parking/${locId}`, {
          state: { from: '/notifications' }
        })
      }
      onOpenBookings={() => navigate('/reservations')}
    />
  )
}

function EmergencyRoute({ locations, safetyReports, onSubmitReport }) {
  const navigate = useNavigate()
  return (
    <EmergencyPanel
      locations={locations}
      reports={safetyReports}
      onBack={() => navigate('/')}
      onOpenSafeExit={() => navigate('/safe-exit')}
      onSubmitReport={onSubmitReport}
    />
  )
}

function SmartParkingRoute({
  locations,
  reservations,
  liveGps,
  onSaveParkBack,
  onReportSlotIssue
}) {
  const { locationId } = useParams()
  const navigate = useNavigate()
  const routerLocation = useLocation()

  const activeLocation = locations.find(
    (loc) => String(loc.id) === String(locationId)
  )
  const searchParams = new URLSearchParams(routerLocation.search)
  const initialSlotId =
    routerLocation.state?.selectedSlot || searchParams.get('slot') || null
  const backPath = routerLocation.state?.from || '/'

  return (
    <SmartParkingView
      location={activeLocation || null}
      locations={locations}
      reservations={reservations}
      initialSlotId={initialSlotId}
      liveGps={liveGps}
      onViewExploreMap={() => navigate('/explore')}
      onSelectZone={(nextId) =>
        navigate(`/smart-parking/${nextId}`, {
          replace: true,
          state: { from: backPath }
        })
      }
      onBack={() => navigate(backPath)}
      onViewBookings={() => navigate('/reservations')}
      onSaveParkBack={onSaveParkBack}
      onReportSlotIssue={onReportSlotIssue}
      onOpenSafeWalk={(locId, slotId = null) =>
        navigate('/safe-exit', {
          state: { locationId: locId, slotId }
        })
      }
      onReserve={(slot) => {
        if (!activeLocation) return
        navigate(`/reserve/${activeLocation.id}`, {
          state: {
            from: `/smart-parking/${activeLocation.id}`,
            selectedSlot: slot.id
          }
        })
      }}
    />
  )
}

function ReservationRoute({
  locations,
  waitlist,
  onConfirm,
  onJoinWaitlist
}) {
  const { locationId } = useParams()
  const navigate = useNavigate()
  const routerLocation = useLocation()

  const searchParams = new URLSearchParams(routerLocation.search)
  const selectedSlot =
    routerLocation.state?.selectedSlot || searchParams.get('slot') || null
  const traffic = routerLocation.state?.traffic

  const baseLocation = locations.find(
    (loc) => String(loc.id) === String(locationId)
  )

  const resolvedLocation = baseLocation
    ? {
        ...baseLocation,
        ...(selectedSlot ? { selectedSlot } : {}),
        ...(traffic ? { traffic } : {})
      }
    : null

  const backPath = routerLocation.state?.from || '/explore'

  return (
    <ReservationPanel
      location={resolvedLocation}
      locations={locations}
      waitlist={waitlist}
      onSelectZone={(nextId) =>
        navigate(`/reserve/${nextId}`, {
          replace: true,
          state: { from: backPath }
        })
      }
      onBack={() => navigate(backPath)}
      onConfirm={onConfirm}
      onJoinWaitlist={onJoinWaitlist}
      onViewHistory={() => navigate('/reservations')}
      onOpenSmartParking={(loc) =>
        navigate(`/smart-parking/${loc.id}`, {
          state: { from: `/reserve/${loc.id}` }
        })
      }
    />
  )
}

function ReservationsHistoryRoute({
  reservations,
  waitlist,
  onCancelReservation,
  onCancelWaitlist
}) {
  const navigate = useNavigate()

  return (
    <ReservationHistory
      reservations={reservations}
      waitlist={waitlist}
      onBack={() => navigate('/')}
      onFindParking={() =>
        navigate('/explore', { state: { from: '/reservations' } })
      }
      onReserveFromWaitlist={(locId) =>
        navigate(`/reserve/${locId}`, {
          state: { from: '/reservations' }
        })
      }
      onCancelReservation={onCancelReservation}
      onCancelWaitlist={onCancelWaitlist}
      onOpenSmartParking={(locId, slotId = null) =>
        navigate(`/smart-parking/${locId}`, {
          state: { from: '/reservations', selectedSlot: slotId }
        })
      }
    />
  )
}

function AdminRoute({
  locations,
  reservations,
  waitlist,
  safetyReports,
  notifications,
  onDataChanged
}) {
  const navigate = useNavigate()
  const routerLocation = useLocation()
  const backPath = routerLocation.state?.from || '/'

  return (
    <AdminPanel
      locations={locations}
      reservations={reservations}
      waitlist={waitlist}
      safetyReports={safetyReports}
      notifications={notifications}
      onDataChanged={onDataChanged}
      onBack={() => navigate(backPath)}
    />
  )
}

function App() {
  const [search, setSearch] = useState('')
  const [locations, setLocations] = useState([])
  const [reservations, setReservations] = useState([])
  const [waitlist, setWaitlist] = useState([])
  const [notifications, setNotifications] = useState([])
  const [safetyReports, setSafetyReports] = useState([])
  const [parkedVehicles, setParkedVehicles] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError('')

    const apiMode = isApiMode()
    if (apiMode) {
      const [locResult, currentUser] = await Promise.all([
        parkingApi.getLocations(),
        getCurrentAuthUser().catch(() => null)
      ])

      if (!locResult.ok) {
        setLoadError(
          locResult.error?.message || 'Unable to load parking locations.'
        )
        setLoading(false)
        return
      }

      setLocations(Array.isArray(locResult.data) ? locResult.data : [])
      // Only fetch protected reservations when a verified Cognito user is signed in.
      // Unwired enhancement endpoints (waitlist, notifications, safety-reports,
      // parkback) are intentionally skipped in API mode to avoid noisy 404s.
      if (currentUser) {
        const resResult = await parkingApi.getReservations()
        setReservations(
          resResult.ok && Array.isArray(resResult.data) ? resResult.data : []
        )
      } else {
        setReservations([])
      }
      setWaitlist([])
      setNotifications([])
      setSafetyReports([])
      setParkedVehicles([])
      setLoading(false)
      return
    }

    const [locResult, resResult, wlResult, ntfResult, repResult, pbResult] =
      await Promise.all([
        parkingApi.getLocations(),
        parkingApi.getReservations(),
        parkingApi.getWaitlist(),
        parkingApi.getNotifications(),
        parkingApi.getSafetyReports(),
        parkingApi.getParkedVehicles()
      ])

    if (!locResult.ok) {
      setLoadError(
        locResult.error?.message || 'Unable to load parking locations.'
      )
      setLoading(false)
      return
    }

    setLocations(Array.isArray(locResult.data) ? locResult.data : [])
    setReservations(
      resResult.ok && Array.isArray(resResult.data) ? resResult.data : []
    )
    setWaitlist(wlResult.ok && Array.isArray(wlResult.data) ? wlResult.data : [])
    setNotifications(
      ntfResult.ok && Array.isArray(ntfResult.data) ? ntfResult.data : []
    )
    setSafetyReports(
      repResult.ok && Array.isArray(repResult.data) ? repResult.data : []
    )
    setParkedVehicles(
      pbResult.ok && Array.isArray(pbResult.data) ? pbResult.data : []
    )
    setLoading(false)
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  useEffect(() => {
    if (!isApiMode()) return undefined
    return subscribeAuthState((event) => {
      if (event.reason === 'signed_in') {
        void loadData()
      } else if (event.reason === 'signed_out' || event.reason === 'expired') {
        setReservations([])
      }
    })
  }, [loadData])

  const applyResultSlices = useCallback(
    async (data) => {
      let touched = false
      if (Array.isArray(data?.locations)) {
        setLocations(data.locations)
        touched = true
      }
      if (Array.isArray(data?.reservations)) {
        setReservations(data.reservations)
        touched = true
      }
      if (Array.isArray(data?.waitlist)) {
        setWaitlist(data.waitlist)
        touched = true
      }
      if (Array.isArray(data?.notifications)) {
        setNotifications(data.notifications)
        touched = true
      }
      if (Array.isArray(data?.reports)) {
        setSafetyReports(data.reports)
        touched = true
      }
      if (Array.isArray(data?.parkedVehicles)) {
        setParkedVehicles(data.parkedVehicles)
        touched = true
      }
      if (!touched) {
        await loadData()
      }
    },
    [loadData]
  )

  const handleReservation = useCallback(
    async (payload) => {
      const result = await parkingApi.createReservation(payload)
      if (result.ok) {
        await applyResultSlices(result.data)
      }
      return result
    },
    [applyResultSlices]
  )

  const handleCancelReservation = useCallback(
    async (bookingId, reason, actor) => {
      const result = await parkingApi.cancelReservation(bookingId, reason, actor)
      if (result.ok) {
        await applyResultSlices(result.data)
      }
      return result
    },
    [applyResultSlices]
  )

  const handleJoinWaitlist = useCallback(
    async (payload) => {
      const result = await parkingApi.joinWaitlist(payload)
      if (result.ok) {
        await applyResultSlices(result.data)
      }
      return result
    },
    [applyResultSlices]
  )

  const handleCancelWaitlist = useCallback(
    async (waitlistId, actor) => {
      const result = await parkingApi.cancelWaitlistEntry(waitlistId, actor)
      if (result.ok) {
        await applyResultSlices(result.data)
      }
      return result
    },
    [applyResultSlices]
  )

  const handleReportExitStatus = useCallback(
    async (locationId, exitId, status, note) => {
      const result = await parkingApi.reportBlockedExit(
        locationId,
        exitId,
        status,
        note
      )
      if (result.ok) {
        await applyResultSlices(result.data)
      }
      return result
    },
    [applyResultSlices]
  )

  const handleSubmitSafetyReport = useCallback(
    async (payload) => {
      const result = await parkingApi.submitSafetyReport(payload)
      if (result.ok) {
        await applyResultSlices(result.data)
      }
      return result
    },
    [applyResultSlices]
  )

  const handleMarkNotificationRead = useCallback(async (notificationId) => {
    const res = await parkingApi.markNotificationRead(notificationId)
    if (res.ok && Array.isArray(res.data)) {
      setNotifications(res.data)
    }
  }, [])

  const handleMarkAllNotificationsRead = useCallback(async () => {
    const res = await parkingApi.markAllNotificationsRead()
    if (res.ok && Array.isArray(res.data)) {
      setNotifications(res.data)
    }
  }, [])

  const handleDismissNotification = useCallback(async (notificationId) => {
    const res = await parkingApi.dismissNotification(notificationId)
    if (res.ok && Array.isArray(res.data)) {
      setNotifications(res.data)
    }
  }, [])

  const handleClearAllNotifications = useCallback(async () => {
    const res = await parkingApi.clearAllNotifications()
    if (res.ok && Array.isArray(res.data)) {
      setNotifications(res.data)
    }
  }, [])

  const handleTriggerAlert = useCallback(async (payload) => {
    const res = await parkingApi.pushSystemAlert(payload)
    if (res.ok && Array.isArray(res.data)) {
      setNotifications(res.data)
    }
  }, [])

  const liveGps = useLiveGps({ onErrorAlert: handleTriggerAlert })

  const handleSaveParkBack = useCallback(
    async (payload) => {
      const res = await parkingApi.saveParkedVehicle(payload)
      if (res.ok) {
        await applyResultSlices(res.data)
      }
      return res
    },
    [applyResultSlices]
  )

  const handleMarkVehicleRetrieved = useCallback(
    async (parkedId) => {
      const res = await parkingApi.markVehicleRetrieved(parkedId)
      if (res.ok) {
        await applyResultSlices(res.data)
      }
      return res
    },
    [applyResultSlices]
  )

  const parkedVehicleCount = useMemo(
    () => parkedVehicles.filter((item) => item.status === 'Parked').length,
    [parkedVehicles]
  )

  const activeBookingCount = useMemo(
    () =>
      reservations.filter(
        (item) => item.status === 'Confirmed' || item.status === 'Checked In'
      ).length,
    [reservations]
  )

  const unreadNotificationCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications]
  )

  const slotReadyWaitlist = useMemo(
    () => waitlist.filter((item) => item.status === 'Slot Available'),
    [waitlist]
  )

  return (
    <BrowserRouter>
      <AppShell
        activeBookingCount={activeBookingCount}
        unreadNotificationCount={unreadNotificationCount}
        parkedVehicleCount={parkedVehicleCount}
        defaultLocationId={locations[0]?.id ?? 1}
      >
        <Routes>
          <Route
            path="/"
            element={
              <DashboardPage
                locations={locations}
                reservations={reservations}
                slotReadyWaitlist={slotReadyWaitlist}
                liveGps={liveGps}
                loading={loading}
                error={loadError}
                onRetry={loadData}
                search={search}
                onSearchChange={setSearch}
              />
            }
          />
          <Route
            path="/explore"
            element={
              <FindParkingRoute
                locations={locations}
                liveGps={liveGps}
                onTriggerAlert={handleTriggerAlert}
              />
            }
          />
          <Route
            path="/find"
            element={
              <FindParkingRoute
                locations={locations}
                liveGps={liveGps}
                onTriggerAlert={handleTriggerAlert}
              />
            }
          />
          <Route
            path="/traffic"
            element={
              <TrafficRoute
                locations={locations}
                onTriggerAlert={handleTriggerAlert}
              />
            }
          />
          <Route
            path="/smart-parking"
            element={
              locations[0] ? (
                <Navigate to={`/smart-parking/${locations[0].id}`} replace />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route
            path="/smart-parking/:locationId"
            element={
              <SmartParkingRoute
                locations={locations}
                reservations={reservations}
                liveGps={liveGps}
                onSaveParkBack={handleSaveParkBack}
                onReportSlotIssue={handleSubmitSafetyReport}
              />
            }
          />
          <Route path="/reserve" element={<Navigate to="/explore" replace />} />
          <Route
            path="/reserve/:locationId"
            element={
              <ReservationRoute
                locations={locations}
                waitlist={waitlist}
                onConfirm={handleReservation}
                onJoinWaitlist={handleJoinWaitlist}
              />
            }
          />
          <Route
            path="/reservations"
            element={
              <ReservationsHistoryRoute
                reservations={reservations}
                waitlist={waitlist}
                onCancelReservation={handleCancelReservation}
                onCancelWaitlist={handleCancelWaitlist}
              />
            }
          />
          <Route
            path="/festcast"
            element={<FestCastRoute locations={locations} />}
          />
          <Route
            path="/safe-exit"
            element={
              <SafeExitRoute
                locations={locations}
                onReportExitStatus={handleReportExitStatus}
              />
            }
          />
          <Route
            path="/queuesense"
            element={<QueueSenseRoute locations={locations} />}
          />
          <Route
            path="/parkback"
            element={
              <ParkBackRoute
                locations={locations}
                reservations={reservations}
                parkedVehicles={parkedVehicles}
                onSaveParkedVehicle={handleSaveParkBack}
                onMarkRetrieved={handleMarkVehicleRetrieved}
              />
            }
          />
          <Route
            path="/notifications"
            element={
              <NotificationsRoute
                notifications={notifications}
                onMarkRead={handleMarkNotificationRead}
                onMarkAllRead={handleMarkAllNotificationsRead}
                onDismissNotification={handleDismissNotification}
                onClearAll={handleClearAllNotifications}
              />
            }
          />
          <Route
            path="/emergency"
            element={
              <EmergencyRoute
                locations={locations}
                safetyReports={safetyReports}
                onSubmitReport={handleSubmitSafetyReport}
              />
            }
          />
          <Route
            path="/admin"
            element={
              <AdminRoute
                locations={locations}
                reservations={reservations}
                waitlist={waitlist}
                safetyReports={safetyReports}
                notifications={notifications}
                onDataChanged={applyResultSlices}
              />
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AppShell>
      <VoiceParkWidget locations={locations} reservations={reservations} />
    </BrowserRouter>
  )
}

export default App
