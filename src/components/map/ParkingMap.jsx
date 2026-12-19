
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Popup,
  useMap
} from 'react-leaflet'

import { useEffect } from 'react'

function MapUpdater({ locations }) {
  const map = useMap()

  useEffect(() => {
    if (locations.length > 0) {
      const bounds = locations.map(
        location => [location.lat, location.lng]
      )

      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 })
    }
  }, [locations, map])

  return null
}

function getMarkerColor(location) {
  const available = location.totalSlots - location.occupiedSlots
  const percentage = (available / location.totalSlots) * 100

  if (percentage >= 40) return '#15945b'
  if (percentage >= 15) return '#e5a323'
  return '#dc4545'
}

function ParkingMap({ locations }) {
  return (
    <div className="parking-map">
      <MapContainer
        center={[17.6915, 83.003]}
        zoom={14}
        scrollWheelZoom={true}
        className="leaflet-map"
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapUpdater locations={locations} />

        {locations.map(location => {
          const available =
            location.totalSlots - location.occupiedSlots

          return (
            <CircleMarker
              key={location.id}
              center={[location.lat, location.lng]}
              radius={13}
              pathOptions={{
                color: getMarkerColor(location),
                fillColor: getMarkerColor(location),
                fillOpacity: 0.8
              }}
            >
              <Popup>
                <div className="map-popup">
                  <h3>{location.name}</h3>
                  <p>{location.address}</p>
                  <strong>{available} spaces available</strong>
                  <p>
                    {location.occupiedSlots} / {location.totalSlots} occupied
                  </p>
                  <small>Simulated demo availability</small>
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
