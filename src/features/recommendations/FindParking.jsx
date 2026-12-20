import { useEffect, useMemo, useState } from 'react'
import { appConfig } from '../../config/appConfig'
import {
  FESTIVAL_ENTRANCES,
  SIMULATED_FESTIVAL_LANDMARKS,
  VEHICLE_CATEGORIES
} from '../../data/parkingData'
import {
  calculateGeoDistanceMeters,
  evaluateZoneRecommendation,
  formatGeoDistance,
  getBestAlternativeExit,
  getZoneMetrics,
  getZoneStatus
} from '../../utils/parkingMetrics'
import ParkingMap from '../../components/map/ParkingMap'
import DataModeBadge from '../../components/common/DataModeBadge'
import './FindParking.css'

const ENTRANCE_ORIGINS = {
  'Main Festival Entrance': { lat: 17.6918, lng: 83.0052 },
  'North Gate': { lat: 17.6952, lng: 83.0044 },
  'South Gate': { lat: 17.6868, lng: 83.0005 },
  'Any nearby entrance': { lat: 17.6918, lng: 83.0052 }
}

function FindParking({
  locations = [],
  onReserve,
  onOpenSmartParking
}) {
  const [destination, setDestination] = useState(FESTIVAL_ENTRANCES[0])
  const [vehicle, setVehicle] = useState('Car')
  const [maxDistance, setMaxDistance] = useState('5')
  const [accessibleOnly, setAccessibleOnly] = useState(false)
  const [evOnly, setEvOnly] = useState(false)
  const [familyOnly, setFamilyOnly] = useState(false)
  const [specialVehicleOnly, setSpecialVehicleOnly] = useState(false)
  const [selectedZoneId, setSelectedZoneId] = useState(locations[0]?.id ?? null)

  // Optional device GPS for route-to-entrance calculation
  const [gpsPosition, setGpsPosition] = useState(null)
  const [gpsError, setGpsError] = useState('')
  const [gpsLoading, setGpsLoading] = useState(false)
  const [routePolyline, setRoutePolyline] = useState(null)
  const [routeMeta, setRouteMeta] = useState(null)

  const evaluated = useMemo(() => {
    return locations.map((location) =>
      evaluateZoneRecommendation(location, {
        destination,
        vehicle,
        maxDistance: Number(maxDistance),
        accessibleOnly,
        evOnly,
        familyOnly,
        specialVehicleOnly
      })
    )
  }, [
    locations,
    destination,
    vehicle,
    maxDistance,
    accessibleOnly,
    evOnly,
    familyOnly,
    specialVehicleOnly
  ])

  const recommendations = useMemo(
    () =>
      evaluated
        .filter((location) => location.eligible)
        .sort((a, b) => b.recommendedScore - a.recommendedScore),
    [evaluated]
  )

  const excludedZones = useMemo(
    () => evaluated.filter((location) => !location.eligible),
    [evaluated]
  )

  const selectedZone = useMemo(() => {
    if (!locations.length) return null
    return (
      locations.find((loc) => String(loc.id) === String(selectedZoneId)) ||
      recommendations[0] ||
      locations[0]
    )
  }, [locations, selectedZoneId, recommendations])

  useEffect(() => {
    if (!selectedZone) {
      setRoutePolyline(null)
      setRouteMeta(null)
      return undefined
    }

    const origin = gpsPosition
      ? { lat: gpsPosition.latitude, lng: gpsPosition.longitude, isGps: true }
      : { ...(ENTRANCE_ORIGINS[destination] || ENTRANCE_ORIGINS['Main Festival Entrance']), isGps: false }

    const targetLat = selectedZone.entrancePoint?.lat ?? selectedZone.lat
    const targetLng = selectedZone.entrancePoint?.lng ?? selectedZone.lng

    const straightMeters = calculateGeoDistanceMeters(
      origin.lat,
      origin.lng,
      targetLat,
      targetLng
    )

    // Fallback illustrative corridor if no external routing API is configured
    const fallbackLine = [
      [origin.lat, origin.lng],
      [targetLat, targetLng]
    ]
    const fallbackMinutes = straightMeters
      ? Math.max(1, Math.round(straightMeters / 400))
      : null

    if (!appConfig.routingApiUrl) {
      setRoutePolyline(fallbackLine)
      setRouteMeta({
        isRealRouting: false,
        originLabel: origin.isGps
          ? 'Your device GPS'
          : `${destination} (Demo point)`,
        distanceText: formatGeoDistance(straightMeters),
        etaText: fallbackMinutes ? `~${fallbackMinutes} min (straight-line estimate)` : 'N/A'
      })
      return undefined
    }

    const controller = new AbortController()
    const url = `${appConfig.routingApiUrl}/route/v1/driving/${origin.lng},${origin.lat};${targetLng},${targetLat}?overview=full&geometries=geojson`

    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Routing unavailable'))))
      .then((json) => {
        const route = json?.routes?.[0]
        const coords = route?.geometry?.coordinates
        if (Array.isArray(coords) && coords.length > 1) {
          setRoutePolyline(coords.map(([lng, lat]) => [lat, lng]))
          setRouteMeta({
            isRealRouting: true,
            originLabel: origin.isGps ? 'Your device GPS' : destination,
            distanceText: formatGeoDistance(Math.round(route.distance)),
            etaText: `${Math.max(1, Math.round(route.duration / 60))} min drive`
          })
        } else {
          setRoutePolyline(fallbackLine)
          setRouteMeta({
            isRealRouting: false,
            originLabel: origin.isGps ? 'Your device GPS' : destination,
            distanceText: formatGeoDistance(straightMeters),
            etaText: fallbackMinutes ? `~${fallbackMinutes} min (illustrative)` : 'N/A'
          })
        }
      })
      .catch(() => {
        setRoutePolyline(fallbackLine)
        setRouteMeta({
          isRealRouting: false,
          originLabel: origin.isGps ? 'Your device GPS' : destination,
          distanceText: formatGeoDistance(straightMeters),
          etaText: fallbackMinutes ? `~${fallbackMinutes} min (illustrative fallback)` : 'N/A'
        })
      })

    return () => controller.abort()
  }, [selectedZone, gpsPosition, destination])

  const requestDeviceLocation = () => {
    if (!navigator.geolocation) {
      setGpsError('Browser geolocation is not supported on this device.')
      return
    }
    setGpsLoading(true)
    setGpsError('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsPosition({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy)
        })
        setGpsLoading(false)
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'Location permission denied. Using selected festival gate as origin.'
            : `Unable to read GPS (${err.message}).`
        )
        setGpsLoading(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const resetFilters = () => {
    setDestination(FESTIVAL_ENTRANCES[0])
    setVehicle('Car')
    setMaxDistance('5')
    setAccessibleOnly(false)
    setEvOnly(false)
    setFamilyOnly(false)
    setSpecialVehicleOnly(false)
  }

  const selectedMetrics = selectedZone ? getZoneMetrics(selectedZone) : null
  const selectedStatus = selectedZone ? getZoneStatus(selectedZone) : 'Unknown'
  const selectedBestExit = selectedZone
    ? getBestAlternativeExit(selectedZone.exits || [])
    : null
  const selectedZoneBlocked =
    selectedStatus === 'Blocked' || selectedStatus === 'Maintenance'

  return (
    <div className="find-parking-page">
      <header className="find-header">
        <div className="find-header-top">
          <div>
            <span className="find-eyebrow">
              EXPLORE PARKING · VISUAL LOCATION VIEW &amp; CROWDFLOW
            </span>
            <h1>Explore Parking Zones &amp; Smart Recommendations</h1>
            <p>
              Inspect parking boundaries, surrounding OpenStreetMap roads,
              entrances, exits, nearby landmarks, and CrowdFlow rankings.
            </p>
          </div>
          <DataModeBadge />
        </div>
      </header>

      {/* Filter & Location Control Bar */}
      <section className="parking-search-panel">
        <div className="explore-filter-head">
          <h2>Filter &amp; Route Preferences</h2>
          <div className="explore-gps-actions">
            {!gpsPosition ? (
              <button
                type="button"
                className="explore-gps-btn"
                onClick={requestDeviceLocation}
                disabled={gpsLoading}
              >
                {gpsLoading ? 'Locating...' : '📍 Use My GPS for Route'}
              </button>
            ) : (
              <button
                type="button"
                className="explore-gps-clear"
                onClick={() => setGpsPosition(null)}
              >
                GPS Active (~{gpsPosition.accuracy}m) · Clear
              </button>
            )}
          </div>
        </div>

        {gpsError && <p className="explore-gps-error">{gpsError}</p>}

        <div className="parking-search-grid">
          <label>
            Destination / Origin gate
            <select
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            >
              {FESTIVAL_ENTRANCES.map((entrance) => (
                <option key={entrance} value={entrance}>
                  {entrance}
                </option>
              ))}
            </select>
          </label>

          <label>
            Vehicle type
            <select
              value={vehicle}
              onChange={(event) => setVehicle(event.target.value)}
            >
              <option value="Two-Wheeler">Two-Wheeler (Bike / Scooter)</option>
              <option value="Four-Wheeler">Four-Wheeler (Car / EV / Van)</option>
              {VEHICLE_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>

          <label>
            Maximum walking distance
            <select
              value={maxDistance}
              onChange={(event) => setMaxDistance(event.target.value)}
            >
              <option value="0.5">0.5 km</option>
              <option value="1">1 km</option>
              <option value="1.5">1.5 km</option>
              <option value="2">2 km</option>
              <option value="5">Any distance (up to 5 km)</option>
            </select>
          </label>
        </div>

        <div className="accesspark-filters" aria-label="EV Finder and AccessPark filters">
          <span className="accesspark-label">EV FINDER &amp; ACCESSPARK FILTERS (DEMO)</span>
          <div className="accesspark-checks">
            <label className="accessible-option">
              <input
                type="checkbox"
                checked={evOnly}
                onChange={(event) => setEvOnly(event.target.checked)}
              />
              ⚡ EV charging bays
            </label>

            <label className="accessible-option">
              <input
                type="checkbox"
                checked={accessibleOnly}
                onChange={(event) => setAccessibleOnly(event.target.checked)}
              />
              ♿ Accessible parking bays
            </label>

            <label className="accessible-option">
              <input
                type="checkbox"
                checked={familyOnly}
                onChange={(event) => setFamilyOnly(event.target.checked)}
              />
              👨‍👩‍👧 Family drop-off area
            </label>

            <label className="accessible-option">
              <input
                type="checkbox"
                checked={specialVehicleOnly}
                onChange={(event) =>
                  setSpecialVehicleOnly(event.target.checked)
                }
              />
              Special vehicle bays (EV / Van)
            </label>
          </div>
        </div>
      </section>

      {/* Interactive Visual Location Workspace: Map + Facility Inspector */}
      {selectedZone && (
        <section className="explore-workspace" aria-label="Interactive parking location explorer">
          <div className="explore-map-pane">
            <div className="explore-map-toolbar">
              <div>
                <strong>{selectedZone.name} — Area Map</strong>
                <small>
                  OpenStreetMap road network is real; zone boundary, entry/exit
                  pins, and landmarks are simulated demo coordinates.
                </small>
              </div>
              <select
                aria-label="Inspect parking zone on map"
                value={selectedZone.id}
                onChange={(e) => setSelectedZoneId(e.target.value)}
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="explore-map-legend">
              <span>🟢 Entry Gate</span>
              <span>🔵 Exit Lane</span>
              <span>🟣 Nearby Landmark</span>
              <span>┄ Zone Boundary (Demo)</span>
              <span>━ Route to Entrance</span>
            </div>

            <ParkingMap
              locations={locations}
              selectedLocationId={selectedZone.id}
              landmarks={SIMULATED_FESTIVAL_LANDMARKS}
              userPosition={gpsPosition}
              routePolyline={routePolyline}
              showFacilityOverlays={true}
              height="450px"
              onSelectLocation={(loc) => setSelectedZoneId(loc.id)}
              onOpenSmartParking={onOpenSmartParking}
              onReserve={onReserve}
            />
          </div>

          <aside className="explore-detail-card">
            <div className="explore-detail-top">
              <div>
                <span className="find-eyebrow">SELECTED FACILITY</span>
                <h2>{selectedZone.name}</h2>
                <p className="recommendation-address">📍 {selectedZone.address}</p>
              </div>
              <span className={`status ${selectedStatus.toLowerCase()}`}>
                {selectedStatus}
              </span>
            </div>

            <div className="explore-capacity-grid">
              <div>
                <span>Available</span>
                <strong className="green-text">
                  {selectedMetrics.availableSlots}
                </strong>
              </div>
              <div>
                <span>Occupied</span>
                <strong className="orange-text">
                  {selectedMetrics.occupiedSlots}
                </strong>
              </div>
              <div>
                <span>Reserved</span>
                <strong className="blue-text">
                  {selectedMetrics.reservedSlots}
                </strong>
              </div>
              <div>
                <span>Total</span>
                <strong>{selectedMetrics.totalSlots}</strong>
              </div>
            </div>

            {routeMeta && (
              <div className="explore-route-box">
                <strong>
                  Route to Entrance ({routeMeta.isRealRouting ? 'Routing API' : 'Illustrative Straight-Line'})
                </strong>
                <p>From: {routeMeta.originLabel}</p>
                <p>
                  To: {selectedZone.entrancePoint?.name || 'Main Entrance'} ·{' '}
                  <strong>{routeMeta.distanceText}</strong> · {routeMeta.etaText}
                </p>
              </div>
            )}

            <div className="explore-meta-list">
              <div>
                <strong>Surrounding Roads</strong>
                <p>{(selectedZone.surroundingRoads || []).join(' · ') || 'Local festival roads'}</p>
              </div>
              <div>
                <strong>Nearby Landmarks (Demo)</strong>
                <p>{(selectedZone.nearbyLandmarks || []).join(' · ') || 'Festival Grounds'}</p>
              </div>
              <div>
                <strong>Entrance &amp; Exits</strong>
                <p>
                  Entry: {selectedZone.entrancePoint?.name || 'Main Gate'} ·{' '}
                  {(selectedZone.exits || []).length} Exit(s)
                  {selectedBestExit ? ` (Recommended: ${selectedBestExit.name})` : ''}
                </p>
              </div>
              <div>
                <strong>Supported Vehicles</strong>
                <p>{(selectedZone.vehicleTypes || []).join(', ')}</p>
              </div>
            </div>

            <div className="recommendation-actions">
              {onOpenSmartParking && (
                <button
                  type="button"
                  className="recommendation-secondary"
                  onClick={() => onOpenSmartParking(selectedZone)}
                >
                  Open Smart Parking View →
                </button>
              )}
              {onReserve && (
                <button
                  type="button"
                  className="recommendation-button"
                  disabled={selectedZoneBlocked}
                  onClick={() => onReserve(selectedZone)}
                >
                  {selectedZoneBlocked
                    ? selectedStatus
                    : selectedMetrics.availableSlots > 0
                      ? 'Reserve Slot'
                      : 'Join Waitlist'}
                </button>
              )}
            </div>
          </aside>
        </section>
      )}

      {/* CrowdFlow Ranked Recommendations */}
      <section className="recommendation-section">
        <div className="recommendation-heading">
          <div>
            <span className="find-eyebrow">CROWDFLOW RECOMMENDATIONS</span>
            <h2>Ranked Parking Zones</h2>
            <p>
              Destination: {destination} · Vehicle: {vehicle}
              {excludedZones.length > 0
                ? ` · ${excludedZones.length} zone(s) filtered out`
                : ''}
            </p>
          </div>
          <span className="result-count">
            {recommendations.length} zone{recommendations.length === 1 ? '' : 's'}{' '}
            matched
          </span>
        </div>

        <div className="recommendation-grid">
          {recommendations.map((location, index) => (
            <article
              className={`recommendation-card ${
                selectedZone && String(selectedZone.id) === String(location.id)
                  ? 'rec-selected'
                  : ''
              }`}
              key={location.id}
            >
              <div className="recommendation-card-top">
                <div className="rec-rank-group">
                  <span className="recommendation-icon" aria-hidden="true">
                    🅿️
                  </span>
                  <span className="rec-score-pill">
                    Score: {location.recommendedScore}
                  </span>
                </div>
                {index === 0 && (
                  <span className="best-choice">Top match</span>
                )}
              </div>

              <h3>{location.name}</h3>
              <p className="recommendation-address">📍 {location.address}</p>

              <div className="recommendation-metrics">
                <div>
                  <strong>{location.available}</strong>
                  <span>Available slots</span>
                </div>
                <div>
                  <strong>{location.distance}</strong>
                  <span>Est. distance</span>
                </div>
                <div>
                  <strong>{location.occupancyPercentage}%</strong>
                  <span>Occupied</span>
                </div>
              </div>

              <div className="traffic-status">
                <span>Entrance congestion (simulated)</span>
                <strong className={location.traffic.toLowerCase()}>
                  {location.traffic} traffic
                </strong>
              </div>

              <div className="why-recommended">
                <span className="why-title">Why recommended</span>
                <div className="reason-chips">
                  {location.reasons.map((reason) => (
                    <span key={reason} className="reason-chip">
                      {reason}
                    </span>
                  ))}
                </div>
              </div>

              <div className="recommendation-actions">
                <button
                  type="button"
                  className="recommendation-secondary"
                  onClick={() => {
                    setSelectedZoneId(location.id)
                    window.scrollTo({ top: 180, behavior: 'smooth' })
                  }}
                >
                  Inspect on Map
                </button>
                {onOpenSmartParking && (
                  <button
                    type="button"
                    className="recommendation-secondary"
                    onClick={() => onOpenSmartParking(location)}
                  >
                    Bay Layout
                  </button>
                )}
                <button
                  type="button"
                  className="recommendation-button"
                  onClick={() => onReserve && onReserve(location)}
                >
                  Reserve →
                </button>
              </div>
            </article>
          ))}
        </div>

        {recommendations.length === 0 && (
          <div className="no-recommendations">
            <h3>No matching parking zones found.</h3>
            <p>
              Try increasing your walking distance, switching vehicle category,
              or relaxing AccessPark filters.
            </p>
            <button
              type="button"
              className="recommendation-reset-btn"
              onClick={resetFilters}
            >
              Reset all filters
            </button>
          </div>
        )}

        {excludedZones.length > 0 && (
          <div className="excluded-zones-panel">
            <h3>Full or Unavailable Zones ({excludedZones.length})</h3>
            <p>
              Join the waiting list directly for any full zone, or inspect its
              area boundaries on the map.
            </p>
            <div className="excluded-zones-list">
              {excludedZones.map((zone) => {
                const isFull =
                  zone.zoneStatus === 'Full' &&
                  zone.status === 'open' &&
                  zone.supportsVehicle

                return (
                  <div className="excluded-zone-row" key={zone.id}>
                    <div>
                      <strong>{zone.name}</strong>
                      <small>
                        Status: {zone.zoneStatus} · {zone.available} open ·{' '}
                        {zone.traffic} traffic (demo)
                      </small>
                    </div>
                    <div className="excluded-actions">
                      <button
                        type="button"
                        className="excluded-inspect-btn"
                        onClick={() => {
                          setSelectedZoneId(zone.id)
                          window.scrollTo({ top: 180, behavior: 'smooth' })
                        }}
                      >
                        Show on Map
                      </button>
                      {isFull && onReserve && (
                        <button
                          type="button"
                          className="excluded-waitlist-btn"
                          onClick={() => onReserve(zone)}
                        >
                          Join Waitlist →
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </section>

      <p className="demo-disclaimer">
        Map tiles are provided by OpenStreetMap. Parking availability,
        congestion, lot boundaries, landmarks, and AccessPark bay tags are
        simulated demo values unless connected to your AWS backend.
      </p>
    </div>
  )
}

export default FindParking
