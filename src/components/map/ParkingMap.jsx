import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Polygon,
  Polyline,
  Popup,
  Tooltip,
  useMap
} from 'react-leaflet'
import { useEffect } from 'react'
import { getZoneMetrics, getZoneStatus } from '../../utils/parkingMetrics'

const DEFAULT_CENTER = [17.6915, 83.003]

function MapUpdater({ locations, selectedLocationId, detailZoom = 16 }) {
  const map = useMap()

  useEffect(() => {
    if (!locations || locations.length === 0) return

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
  }, [locations, selectedLocationId, detailZoom, map])

  return null
}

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
  userPosition = null,
  routePolyline = null,
  showFacilityOverlays = false,
  detailZoom = 16,
  height = null,
  onSelectLocation,
  onOpenSmartParking,
  onExploreZone,
  onReserve
}) {
  if (!locations || locations.length === 0) {
    return (
      <div className="parking-map parking-map-empty">
        <p>No parking locations match the current filters.</p>
      </div>
    )
  }

  const selectedLocation =
    selectedLocationId !== null && selectedLocationId !== undefined
      ? locations.find((loc) => String(loc.id) === String(selectedLocationId))
      : null

  return (
    <div
      className="parking-map"
      style={height ? { height } : undefined}
    >
      <MapContainer
        center={DEFAULT_CENTER}
        zoom={14}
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
          </>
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

        {/* User device GPS location marker */}
        {userPosition &&
          Number.isFinite(userPosition.latitude) &&
          Number.isFinite(userPosition.longitude) && (
            <CircleMarker
              center={[userPosition.latitude, userPosition.longitude]}
              radius={9}
              pathOptions={{
                color: '#ffffff',
                weight: 3,
                fillColor: '#0ea5e9',
                fillOpacity: 1
              }}
            >
              <Tooltip permanent direction="top" offset={[0, -8]}>
                Your device GPS (~{userPosition.accuracy}m)
              </Tooltip>
            </CircleMarker>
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
