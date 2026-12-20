import L from 'leaflet'
import {
  MapContainer,
  TileLayer,
  Circle,
  CircleMarker,
  Marker,
  Polygon,
  Polyline,
  Popup,
  Tooltip,
  useMap
} from 'react-leaflet'
import { useEffect, useMemo, useRef } from 'react'
import { getZoneMetrics, getZoneStatus } from '../../utils/parkingMetrics'

const DEFAULT_CENTER = [17.6915, 83.003]

function createLiveLocationIcon(heading = null) {
  const hasHeading = Number.isFinite(heading)
  const arrowHtml = hasHeading
    ? `<span class="ps-gps-heading" style="transform: rotate(${heading}deg)">▲</span>`
    : ''
  return L.divIcon({
    className: 'ps-gps-div-icon',
    html: `<div class="ps-gps-pin">${arrowHtml}<span class="ps-gps-pulse"></span><span class="ps-gps-dot"></span></div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14]
  })
}

function createDestinationIcon() {
  return L.divIcon({
    className: 'ps-gps-div-icon',
    html: '<div style="width:26px;height:26px;border-radius:50%;background:#dc2626;color:#fff;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;">★</div>',
    iconSize: [26, 26],
    iconAnchor: [13, 13]
  })
}

function createManualStartIcon() {
  return L.divIcon({
    className: 'ps-gps-div-icon',
    html: '<div style="width:24px;height:24px;border-radius:50%;background:#4f46e5;color:#fff;border:2.5px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;">S</div>',
    iconSize: [24, 24],
    iconAnchor: [12, 12]
  })
}

function MapUpdater({
  locations,
  selectedLocationId,
  detailZoom = 16,
  userPosition = null,
  recenterTrigger = 0,
  destinationPoint = null,
  manualStartPoint = null,
  discoveredFacilities = [],
  fitTrigger = '',
  onMapViewChange
}) {
  const map = useMap()
  const prevRecenterRef = useRef(0)
  const prevSelectedIdRef = useRef(null)
  const prevFitRef = useRef('')
  const hasInitializedRef = useRef(false)
  const onMapViewChangeRef = useRef(onMapViewChange)

  useEffect(() => {
    onMapViewChangeRef.current = onMapViewChange
  }, [onMapViewChange])

  // Report live map center coordinates for diagnostic verification
  useEffect(() => {
    const emitCenter = () => {
      const c = map.getCenter()
      if (onMapViewChangeRef.current && c) {
        onMapViewChangeRef.current({
          latitude: Number(c.lat.toFixed(6)),
          longitude: Number(c.lng.toFixed(6)),
          zoom: map.getZoom()
        })
      }
    }
    emitCenter()
    map.on('moveend', emitCenter)
    return () => {
      map.off('moveend', emitCenter)
    }
  }, [map])

  // Center/recenter onto live device GPS whenever first fix arrives or user clicks Recenter
  useEffect(() => {
    if (
      recenterTrigger > prevRecenterRef.current &&
      userPosition &&
      Number.isFinite(userPosition.latitude) &&
      Number.isFinite(userPosition.longitude)
    ) {
      prevRecenterRef.current = recenterTrigger
      map.setView([userPosition.latitude, userPosition.longitude], 15, {
        animate: true
      })
    }
  }, [recenterTrigger, userPosition, map])

  // Auto-fit when a universal destination or discovered facility set changes
  useEffect(() => {
    if (!fitTrigger || fitTrigger === prevFitRef.current) return
    prevFitRef.current = fitTrigger

    const points = []
    if (
      destinationPoint &&
      Number.isFinite(destinationPoint.latitude) &&
      Number.isFinite(destinationPoint.longitude)
    ) {
      points.push([destinationPoint.latitude, destinationPoint.longitude])
    }
    for (const f of discoveredFacilities || []) {
      if (Number.isFinite(f.latitude) && Number.isFinite(f.longitude)) {
        points.push([f.latitude, f.longitude])
      }
    }
    if (
      manualStartPoint &&
      Number.isFinite(manualStartPoint.latitude) &&
      Number.isFinite(manualStartPoint.longitude)
    ) {
      if (points.length === 0) {
        points.push([manualStartPoint.latitude, manualStartPoint.longitude])
      } else {
        const dLat = Math.abs(manualStartPoint.latitude - points[0][0])
        const dLng = Math.abs(manualStartPoint.longitude - points[0][1])
        if (dLat < 0.6 && dLng < 0.6) {
          points.push([manualStartPoint.latitude, manualStartPoint.longitude])
        }
      }
    }
    if (
      userPosition &&
      Number.isFinite(userPosition.latitude) &&
      Number.isFinite(userPosition.longitude)
    ) {
      if (points.length === 0) {
        points.push([userPosition.latitude, userPosition.longitude])
      } else {
        const dLat = Math.abs(userPosition.latitude - points[0][0])
        const dLng = Math.abs(userPosition.longitude - points[0][1])
        if (dLat < 0.6 && dLng < 0.6) {
          points.push([userPosition.latitude, userPosition.longitude])
        }
      }
    }

    if (points.length === 1) {
      map.setView(points[0], 15, { animate: true })
    } else if (points.length > 1) {
      map.fitBounds(points, { padding: [44, 44], maxZoom: 15 })
    }
  }, [fitTrigger, destinationPoint, manualStartPoint, userPosition, discoveredFacilities, map])

  // Center onto a demo parking zone ONLY when selectedLocationId explicitly changes
  useEffect(() => {
    const selectedChanged =
      String(prevSelectedIdRef.current) !== String(selectedLocationId)
    prevSelectedIdRef.current = selectedLocationId

    if (fitTrigger) return
    if (!locations || locations.length === 0) return
    if (hasInitializedRef.current && !selectedChanged) return

    hasInitializedRef.current = true

    if (!selectedChanged && prevRecenterRef.current > 0 && userPosition) {
      return
    }

    const selected =
      selectedLocationId !== null && selectedLocationId !== undefined
        ? locations.find((loc) => String(loc.id) === String(selectedLocationId))
        : null

    if (selected) {
      map.setView([selected.lat, selected.lng], detailZoom, { animate: true })
      return
    }

    if (locations.length === 1) {
      map.setView([locations[0].lat, locations[0].lng], 15)
      return
    }

    const bounds = locations.map((location) => [location.lat, location.lng])
    map.fitBounds(bounds, { padding: [44, 44], maxZoom: 15 })
  }, [locations, selectedLocationId, detailZoom, userPosition, fitTrigger, map])

  return null
}

const NEUTRAL_MAP_CENTER = [0, 0]

function getMarkerColor(location) {
  const status = getZoneStatus(location)
  if (status === 'Blocked') return '#b91c1c'
  if (status === 'Maintenance') return '#475569'
  if (status === 'Available') return '#15945b'
  if (status === 'Limited') return '#d97706'
  return '#dc2626'
}

function ParkingMap({
  locations = [],
  selectedLocationId = null,
  landmarks = [],
  trafficSegments = [],
  showTrafficOverlay = false,
  userPosition = null,
  userTrail = [],
  showUserTrail = true,
  recenterTrigger = 0,
  routePolyline = null,
  destinationPoint = null,
  manualStartPoint = null,
  discoveredFacilities = [],
  selectedFacilityId = null,
  drivingRoutePolyline = null,
  walkingRoutePolyline = null,
  fitTrigger = '',
  onMapViewChange,
  showFacilityOverlays = false,
  detailZoom = 16,
  height = null,
  onSelectLocation,
  onSelectFacility,
  onOpenSmartParking,
  onExploreZone,
  onReserve
}) {
  const gpsMarkerIcon = useMemo(
    () => createLiveLocationIcon(userPosition?.heading ?? null),
    [userPosition?.heading]
  )
  const destinationIcon = useMemo(() => createDestinationIcon(), [])
  const manualStartIcon = useMemo(() => createManualStartIcon(), [])

  const hasValidGps =
    userPosition &&
    Number.isFinite(userPosition.latitude) &&
    Number.isFinite(userPosition.longitude)

  const hasManualStart =
    manualStartPoint &&
    Number.isFinite(manualStartPoint.latitude) &&
    Number.isFinite(manualStartPoint.longitude)

  const hasDestination =
    destinationPoint &&
    Number.isFinite(destinationPoint.latitude) &&
    Number.isFinite(destinationPoint.longitude)

  const showNeutralOverlay =
    (!locations || locations.length === 0) &&
    (!discoveredFacilities || discoveredFacilities.length === 0) &&
    !hasValidGps &&
    !hasManualStart &&
    !hasDestination

  const initialCenter = hasDestination
    ? [destinationPoint.latitude, destinationPoint.longitude]
    : hasValidGps
      ? [userPosition.latitude, userPosition.longitude]
      : hasManualStart
        ? [manualStartPoint.latitude, manualStartPoint.longitude]
        : locations && locations.length > 0
          ? DEFAULT_CENTER
          : NEUTRAL_MAP_CENTER

  const initialZoom =
    hasDestination || hasValidGps || hasManualStart || (locations && locations.length > 0)
      ? 14
      : 2

  const selectedLocation =
    selectedLocationId !== null && selectedLocationId !== undefined
      ? locations.find((loc) => String(loc.id) === String(selectedLocationId))
      : null

  return (
    <div
      className="parking-map"
      style={{ position: 'relative', ...(height ? { height } : {}) }}
    >
      {showNeutralOverlay && (
        <div
          role="status"
          style={{
            position: 'absolute',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 600,
            background: 'rgba(15, 23, 42, 0.88)',
            color: '#ffffff',
            padding: '8px 16px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 700,
            pointerEvents: 'none',
            whiteSpace: 'nowrap'
          }}
        >
          Waiting for your location — share GPS or enter a starting location / destination
        </div>
      )}
      <MapContainer
        center={initialCenter}
        zoom={initialZoom}
        scrollWheelZoom={true}
        className="leaflet-map"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapUpdater
          locations={locations}
          selectedLocationId={selectedLocationId}
          detailZoom={detailZoom}
          userPosition={userPosition}
          recenterTrigger={recenterTrigger}
          destinationPoint={destinationPoint}
          manualStartPoint={manualStartPoint}
          discoveredFacilities={discoveredFacilities}
          fitTrigger={fitTrigger}
          onMapViewChange={onMapViewChange}
        />

        {/* Simulated parking boundaries */}
        {locations.map((location) => {
          if (!Array.isArray(location.boundary) || location.boundary.length < 3) {
            return null
          }
          const isSelected =
            selectedLocation && String(selectedLocation.id) === String(location.id)
          if (!showFacilityOverlays && !isSelected) return null

          const color = getMarkerColor(location)
          return (
            <Polygon
              key={`poly-${location.id}`}
              positions={location.boundary}
              pathOptions={{
                color: isSelected ? '#2563eb' : color,
                weight: isSelected ? 3 : 1.5,
                dashArray: '6 4',
                fillColor: color,
                fillOpacity: isSelected ? 0.2 : 0.08
              }}
              eventHandlers={{
                click: () => onSelectLocation?.(location)
              }}
            >
              <Tooltip sticky>
                {location.name} boundary ({location.isDemoLocation !== false ? 'simulated demo area' : 'zone area'})
              </Tooltip>
            </Polygon>
          )
        })}

        {/* Entrance and Exit markers for selected location (or when overlays enabled) */}
        {showFacilityOverlays && selectedLocation && (
          <>
            {selectedLocation.entrancePoint && (
              <CircleMarker
                center={[
                  selectedLocation.entrancePoint.lat,
                  selectedLocation.entrancePoint.lng
                ]}
                radius={8}
                pathOptions={{
                  color: '#ffffff',
                  weight: 2,
                  fillColor: '#16a34a',
                  fillOpacity: 1
                }}
              >
                <Tooltip permanent direction="top" offset={[0, -8]}>
                  Entry: {selectedLocation.entrancePoint.name}
                </Tooltip>
              </CircleMarker>
            )}

            {(selectedLocation.exits || []).map((exit) =>
              Number.isFinite(Number(exit.lat)) &&
              Number.isFinite(Number(exit.lng)) ? (
                <CircleMarker
                  key={`exit-${exit.id}`}
                  center={[exit.lat, exit.lng]}
                  radius={7}
                  pathOptions={{
                    color: '#ffffff',
                    weight: 2,
                    fillColor: exit.status === 'blocked' ? '#b91c1c' : '#2563eb',
                    fillOpacity: 1
                  }}
                >
                  <Tooltip direction="right" offset={[6, 0]}>
                    Exit: {exit.name} (
                    {exit.status === 'blocked'
                      ? 'BLOCKED'
                      : `${exit.congestionLevel} traffic`}
                    )
                  </Tooltip>
                </CircleMarker>
              ) : null
            )}

            {selectedLocation.emergencyAssemblyPoint && (
              <CircleMarker
                center={[
                  selectedLocation.emergencyAssemblyPoint.lat,
                  selectedLocation.emergencyAssemblyPoint.lng
                ]}
                radius={7}
                pathOptions={{
                  color: '#ffffff',
                  weight: 2,
                  fillColor: '#0284c7',
                  fillOpacity: 0.95
                }}
              >
                <Tooltip direction="top" offset={[0, -6]}>
                  Assembly Point: {selectedLocation.emergencyAssemblyPoint.name}
                </Tooltip>
              </CircleMarker>
            )}
          </>
        )}

        {/* Color-coded road-segment traffic lines (Part 4) */}
        {showTrafficOverlay &&
          trafficSegments.map((seg) =>
            Array.isArray(seg.coordinates) && seg.coordinates.length >= 2 ? (
              <Polyline
                key={`traffic-${seg.id}`}
                positions={seg.coordinates}
                pathOptions={{
                  color: seg.color || '#d97706',
                  weight: seg.congestionLevel === 'severe' ? 7 : 5,
                  opacity: 0.88
                }}
              >
                <Tooltip sticky>
                  {seg.roadName} ({seg.direction}) — {seg.congestionLabel} (~+
                  {seg.delayMinutes} min delay)
                </Tooltip>
              </Polyline>
            ) : null
          )}

        {/* Nearby landmarks */}
        {landmarks.map((lm) => (
          <CircleMarker
            key={`lm-${lm.id}`}
            center={[lm.lat, lm.lng]}
            radius={7}
            pathOptions={{
              color: '#7c3aed',
              weight: 2,
              fillColor: '#a855f7',
              fillOpacity: 0.85
            }}
          >
            <Tooltip direction="top" offset={[0, -6]}>
              {lm.name} · {lm.type}
            </Tooltip>
          </CircleMarker>
        ))}

        {/* Route line to selected parking entrance */}
        {Array.isArray(routePolyline) && routePolyline.length >= 2 && (
          <Polyline
            positions={routePolyline}
            pathOptions={{
              color: '#2563eb',
              weight: 4,
              dashArray: '8 6',
              opacity: 0.9
            }}
          />
        )}

        {/* Universal Leg A: Driving route from Starting Location -> Selected Facility */}
        {Array.isArray(drivingRoutePolyline) && drivingRoutePolyline.length >= 2 && (
          <Polyline
            key="universal-driving-route"
            positions={drivingRoutePolyline}
            pathOptions={{
              color: '#2563eb',
              weight: 5,
              opacity: 0.9
            }}
          >
            <Tooltip sticky>Driving route to selected parking facility</Tooltip>
          </Polyline>
        )}

        {/* Universal Leg B: Walking route from Selected Facility -> Destination */}
        {Array.isArray(walkingRoutePolyline) && walkingRoutePolyline.length >= 2 && (
          <Polyline
            key="universal-walking-route"
            positions={walkingRoutePolyline}
            pathOptions={{
              color: '#0d9488',
              weight: 4,
              dashArray: '6 5',
              opacity: 0.95
            }}
          >
            <Tooltip sticky>Walking path from parking to destination</Tooltip>
          </Polyline>
        )}

        {/* Universal Destination Marker */}
        {hasDestination && (
          <Marker
            key="universal-destination-marker"
            position={[destinationPoint.latitude, destinationPoint.longitude]}
            icon={destinationIcon}
            zIndexOffset={900}
          >
            <Tooltip permanent direction="top" offset={[0, -14]}>
              🎯 {destinationPoint.name}
            </Tooltip>
            <Popup>
              <div className="map-popup">
                <div className="map-popup-header">
                  <h3>{destinationPoint.name}</h3>
                  <span className="status available">Destination</span>
                </div>
                <p className="map-popup-address">
                  {destinationPoint.displayName || `${destinationPoint.latitude.toFixed(5)}, ${destinationPoint.longitude.toFixed(5)}`}
                </p>
                <small className="map-demo-note">
                  Geocoded via {destinationPoint.source}
                </small>
              </div>
            </Popup>
          </Marker>
        )}

        {/* Manual Starting Location Marker (when entered instead of live GPS) */}
        {manualStartPoint &&
          Number.isFinite(manualStartPoint.latitude) &&
          Number.isFinite(manualStartPoint.longitude) && (
            <Marker
              key="universal-manual-start"
              position={[manualStartPoint.latitude, manualStartPoint.longitude]}
              icon={manualStartIcon}
              zIndexOffset={850}
            >
              <Tooltip direction="top" offset={[0, -12]}>
                Start: {manualStartPoint.name}
              </Tooltip>
            </Marker>
          )}

        {/* Universal Discovered Parking Facilities Markers */}
        {discoveredFacilities.map((facility) => {
          const isSelected =
            selectedFacilityId !== null &&
            String(selectedFacilityId) === String(facility.id)
          const color = facility.isSimulated
            ? '#7c3aed'
            : facility.availabilityStatus === 'verified'
              ? '#16a34a'
              : facility.availabilityStatus === 'full' ||
                  facility.availabilityStatus === 'out_of_service'
                ? '#dc2626'
                : '#475569'

          return (
            <CircleMarker
              key={`univ-${facility.id}`}
              center={[facility.latitude, facility.longitude]}
              radius={isSelected ? 13 : 9}
              pathOptions={{
                color: isSelected ? '#eab308' : '#ffffff',
                weight: isSelected ? 4 : 2,
                fillColor: color,
                fillOpacity: 0.92
              }}
              eventHandlers={{
                click: () => onSelectFacility?.(facility)
              }}
            >
              <Tooltip direction="top" offset={[0, -8]}>
                {facility.name} · {facility.destinationDistanceText} ·{' '}
                {facility.availabilityLabel}
              </Tooltip>
              <Popup>
                <div className="map-popup">
                  <div className="map-popup-header">
                    <h3>{facility.name}</h3>
                    <span className="status limited">
                      {facility.isSimulated ? 'Simulated Demo' : facility.dataSource}
                    </span>
                  </div>
                  <p className="map-popup-address">{facility.address}</p>
                  <div className="map-popup-stats">
                    <span>
                      <strong>{facility.destinationDistanceText}</strong> to dest
                    </span>
                    <span>
                      <strong>{facility.availabilityLabel}</strong>
                    </span>
                    <span>
                      Fee: <strong>{facility.feeInfo}</strong>
                    </span>
                    <span>
                      Walk: <strong>~{facility.walkingMinutes || '—'} min</strong>
                    </span>
                  </div>
                  {onSelectFacility && (
                    <button
                      type="button"
                      className="map-btn-primary"
                      onClick={() => onSelectFacility(facility)}
                    >
                      Route Here &amp; Walk →
                    </button>
                  )}
                </div>
              </Popup>
            </CircleMarker>
          )
        })}

        {/* Live Device GPS Movement Trail (optional) */}
        {showUserTrail &&
          Array.isArray(userTrail) &&
          userTrail.length >= 2 && (
            <Polyline
              key="live-gps-trail"
              positions={userTrail}
              pathOptions={{
                color: '#0ea5e9',
                weight: 4,
                opacity: 0.85
              }}
            />
          )}

        {/* Single Keyed Live Device GPS Marker + Accuracy Circle (Strict [lat, lng] order) */}
        {hasValidGps && (
          <>
            <Circle
              key="live-device-gps-accuracy"
              center={[userPosition.latitude, userPosition.longitude]}
              radius={Math.max(8, userPosition.accuracy || 15)}
              pathOptions={{
                color: '#2563eb',
                weight: 1,
                fillColor: '#3b82f6',
                fillOpacity: 0.14
              }}
            />
            <Marker
              key="live-device-gps-marker"
              position={[userPosition.latitude, userPosition.longitude]}
              icon={gpsMarkerIcon}
              zIndexOffset={1000}
            >
              <Tooltip permanent direction="top" offset={[0, -14]}>
                Your live GPS (±{userPosition.accuracy}m)
              </Tooltip>
              <Popup>
                <div className="map-popup">
                  <div className="map-popup-header">
                    <h3>Your Device Location</h3>
                    <span className="status available">Browser GPS</span>
                  </div>
                  <p className="map-popup-address">
                    Lat: <strong>{userPosition.latitude.toFixed(6)}</strong> · Lng:{' '}
                    <strong>{userPosition.longitude.toFixed(6)}</strong>
                  </p>
                  <p className="map-popup-address">
                    Accuracy: <strong>±{userPosition.accuracy}m</strong>
                    {Number.isFinite(userPosition.heading)
                      ? ` · Heading: ${userPosition.heading}°`
                      : ''}
                  </p>
                  <p className="map-popup-address">
                    Updated:{' '}
                    {userPosition.timestamp
                      ? new Date(userPosition.timestamp).toLocaleTimeString()
                      : 'Just now'}
                  </p>
                  <small className="map-demo-note">
                    Phone browser GPS (approx. vehicle position only when phone is inside vehicle).
                  </small>
                </div>
              </Popup>
            </Marker>
          </>
        )}

        {/* Zone center markers */}
        {locations.map((location) => {
          const metrics = getZoneMetrics(location)
          const status = getZoneStatus(location)
          const isSelected =
            selectedLocationId !== null &&
            String(selectedLocationId) === String(location.id)
          const markerColor = getMarkerColor(location)
          const canReserve =
            metrics.availableSlots > 0 &&
            status !== 'Blocked' &&
            status !== 'Maintenance'
          const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${location.lat},${location.lng}`)}`

          return (
            <CircleMarker
              key={location.id}
              center={[location.lat, location.lng]}
              radius={isSelected ? 15 : 12}
              pathOptions={{
                color: isSelected ? '#eab308' : markerColor,
                weight: isSelected ? 4 : 2,
                fillColor: markerColor,
                fillOpacity: isSelected ? 0.95 : 0.82
              }}
              eventHandlers={{
                click: () => {
                  if (onSelectLocation) onSelectLocation(location)
                }
              }}
            >
              <Popup>
                <div className="map-popup">
                  <div className="map-popup-header">
                    <h3>{location.name}</h3>
                    <span className={`status ${status.toLowerCase()}`}>
                      {status}
                    </span>
                  </div>
                  <p className="map-popup-address">{location.address}</p>

                  <div className="map-popup-stats">
                    <span>
                      <strong>{metrics.availableSlots}</strong> available
                    </span>
                    <span>
                      <strong>{metrics.occupiedSlots}</strong> occupied
                    </span>
                    <span>
                      <strong>{metrics.reservedSlots}</strong> reserved
                    </span>
                    <span>
                      <strong>{location.congestionLevel || 'Moderate'}</strong>{' '}
                      traffic
                    </span>
                  </div>

                  <div className="map-popup-tags">
                    {location.accessible && (
                      <span className="map-tag">♿ Accessible (demo)</span>
                    )}
                    {location.familyDropOff && (
                      <span className="map-tag">Family drop-off</span>
                    )}
                  </div>

                  <div className="map-popup-actions">
                    {onExploreZone && (
                      <button
                        type="button"
                        className="map-btn-secondary"
                        onClick={() => onExploreZone(location)}
                      >
                        Inspect Area
                      </button>
                    )}
                    {onOpenSmartParking && (
                      <button
                        type="button"
                        className="map-btn-secondary"
                        onClick={() => onOpenSmartParking(location)}
                      >
                        Bay View
                      </button>
                    )}
                    {onReserve && (
                      <button
                        type="button"
                        className="map-btn-primary"
                        disabled={status === 'Blocked' || status === 'Maintenance'}
                        onClick={() => onReserve(location)}
                      >
                        {canReserve ? 'Reserve' : 'Waitlist'}
                      </button>
                    )}
                  </div>

                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="map-directions-link"
                  >
                    Open coordinates in Google Maps ↗
                  </a>

                  <small className="map-demo-note">
                    {location.isDemoLocation !== false
                      ? 'Simulated demo location & availability (not verified).'
                      : 'Availability updated from configured backend.'}
                  </small>
                </div>
              </Popup>
            </CircleMarker>
          )
        })}
      </MapContainer>
    </div>
  )
}

export default ParkingMap
