
import { useEffect, useMemo, useRef, useState } from 'react'
import './SmartParkingView.css'

function SmartParkingView({ location, onBack, onReserve }) {
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [navigating, setNavigating] = useState(false)
  const [progress, setProgress] = useState(0)
  const [arrived, setArrived] = useState(false)

  const [gpsEnabled, setGpsEnabled] = useState(false)
  const [gpsPosition, setGpsPosition] = useState(null)
  const [gpsError, setGpsError] = useState('')

  const watchId = useRef(null)

  const slots = useMemo(() => {
    if (!location) return []

    const reservedSlotIds = location.reservedSlotIds || []
    const totalVisualSlots = 24

    const baselineOccupied = Math.max(
      0,
      location.occupiedSlots - reservedSlotIds.length
    )

    const occupiedCount = Math.round(
      (location.totalSlots > 0
        ? baselineOccupied / location.totalSlots
        : 0) * totalVisualSlots
    )

    return Array.from({ length: totalVisualSlots }, (_, index) => {
      const id = `A${String(index + 1).padStart(2, '0')}`

      const occupied =
        reservedSlotIds.includes(id) || index < occupiedCount

      return {
        id,
        status: occupied ? 'occupied' : 'available',
        index
      }
    })
  }, [location])

  const selectedIndex = slots.findIndex(
    slot => slot.id === selectedSlot
  )

  const targetX = selectedIndex >= 0
    ? 8.33 + (selectedIndex % 6) * 16.67
    : 50

  const targetY = selectedIndex >= 0
    ? 18 + Math.floor(selectedIndex / 6) * 19
    : 96

  const estimatedDistance = selectedIndex >= 0
    ? Math.round(
        35 +
        Math.floor(selectedIndex / 6) * 12 +
        (selectedIndex % 6) * 4
      )
    : 0

  const remainingDistance = Math.ceil(
    estimatedDistance * (1 - progress / 100)
  )

  useEffect(() => {
    if (!navigating) return

    const interval = setInterval(() => {
      setProgress(previous => {
        const next = Math.min(previous + 2, 100)

        if (next === 100) {
          clearInterval(interval)
          setArrived(true)
          setNavigating(false)
        }

        return next
      })
    }, 100)

    return () => clearInterval(interval)
  }, [navigating])

  useEffect(() => {
    return () => {
      if (
        watchId.current !== null &&
        navigator.geolocation
      ) {
        navigator.geolocation.clearWatch(watchId.current)
      }
    }
  }, [])

  if (!location) {
    return (
      <div className="smart-parking-page">
        <h2>Parking zone not found.</h2>
        <button onClick={onBack}>Go Back</button>
      </div>
    )
  }

  const startGpsTracking = () => {
    if (!navigator.geolocation) {
      setGpsError('GPS is not supported by this browser.')
      return
    }

    setGpsError('')

    watchId.current = navigator.geolocation.watchPosition(
      position => {
        setGpsPosition({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: Math.round(position.coords.accuracy)
        })

        setGpsEnabled(true)
      },
      error => {
        setGpsError(error.message)
        setGpsEnabled(false)
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000
      }
    )
  }

  const stopGpsTracking = () => {
    if (watchId.current !== null) {
      navigator.geolocation.clearWatch(watchId.current)
      watchId.current = null
    }

    setGpsEnabled(false)
    setGpsPosition(null)
  }

  const handleNavigation = () => {
    if (!selectedSlot || navigating) return

    setProgress(0)
    setArrived(false)
    setNavigating(true)
  }

  const handleReserve = () => {
    const slot = slots.find(item => item.id === selectedSlot)

    if (slot?.status === 'available' && onReserve) {
      onReserve(slot)
    }
  }

  const vehicleX =
    50 + (targetX - 50) * progress / 100

  const vehicleY =
    96 + (targetY - 96) * progress / 100

  return (
    <div className="smart-parking-page">

      <button className="smart-back-button" onClick={onBack}>
        ← Back to parking
      </button>

      <header className="smart-parking-header">
        <span>SMART PARKING / VISUAL NAVIGATION</span>
        <h1>{location.name}</h1>
        <p>Select a free parking space and navigate to it.</p>
      </header>

      <div className="smart-parking-summary">
        <div>
          <span>Zone capacity</span>
          <strong>{location.totalSlots}</strong>
        </div>

        <div>
          <span>Occupied</span>
          <strong>{location.occupiedSlots}</strong>
        </div>

        <div>
          <span>Available</span>
          <strong>
            {location.totalSlots - location.occupiedSlots}
          </strong>
        </div>
      </div>

      <section className="parking-visual-card">

        <div className="parking-visual-heading">
          <div>
            <h2>Bird's-eye parking view</h2>
            <p>24 illustrative parking spaces</p>
          </div>

          <span className="demo-label">SIMULATED</span>
        </div>

        <div className="parking-legend">
          <span><i className="legend-available" /> Available</span>
          <span><i className="legend-occupied" /> Occupied</span>
          <span><i className="legend-selected" /> Selected</span>
        </div>

        <div className="parking-lot">

          <div className="parking-slots-grid">
            {slots.map(slot => (
              <button
                key={slot.id}
                className={`parking-slot ${slot.status} ${
                  selectedSlot === slot.id ? 'selected' : ''
                }`}
                disabled={
                  slot.status === 'occupied' || navigating
                }
                onClick={() => {
                  setSelectedSlot(slot.id)
                  setNavigating(false)
                  setProgress(0)
                  setArrived(false)
                }}
              >
                <span className="slot-car">
                  {slot.status === 'occupied' ? '🚙' : 'P'}
                </span>

                <strong>{slot.id}</strong>

                <small>
                  {slot.status === 'occupied' ? 'Occupied' : 'Free'}
                </small>
              </button>
            ))}
          </div>

          <svg
            className="parking-route"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {selectedIndex >= 0 && (
              <line
                x1="50"
                y1="96"
                x2={targetX}
                y2={targetY}
                stroke="#2563eb"
                strokeWidth="0.8"
                strokeDasharray="2 1.5"
              />
            )}
          </svg>

          <div
            className="demo-vehicle moving"
            style={{
              left: `${vehicleX}%`,
              top: `${vehicleY}%`
            }}
          >
            🚗
          </div>

          <div className="parking-entrance">
            ↓ VEHICLE ENTRANCE
          </div>

        </div>

        <div className="parking-selection">

          <div>
            <span>Selected space</span>
            <strong>{selectedSlot || 'No space selected'}</strong>
          </div>

          <div className="parking-actions">
            <button
              className="parking-navigation-button"
              disabled={!selectedSlot || navigating || arrived}
              onClick={handleNavigation}
            >
              {navigating ? 'Navigating...' : 'Start Navigation'}
            </button>

            <button
              className="parking-reserve-button"
              disabled={!selectedSlot || navigating}
              onClick={handleReserve}
            >
              Reserve this space
            </button>
          </div>

          {(navigating || arrived || progress > 0) && (
            <div className="journey-status">

              <div className="journey-distance">
                <span>
                  {arrived ? 'Destination reached' : 'Remaining distance'}
                </span>

                <strong>
                  {arrived
                    ? 'Arrived ✓'
                    : `${remainingDistance} metres`}
                </strong>
              </div>

              <div className="journey-progress">
                <div style={{ width: `${progress}%` }} />
              </div>

              <p>
                {arrived
                  ? `Your demo vehicle has reached ${selectedSlot}.`
                  : `Following the demo route to ${selectedSlot}...`}
              </p>
            </div>
          )}

        </div>
      </section>

      <section className="gps-card">

        <div>
          <h2>My current location</h2>
          <p>Read your phone's actual GPS coordinates.</p>
        </div>

        {!gpsEnabled ? (
          <button onClick={startGpsTracking}>
            Enable phone GPS
          </button>
        ) : (
          <button onClick={stopGpsTracking}>
            Stop GPS
          </button>
        )}

        {gpsPosition && (
          <div className="gps-coordinates">

            <p>
              Latitude:
              <strong>{gpsPosition.latitude.toFixed(6)}</strong>
            </p>

            <p>
              Longitude:
              <strong>{gpsPosition.longitude.toFixed(6)}</strong>
            </p>

            <p>
              Accuracy:
              <strong>
                About {gpsPosition.accuracy} metres
              </strong>
            </p>

            <span className="gps-live-label">
              ● GPS LOCATION ACTIVE
            </span>

            <p className={
              gpsPosition.accuracy <= 20
                ? 'gps-quality-good'
                : gpsPosition.accuracy <= 100
                  ? 'gps-quality-medium'
                  : 'gps-quality-poor'
            }>
              {gpsPosition.accuracy <= 20
                ? 'High GPS accuracy'
                : gpsPosition.accuracy <= 100
                  ? 'Moderate GPS accuracy'
                  : 'Low GPS accuracy — move outdoors for a better signal.'}
            </p>

          </div>
        )}

        {gpsError && (
          <p className="gps-error">{gpsError}</p>
        )}

        <small>
          GPS requires permission and a secure connection. Indoor
          accuracy may be limited. GPS coordinates are not mapped
          to individual parking bays.
        </small>

      </section>

      <section className="camera-placeholder-card">

        <div>
          <h2>Parking camera monitoring</h2>
          <p>Physical parking CCTV is not connected yet.</p>
        </div>

        <div className="camera-demo-screen">
          <span>📹</span>
          <strong>Camera feed unavailable</strong>
          <small>
            Connect an IP camera or CCTV stream to enable live parking
            area monitoring.
          </small>
        </div>

      </section>

      <p className="smart-parking-disclaimer">
        GPS coordinates are read from your device. Vehicle movement,
        journey distance and individual parking spaces are simulated
        demo data. Camera integration is pending.
      </p>

    </div>
  )
}

export default SmartParkingView
