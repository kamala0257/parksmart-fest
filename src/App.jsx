
import { useState, useEffect } from 'react'
import './App.css'
import ParkingMap from './components/map/ParkingMap'
import 'leaflet/dist/leaflet.css'
import AdminPanel from './features/admin/AdminPanel'
import FindParking from './features/recommendations/FindParking'
import ReservationPanel from './features/reservations/ReservationPanel'
import SmartParkingView from './features/parking/SmartParkingView'
import {
  loadParkingLocations,
  saveParkingLocations
} from './services/storageService'

function App() {
  const [search, setSearch] = useState('')
  const [locations, setLocations] = useState(loadParkingLocations)
  const [showAdmin, setShowAdmin] = useState(false)
  const [currentPage, setCurrentPage] = useState('dashboard')
  const [selectedLocation, setSelectedLocation] = useState(null)
  const [smartParkingLocation, setSmartParkingLocation] = useState(null)

  const [reservations, setReservations] = useState(() => {
    try {
      const saved = localStorage.getItem('parksmart-reservations')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    saveParkingLocations(locations)
  }, [locations])

  useEffect(() => {
    localStorage.setItem(
      'parksmart-reservations',
      JSON.stringify(reservations)
    )
  }, [reservations])

  const filteredLocations = locations.filter((location) =>
    `${location.name} ${location.address}`
      .toLowerCase()
      .includes(search.toLowerCase())
  )

  const totalSlots = locations.reduce(
    (sum, location) => sum + location.totalSlots, 0
  )

  const occupiedSlots = locations.reduce(
    (sum, location) => sum + location.occupiedSlots, 0
  )

  const availableSlots = totalSlots - occupiedSlots

  const getStatus = (location) => {
    const freePercentage =
      ((location.totalSlots - location.occupiedSlots) /
        location.totalSlots) * 100

    if (freePercentage >= 40) return 'Available'
    if (freePercentage >= 15) return 'Limited'
    return 'Full'
  }

  
const handleReservation = (booking) => {
  const currentLocation = locations.find(
    (location) => location.id === booking.locationId
  )

  if (!currentLocation) {
    alert('Parking location not found.')
    return false
  }

  const reservedSlotIds = currentLocation.reservedSlotIds || []

  const available =
    currentLocation.totalSlots - currentLocation.occupiedSlots

  if (available <= 0) {
    alert('Sorry, this parking zone is full.')
    return false
  }

  if (
    booking.slotId &&
    reservedSlotIds.includes(booking.slotId)
  ) {
    alert('Sorry, this parking slot has already been reserved.')
    return false
  }

  setLocations((previousLocations) =>
    previousLocations.map((location) =>
      location.id === booking.locationId
        ? {
            ...location,
            occupiedSlots: location.occupiedSlots + 1,
            reservedSlotIds: booking.slotId
              ? [...(location.reservedSlotIds || []), booking.slotId]
              : location.reservedSlotIds || []
          }
        : location
    )
  )

  setReservations((previousReservations) => [
    booking,
    ...previousReservations
  ])

  return true
}


  if (showAdmin) {
    return (
      <AdminPanel
        locations={locations}
        onUpdate={setLocations}
        onBack={() => setShowAdmin(false)}
      />
    )
  }

  if (currentPage === 'reservation') {
    return (
      <ReservationPanel
        location={selectedLocation}
        onBack={() => setCurrentPage('find')}
        onConfirm={handleReservation}
      />
    )
  }

  if (currentPage === 'find') {
    return (
      <FindParking
        locations={locations}
        onBack={() => setCurrentPage('dashboard')}
        onReserve={(location) => {
          setSelectedLocation(location)
          setCurrentPage('reservation')
        }}
      />
    )
  }

  if (currentPage === 'smartParking') {
    return (
      <SmartParkingView
        location={smartParkingLocation}
        onBack={() => {
          setCurrentPage('dashboard')
          setSmartParkingLocation(null)
        }}
        onReserve={(slot) => {
          setSelectedLocation({
            ...smartParkingLocation,
            selectedSlot: slot.id
          })
          setCurrentPage('reservation')
        }}
      />
    )
  }

  return (
    <div className="app">
      <header className="navbar">
        <div className="brand">
          <span className="brand-icon">🅿️</span>
          <span>ParkSmart <strong>Fest</strong></span>
        </div>

        <nav>
          <a href="#dashboard">Dashboard</a>
          <a href="#parking">Parking Areas</a>
          <a href="#about">About</a>
        </nav>

        <div className="navbar-actions">
          <button
            className="find-parking-nav-button"
            onClick={() => setCurrentPage('find')}
          >
            Find My Parking
          </button>

          <button
            className="admin-button"
            onClick={() => setShowAdmin(true)}
          >
            Admin Panel
          </button>
          <button
            className="smart-parking-open-button"
            onClick={() => {
              setSmartParkingLocation(locations[0])
              setCurrentPage('smartParking')
            }}
          >
            <span>🅿️</span>
            Smart Parking
            <span>→</span>
          </button>
        </div>
      </header>

      <main>
        <section className="hero-section" id="dashboard">
          <div className="hero-content">
            <span className="eyebrow">🎄 SMART FESTIVAL PARKING</span>

            <h1>Find Your Parking Spot. Enjoy the Festival.</h1>

            <p>
              Discover available parking spaces, avoid traffic congestion
              and enjoy a stress-free festive experience.
            </p>

            <button
              className="hero-button"
              onClick={() => setCurrentPage('find')}
            >
              Find My Parking →
            </button>
          </div>

          <div className="hero-visual">
            <div className="parking-illustration">🚗</div>
            <span className="floating-icon">🎄</span>
            <span className="floating-icon second">✨</span>
          </div>
        </section>

        <section className="stats-section">
          <div className="stat-card">
            <span>Total Parking Slots</span>
            <h2>{totalSlots}</h2>
          </div>

          <div className="stat-card">
            <span>Available Slots</span>
            <h2 className="green-text">{availableSlots}</h2>
          </div>

          <div className="stat-card">
            <span>Occupied Slots</span>
            <h2 className="orange-text">{occupiedSlots}</h2>
          </div>

          <div className="stat-card">
            <span>Parking Locations</span>
            <h2>{locations.length}</h2>
          </div>
        </section>

        <section className="parking-section" id="parking">
          <div className="section-heading">
            <div>
              <span className="eyebrow">PARKING LOCATIONS</span>
              <h2>Find Your Perfect Parking Spot</h2>
              <p>Check parking availability around the festival area.</p>
            </div>

            <input
              type="text"
              placeholder="Search parking locations..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <div className="parking-grid">
            {filteredLocations.map((location) => {
              const available =
                location.totalSlots - location.occupiedSlots

              const status = getStatus(location)

              return (
                <article className="parking-card" key={location.id}>
                  <div className="card-top">
                    <span className="parking-icon">🅿️</span>
                    <span className={`status ${status.toLowerCase()}`}>
                      {status}
                    </span>
                  </div>

                  <h3>{location.name}</h3>
                  <p className="address">📍 {location.address}</p>

                  <div className="parking-details">
                    <div>
                      <span>Total Slots</span>
                      <strong>{location.totalSlots}</strong>
                    </div>

                    <div>
                      <span>Available</span>
                      <strong className="green-text">{available}</strong>
                    </div>

                    <div>
                      <span>Distance</span>
                      <strong>{location.distance}</strong>
                    </div>
                  </div>

                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{
                        width: `${(location.occupiedSlots /
                            location.totalSlots) * 100
                          }%`
                      }}
                    />
                  </div>

                  <p className="occupancy">
                    {location.occupiedSlots} slots occupied
                  </p>
                </article>
              )
            })}
          </div>

          {filteredLocations.length === 0 && (
            <p className="empty-message">
              No parking locations found.
            </p>
          )}
        </section>

        <section className="map-section">
          <div className="section-heading">
            <div>
              <span className="eyebrow">PARKING MAP</span>
              <h2>Explore Parking Locations</h2>
              <p>Find parking zones around the festival area.</p>
            </div>
          </div>

          <div className="map-legend">
            <span>🟢 Available</span>
            <span>🟡 Limited</span>
            <span>🔴 Almost Full / Full</span>
          </div>

          <ParkingMap locations={filteredLocations} />
        </section>
      </main>

      <footer id="about">
        <h3>🅿️ ParkSmart Fest</h3>
        <p>Smarter Parking. Happier Festivals.</p>
        <p>Demo project | Parking availability uses simulated data.</p>
      </footer>
    </div>
  )
}

export default App
