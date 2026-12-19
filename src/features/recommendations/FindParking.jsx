
import { useMemo, useState } from 'react'
import './FindParking.css'

const entrances = [
  'Main Festival Entrance',
  'North Gate',
  'South Gate',
  'Any nearby entrance'
]

const trafficData = {
  1: 'Heavy',
  2: 'Moderate',
  3: 'Low',
  4: 'Heavy'
}

function FindParking({ locations = [], onBack, onReserve }) {
  const [destination, setDestination] = useState(entrances[0])
  const [vehicle, setVehicle] = useState('Car')
  const [maxDistance, setMaxDistance] = useState('2')
  const [accessibleOnly, setAccessibleOnly] = useState(false)
  const [selectedLocation, setSelectedLocation] = useState(null)

  const recommendations = useMemo(() => {
    return locations
      .map((location) => {
        const available = location.totalSlots - location.occupiedSlots
        const traffic = trafficData[location.id] || 'Moderate'

        return {
          ...location,
          available,
          traffic,
          recommendedScore:
            available > 0
              ? (available / location.totalSlots) * 50 +
                (traffic === 'Low' ? 30 : traffic === 'Moderate' ? 15 : 0) -
                Number.parseFloat(location.distance) * 10
              : -100
        }
      })
      .filter((location) => {
        const distance = Number.parseFloat(location.distance)
        return (
          location.available > 0 &&
          distance <= Number(maxDistance) &&
          (!accessibleOnly || location.accessible === true)
        )
      })
      .sort((a, b) => b.recommendedScore - a.recommendedScore)
  }, [locations, maxDistance, accessibleOnly])

  const getTrafficClass = (traffic) => traffic.toLowerCase()

  const handleReserve = (location) => {
    if (onReserve) {
      onReserve(location)
    } else {
      setSelectedLocation(location)
    }
  }

  return (
    <div className="find-parking-page">
      <header className="find-header">
        <button className="find-back-button" onClick={onBack}>
          ← Back to Dashboard
        </button>

        <span className="find-eyebrow">PARKSMART FEST / SMART GUIDE</span>
        <h1>Find Your Perfect Parking Spot</h1>
        <p>
          Tell us where you are going. We'll help you find a suitable
          parking area and avoid congested routes.
        </p>
      </header>

      <section className="parking-search-panel">
        <h2>Where do you want to go?</h2>

        <div className="parking-search-grid">
          <label>
            Festival destination
            <select
              value={destination}
              onChange={(event) => setDestination(event.target.value)}
            >
              {entrances.map((entrance) => (
                <option key={entrance}>{entrance}</option>
              ))}
            </select>
          </label>

          <label>
            Vehicle type
            <select
              value={vehicle}
              onChange={(event) => setVehicle(event.target.value)}
            >
              <option>Car</option>
              <option>Bike</option>
              <option>Other</option>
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
              <option value="5">Any distance</option>
            </select>
          </label>
        </div>

        <label className="accessible-option">
          <input
            type="checkbox"
            checked={accessibleOnly}
            onChange={(event) => setAccessibleOnly(event.target.checked)}
          />
          Show accessible parking only
        </label>

        <p className="vehicle-note">
          Selected vehicle: {vehicle}
        </p>
      </section>

      <section className="crowdflow-banner">
        <div>
          <span className="find-eyebrow">CROWDFLOW ASSISTANCE</span>
          <h2>Don't get stuck in festival traffic.</h2>
          <p>
            Compare demo traffic conditions and discover alternative
            parking locations.
          </p>
        </div>
        <div className="crowdflow-icon">🚦</div>
      </section>

      <section className="recommendation-section">
        <div className="recommendation-heading">
          <div>
            <span className="find-eyebrow">SMART RECOMMENDATIONS</span>
            <h2>Parking zones for your journey</h2>
            <p>Destination: {destination}</p>
          </div>
          <span className="result-count">
            {recommendations.length} zones found
          </span>
        </div>

        <div className="recommendation-grid">
          {recommendations.map((location, index) => (
            <article className="recommendation-card" key={location.id}>
              <div className="recommendation-card-top">
                <span className="recommendation-icon">🅿️</span>
                {index === 0 && (
                  <span className="best-choice">Best match</span>
                )}
              </div>

              <h3>{location.name}</h3>
              <p className="recommendation-address">
                📍 {location.address}
              </p>

              <div className="recommendation-metrics">
                <div>
                  <strong>{location.available}</strong>
                  <span>Available slots</span>
                </div>
                <div>
                  <strong>{location.distance}</strong>
                  <span>Distance</span>
                </div>
              </div>

              <div className="traffic-status">
                <span>Route traffic</span>
                <strong className={getTrafficClass(location.traffic)}>
                  {location.traffic} traffic
                </strong>
              </div>

              {location.traffic === 'Heavy' && (
                <p className="traffic-warning">
                  ⚠️ Heavy traffic reported in this demo route.
                  Consider another parking zone.
                </p>
              )}

              <button
                className="recommendation-button"
                onClick={() => handleReserve(location)}
              >
                View details & reserve →
              </button>
            </article>
          ))}
        </div>

        {recommendations.length === 0 && (
          <div className="no-recommendations">
            <h3>No matching parking zones found.</h3>
            <p>
              Try increasing your walking distance or disabling the
              accessible parking filter.
            </p>
          </div>
        )}
      </section>

      {selectedLocation && (
        <div className="reservation-preview">
          <h3>Selected parking zone</h3>
          <p>{selectedLocation.name}</p>
          <p>{selectedLocation.available} demo slots available</p>
          <button onClick={() => setSelectedLocation(null)}>
            Close
          </button>
        </div>
      )}

      <p className="demo-disclaimer">
        Demo version: Traffic conditions and parking availability are
        simulated. Live traffic and reservation services are not connected.
      </p>
    </div>
  )
}

export default FindParking
