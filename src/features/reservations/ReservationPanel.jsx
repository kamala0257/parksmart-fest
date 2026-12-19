
import { useState } from 'react'
import './ReservationPanel.css'

function getToday() {
  const today = new Date()
  const offset = today.getTimezoneOffset()
  return new Date(today.getTime() - offset * 60000)
    .toISOString()
    .split('T')[0]
}

function ReservationPanel({ location, onBack, onConfirm }) {
  const [visitorName, setVisitorName] = useState('')
  const [vehicleNumber, setVehicleNumber] = useState('')
  const [vehicleType, setVehicleType] = useState('Car')
  const [arrivalDate, setArrivalDate] = useState(getToday())
  const [arrivalTime, setArrivalTime] = useState('10:00')
  const [confirmedBooking, setConfirmedBooking] = useState(null)
  const [error, setError] = useState('')

  if (!location) {
    return (
      <div className="reservation-page">
        <h2>Parking zone not found.</h2>
        <button onClick={onBack}>Go Back</button>
      </div>
    )
  }

  const available =
    location.available ??
    (location.totalSlots - location.occupiedSlots)

  const traffic = location.traffic || 'Moderate'

  const handleSubmit = (event) => {
    event.preventDefault()
    setError('')

    if (available <= 0) {
      setError('Sorry, this parking zone is full.')
      return
    }

    if (!visitorName.trim() || !vehicleNumber.trim()) {
      setError('Please complete all required fields.')
      return
    }

    if (arrivalDate < getToday()) {
      setError('Please select today or a future date.')
      return
    }

    const booking = {
      bookingId: `PSF-${Date.now()}`,
      visitorName: visitorName.trim(),
      vehicleNumber: vehicleNumber.trim().toUpperCase(),
      vehicleType,
      arrivalDate,
      arrivalTime,
      locationId: location.id,
      locationName: location.name,
      locationAddress: location.address,
      slotId: location.selectedSlot || null,
      status: 'Confirmed',
      createdAt: new Date().toISOString()
    }

    const result = onConfirm ? onConfirm(booking) : true

if (result === false) {
  setError('Reservation could not be completed. Please try again.')
  return
}

    setConfirmedBooking(booking)
  }

  if (confirmedBooking) {
    return (
      <div className="reservation-page">
        <div className="booking-success">
          <div className="success-icon">✓</div>
          <span className="reservation-eyebrow">SMARTRESERVE</span>
          <h1>Reservation Confirmed!</h1>
          <p>Your demo parking reservation has been created.</p>

          <div className="booking-ticket">
            <h2>Booking Summary</h2>

            <div className="booking-id">
              <span>Booking ID</span>
              <strong>{confirmedBooking.bookingId}</strong>
            </div>

            <div className="booking-detail">
              <span>Visitor</span>
              <strong>{confirmedBooking.visitorName}</strong>
            </div>

            <div className="booking-detail">
              <span>Parking zone</span>
              <strong>{confirmedBooking.locationName}</strong>
            </div>
            {confirmedBooking.slotId && (
              <div className="booking-detail">
                <span>Parking slot</span>
                <strong>{confirmedBooking.slotId}</strong>
              </div>
            )}

            <div className="booking-detail">
              <span>Vehicle</span>
              <strong>
                {confirmedBooking.vehicleType} - {confirmedBooking.vehicleNumber}
              </strong>
            </div>

            <div className="booking-detail">
              <span>Arrival date</span>
              <strong>{confirmedBooking.arrivalDate}</strong>
            </div>

            <div className="booking-detail">
              <span>Arrival time</span>
              <strong>{confirmedBooking.arrivalTime}</strong>
            </div>

            <div className="booking-detail">
              <span>Status</span>
              <strong className="confirmed-status">Confirmed</strong>
            </div>
          </div>

          <p className="reservation-note">
            Please arrive during your selected time. This is a demo
            confirmation, not a real parking permit.
          </p>

          <button className="reservation-primary-button" onClick={onBack}>
            Back to Parking
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="reservation-page">
      <button className="reservation-back-button" onClick={onBack}>
        ← Back to parking recommendations
      </button>

      <header className="reservation-header">
        <span className="reservation-eyebrow">PARKSMART FEST / SMARTRESERVE</span>
        <h1>Reserve Your Parking Slot</h1>
        <p>Complete your details to reserve a demo parking space.</p>
      </header>

      <div className="reservation-layout">
        <section className="reservation-zone-card">
          <span className="zone-icon">🅿️</span>
          <h2>{location.name}</h2>
          <p>{location.address}</p>
          {location.selectedSlot && (
            <p className="selected-slot-label">
              Selected parking space: <strong>{location.selectedSlot}</strong>
            </p>
          )}

          <div className="zone-information">
            <div>
              <span>Available slots</span>
              <strong className="available-value">{available}</strong>
            </div>

            <div>
              <span>Total slots</span>
              <strong>{location.totalSlots}</strong>
            </div>

            <div>
              <span>Distance</span>
              <strong>{location.distance || 'Not specified'}</strong>
            </div>

            <div>
              <span>Route traffic</span>
              <strong className={`traffic-${traffic.toLowerCase()}`}>
                {traffic}
              </strong>
            </div>
          </div>

          {traffic === 'Heavy' && (
            <p className="reservation-traffic-warning">
              ⚠️ Heavy demo traffic reported. Consider checking an alternative zone.
            </p>
          )}
        </section>

        <section className="reservation-form-card">
          <h2>Visitor Information</h2>
          <p>Enter your details below.</p>

          <form onSubmit={handleSubmit}>
            <label>
              Full name
              <input
                type="text"
                placeholder="Enter your name"
                value={visitorName}
                onChange={(event) => setVisitorName(event.target.value)}
                required
              />
            </label>

            <label>
              Vehicle type
              <select
                value={vehicleType}
                onChange={(event) => setVehicleType(event.target.value)}
              >
                <option>Car</option>
                <option>Bike</option>
                <option>Scooter</option>
                <option>Other</option>
              </select>
            </label>

            <label>
              Vehicle registration number
              <input
                type="text"
                placeholder="Example: AP05AB1234"
                value={vehicleNumber}
                onChange={(event) => setVehicleNumber(event.target.value)}
                required
              />
            </label>

            <label>
              Arrival date
              <input
                type="date"
                min={getToday()}
                value={arrivalDate}
                onChange={(event) => setArrivalDate(event.target.value)}
                required
              />
            </label>

            <label>
              Arrival time
              <select
                value={arrivalTime}
                onChange={(event) => setArrivalTime(event.target.value)}
              >
                <option value="08:00">08:00 AM</option>
                <option value="09:00">09:00 AM</option>
                <option value="10:00">10:00 AM</option>
                <option value="11:00">11:00 AM</option>
                <option value="12:00">12:00 PM</option>
                <option value="13:00">01:00 PM</option>
                <option value="14:00">02:00 PM</option>
                <option value="15:00">03:00 PM</option>
                <option value="16:00">04:00 PM</option>
                <option value="17:00">05:00 PM</option>
                <option value="18:00">06:00 PM</option>
              </select>
            </label>

            {error && (
              <p className="reservation-error">{error}</p>
            )}

            <button
              type="submit"
              className="reservation-primary-button"
              disabled={available <= 0}
            >
              {available > 0 ? 'Confirm Reservation →' : 'Parking Full'}
            </button>
          </form>

          <p className="reservation-disclaimer">
            Demo reservation only. No payment or real parking allocation is performed.
          </p>
        </section>
      </div>
    </div>
  )
}

export default ReservationPanel