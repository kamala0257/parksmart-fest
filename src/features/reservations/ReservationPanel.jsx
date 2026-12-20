import { useEffect, useMemo, useState } from 'react'
import { appConfig, isApiMode } from '../../config/appConfig'
import {
  getCurrentAuthUser,
  signOutCognito,
  subscribeAuthState
} from '../../services/authService'
import { VEHICLE_CATEGORIES } from '../../data/parkingData'
import {
  buildVisualSlots,
  getTodayDateString,
  getZoneMetrics,
  getZoneStatus,
  isArrivalDateTimeValid,
  validateRegistrationNumber
} from '../../utils/parkingMetrics'
import StatusBanner from '../../components/common/StatusBanner'
import CognitoSignInForm from '../../components/common/CognitoSignInForm'
import DataModeBadge from '../../components/common/DataModeBadge'
import QrCodeCard from '../../components/common/QrCodeCard'
import './ReservationPanel.css'

const ARRIVAL_TIMES = [
  { value: '08:00', label: '08:00 AM' },
  { value: '09:00', label: '09:00 AM' },
  { value: '10:00', label: '10:00 AM' },
  { value: '11:00', label: '11:00 AM' },
  { value: '12:00', label: '12:00 PM' },
  { value: '13:00', label: '01:00 PM' },
  { value: '14:00', label: '02:00 PM' },
  { value: '15:00', label: '03:00 PM' },
  { value: '16:00', label: '04:00 PM' },
  { value: '17:00', label: '05:00 PM' },
  { value: '18:00', label: '06:00 PM' },
  { value: '19:00', label: '07:00 PM' },
  { value: '20:00', label: '08:00 PM' },
  { value: '21:00', label: '09:00 PM' }
]

function getDefaultArrivalTime() {
  const now = new Date()
  const nextHour = now.getHours() + 1
  if (nextHour >= 8 && nextHour <= 21) {
    return `${String(nextHour).padStart(2, '0')}:00`
  }
  return '10:00'
}

function ReservationPanel({
  location,
  locations = [],
  waitlist = [],
  onSelectZone,
  onBack,
  onConfirm,
  onJoinWaitlist,
  onViewHistory,
  onOpenSmartParking
}) {
  const apiMode = isApiMode()
  const [authUser, setAuthUser] = useState(null)
  const [authReady, setAuthReady] = useState(!apiMode)
  const [visitorName, setVisitorName] = useState('')
  const [visitorPhone, setVisitorPhone] = useState('')
  const [vehicleNumber, setVehicleNumber] = useState('')
  const [vehicleType, setVehicleType] = useState('Car')
  const [selectedSlotId, setSelectedSlotId] = useState(
    location?.selectedSlot || ''
  )
  const [arrivalDate, setArrivalDate] = useState(getTodayDateString())
  const [arrivalTime, setArrivalTime] = useState(getDefaultArrivalTime())
  const [accessibilityRequested, setAccessibilityRequested] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmedBooking, setConfirmedBooking] = useState(null)
  const [waitlistEntry, setWaitlistEntry] = useState(null)
  const [error, setError] = useState('')

  const liveLocation = useMemo(() => {
    if (!location) return null
    const match = locations.find(
      (item) => String(item.id) === String(location.id)
    )
    return match ? { ...match, selectedSlot: location.selectedSlot } : location
  }, [location, locations])

  const slots = useMemo(
    () => buildVisualSlots(liveLocation),
    [liveLocation]
  )

  const availableSlotsList = useMemo(
    () => slots.filter((slot) => slot.status === 'available'),
    [slots]
  )

  useEffect(() => {
    if (!apiMode) return undefined
    let active = true
    getCurrentAuthUser()
      .then((user) => {
        if (active) setAuthUser(user)
      })
      .finally(() => {
        if (active) setAuthReady(true)
      })
    const unsubscribe = subscribeAuthState((event) => {
      if (!active) return
      if (event.reason === 'signed_in' && event.user) {
        setAuthUser(event.user)
      } else if (event.reason === 'signed_out' || event.reason === 'expired') {
        setAuthUser(null)
      }
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [apiMode])

  // Clear stale slot selection if slot becomes unavailable
  useEffect(() => {
    if (
      selectedSlotId &&
      !availableSlotsList.some((slot) => slot.id === selectedSlotId)
    ) {
      setSelectedSlotId('')
    }
  }, [availableSlotsList, selectedSlotId])

  if (!liveLocation) {
    return (
      <div className="reservation-page">
        <button
          type="button"
          className="reservation-back-button"
          onClick={onBack}
        >
          ← Back
        </button>
        <div className="reservation-form-card">
          <h2>Parking zone not found.</h2>
          <p>Select a parking zone from the dashboard or recommendations.</p>
        </div>
      </div>
    )
  }

  const metrics = getZoneMetrics(liveLocation)
  const zoneStatus = getZoneStatus(liveLocation)
  const traffic = liveLocation.congestionLevel || location?.traffic || 'Moderate'
  const zoneBlocked =
    zoneStatus === 'Blocked' || zoneStatus === 'Maintenance'
  const zoneFull = !zoneBlocked && metrics.availableSlots <= 0
  const zoneUnavailable = zoneBlocked || zoneFull

  const activeZoneWaitlistCount = waitlist.filter(
    (item) =>
      String(item.locationId) === String(liveLocation.id) &&
      (item.status === 'Waiting' || item.status === 'Slot Available')
  ).length

  const handleZoneChange = (nextLocationId) => {
    setSelectedSlotId('')
    setError('')
    setWaitlistEntry(null)
    if (onSelectZone) onSelectZone(nextLocationId)
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')

    if (zoneBlocked) {
      setError(`This parking zone is currently ${zoneStatus.toLowerCase()}.`)
      return
    }

    if (visitorName.trim().length < 2) {
      setError('Please enter your full name (at least 2 characters).')
      return
    }

    const { cleaned, isValid } = validateRegistrationNumber(vehicleNumber)
    if (!isValid) {
      setError(
        'Enter a valid vehicle registration number (5–12 letters/numbers, e.g., AP05AB1234).'
      )
      return
    }

    // If zone is full and waitlist handler is present, join waitlist
    if (zoneFull) {
      if (!onJoinWaitlist) {
        setError('Sorry, this parking zone is full.')
        return
      }
      setSubmitting(true)
      try {
        const res = await onJoinWaitlist({
          locationId: liveLocation.id,
          visitorName: visitorName.trim(),
          visitorPhone: visitorPhone.trim(),
          vehicleNumber: cleaned,
          vehicleType
        })
        if (!res?.ok) {
          setError(res?.error?.message || 'Unable to join waitlist.')
          return
        }
        setWaitlistEntry(res.data?.entry || null)
      } catch (err) {
        setError(err?.message || 'Unexpected error while joining waitlist.')
      } finally {
        setSubmitting(false)
      }
      return
    }

    if (!isArrivalDateTimeValid(arrivalDate, arrivalTime)) {
      setError(
        'Please select today or a future date and an arrival time that has not passed.'
      )
      return
    }

    if (selectedSlotId) {
      const chosenSlot = slots.find((slot) => slot.id === selectedSlotId)
      if (!chosenSlot || chosenSlot.status !== 'available') {
        setError(
          `Slot ${selectedSlotId} is no longer available. Please choose another slot.`
        )
        return
      }
    }

    const payload = {
      visitorName: visitorName.trim(),
      visitorPhone: visitorPhone.trim(),
      vehicleNumber: cleaned,
      vehicleType,
      arrivalDate,
      arrivalTime,
      locationId: liveLocation.id,
      slotId: selectedSlotId || null,
      accessibilityRequested
    }

    setSubmitting(true)
    try {
      const result = onConfirm
        ? await onConfirm(payload)
        : { ok: true, data: { booking: { ...payload, bookingId: 'DEMO' } } }

      if (result === false) {
        setError('Reservation could not be completed. Please try again.')
        return
      }

      if (result && result.ok === false) {
        setError(
          result.error?.message ||
            'Reservation could not be completed. Please try again.'
        )
        return
      }

      const createdBooking = result?.data?.booking || result?.booking || payload
      setConfirmedBooking(createdBooking)
    } catch (err) {
      setError(err?.message || 'Unexpected error while creating reservation.')
    } finally {
      setSubmitting(false)
    }
  }

  if (waitlistEntry) {
    return (
      <div className="reservation-page">
        <div className="booking-success">
          <div className="success-icon waitlist-icon" aria-hidden="true">
            ⏳
          </div>
          <span className="reservation-eyebrow">SMART PARKING WAITLIST</span>
          <h1>Added to Waiting List</h1>
          <p>
            {waitlistEntry.locationName} is currently full. We&apos;ll notify
            you in the Notification Center as soon as a slot opens.
          </p>

          <div className="booking-ticket">
            <div className="ticket-header">
              <h2>Waitlist Summary</h2>
              <DataModeBadge compact />
            </div>

            <div className="booking-id">
              <span>Waitlist Reference</span>
              <strong>{waitlistEntry.waitlistId}</strong>
            </div>

            <div className="booking-detail">
              <span>Queue Position</span>
              <strong>#{waitlistEntry.position || 1}</strong>
            </div>

            <div className="booking-detail">
              <span>Parking Zone</span>
              <strong>{waitlistEntry.locationName}</strong>
            </div>

            <div className="booking-detail">
              <span>Vehicle</span>
              <strong>
                {waitlistEntry.vehicleType} — {waitlistEntry.vehicleNumber}
              </strong>
            </div>

            <div className="booking-detail">
              <span>Status</span>
              <strong className="confirmed-status">{waitlistEntry.status}</strong>
            </div>
          </div>

          <div className="ticket-actions">
            {onViewHistory && (
              <button
                type="button"
                className="reservation-primary-button"
                onClick={onViewHistory}
              >
                View Waitlist &amp; Bookings
              </button>
            )}
            <button
              type="button"
              className="reservation-secondary-button"
              onClick={onBack}
            >
              Back to Parking
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (confirmedBooking) {
    return (
      <div className="reservation-page">
        <div className="booking-success">
          <div className="success-icon" aria-hidden="true">
            ✓
          </div>
          <span className="reservation-eyebrow">SMARTRESERVE</span>
          <h1>Reservation Confirmed!</h1>
          <p>
            Present the QR code or Booking ID at the gate for check-in.{' '}
            {confirmedBooking.isDemoReservation !== false
              ? 'Demo reservation only (local browser storage).'
              : ''}
          </p>

          <div className="booking-ticket">
            <div className="ticket-header">
              <h2>Booking Summary &amp; QR Pass</h2>
              <DataModeBadge compact />
            </div>

            <div className="ticket-qr-wrap">
              <QrCodeCard booking={confirmedBooking} size={160} />
            </div>

            <div className="booking-id">
              <span>Unique Booking ID</span>
              <strong>{confirmedBooking.bookingId}</strong>
            </div>

            <div className="booking-detail">
              <span>Visitor</span>
              <strong>{confirmedBooking.visitorName}</strong>
            </div>

            {confirmedBooking.visitorPhone && (
              <div className="booking-detail">
                <span>Contact phone</span>
                <strong>{confirmedBooking.visitorPhone}</strong>
              </div>
            )}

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
                {confirmedBooking.vehicleType} — {confirmedBooking.vehicleNumber}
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
              <span>Arrival window</span>
              <strong>
                +{confirmedBooking.arrivalWindowMinutes || appConfig.arrivalWindowMinutes} mins
              </strong>
            </div>

            <div className="booking-detail">
              <span>Accessibility note</span>
              <strong>
                {confirmedBooking.accessibilityRequested
                  ? 'Requested (subject to on-site check)'
                  : 'Standard'}
              </strong>
            </div>

            <div className="booking-detail">
              <span>Status</span>
              <strong className="confirmed-status">
                {confirmedBooking.status || 'Confirmed'}
              </strong>
            </div>
          </div>

          <p className="reservation-note">
            Configured arrival window: {appConfig.arrivalWindowMinutes} minutes
            after scheduled arrival. Automatic no-show release requires backend
            scheduling (e.g., AWS EventBridge + Lambda).
          </p>

          <div className="ticket-actions">
            {onViewHistory && (
              <button
                type="button"
                className="reservation-primary-button"
                onClick={onViewHistory}
              >
                View My Reservations
              </button>
            )}
            <button
              type="button"
              className="reservation-secondary-button"
              onClick={() => window.print()}
            >
              Print Ticket
            </button>
            <button
              type="button"
              className="reservation-secondary-button"
              onClick={onBack}
            >
              Back to Parking
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="reservation-page">
      <button
        type="button"
        className="reservation-back-button"
        onClick={onBack}
      >
        ← Back
      </button>

      <header className="reservation-header">
        <div className="reservation-header-top">
          <div>
            <span className="reservation-eyebrow">
              PARKSMART FEST / SMARTRESERVE
            </span>
            <h1>
              {zoneFull
                ? 'Zone Full — Join Smart Waitlist'
                : 'Reserve Your Parking Slot'}
            </h1>
            <p>
              {zoneFull
                ? 'Join the waiting list for this zone and receive an instant notification when a slot opens.'
                : 'Select a parking zone, optionally choose an individual bay, and complete your reservation details.'}
            </p>
          </div>
          <DataModeBadge />
        </div>
      </header>

      <div className="reservation-layout">
        <section className="reservation-zone-card">
          <div className="zone-card-top">
            <span className="zone-icon" aria-hidden="true">
              🅿️
            </span>
            <span className={`status ${zoneStatus.toLowerCase()}`}>
              {zoneStatus}
            </span>
          </div>

          <h2>{liveLocation.name}</h2>
          <p>{liveLocation.address}</p>

          {selectedSlotId && (
            <p className="selected-slot-label">
              Selected parking slot: <strong>{selectedSlotId}</strong>
            </p>
          )}

          <div className="zone-information">
            <div>
              <span>Available slots</span>
              <strong className="available-value">
                {metrics.availableSlots}
              </strong>
            </div>
            <div>
              <span>Total slots</span>
              <strong>{metrics.totalSlots}</strong>
            </div>
            <div>
              <span>Reserved</span>
              <strong>{metrics.reservedSlots}</strong>
            </div>
            <div>
              <span>Waitlist queue</span>
              <strong>{activeZoneWaitlistCount}</strong>
            </div>
          </div>

          <div className="zone-traffic-row">
            <span>Entrance traffic (simulated):</span>
            <strong className={`traffic-${traffic.toLowerCase()}`}>
              {traffic}
            </strong>
          </div>

          {zoneBlocked && (
            <p className="reservation-traffic-warning">
              ⛔ This zone is currently {zoneStatus.toLowerCase()}.{' '}
              {liveLocation.blockedReason || 'Please choose another zone.'}
            </p>
          )}

          {zoneFull && (
            <p className="reservation-waitlist-banner">
              ⏳ All {metrics.totalSlots} spaces are currently occupied or
              reserved. Submit the form to join the waiting list at position #
              {activeZoneWaitlistCount + 1}.
            </p>
          )}

          {!zoneBlocked && traffic === 'Heavy' && (
            <p className="reservation-traffic-warning">
              ⚠️ Heavy simulated entrance congestion. Consider CrowdFlow for an
              alternative zone.
            </p>
          )}

          {onOpenSmartParking && (
            <button
              type="button"
              className="zone-smart-link"
              onClick={() => onOpenSmartParking(liveLocation)}
            >
              Open Bird&apos;s-Eye Smart Parking View →
            </button>
          )}
        </section>

        <section className="reservation-form-card">
          <h2>{zoneFull ? 'Waitlist Request' : 'Reservation Details'}</h2>
          <p>All fields marked * are required.</p>

          {apiMode && !zoneFull && authReady && !authUser ? (
            <div className="admin-auth-card" style={{ marginTop: '12px' }}>
              <p className="admin-auth-sub">
                Sign in with your Amazon Cognito account to create a verified
                reservation in API mode.
              </p>
              <CognitoSignInForm
                submitLabel="Sign In to Reserve →"
                onSuccess={({ user }) => setAuthUser(user)}
              />
            </div>
          ) : (
            <>
              {apiMode && authUser && (
                <div className="cognito-status-box">
                  <span>
                    Signed in as{' '}
                    <strong>{authUser.email || authUser.userId}</strong>
                  </span>
                  <button
                    type="button"
                    className="admin-signout-btn"
                    onClick={() => void signOutCognito('signed_out')}
                  >
                    Sign Out
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate>
            {locations.length > 1 && onSelectZone && (
              <label>
                Parking zone *
                <select
                  value={liveLocation.id}
                  onChange={(event) => handleZoneChange(event.target.value)}
                >
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name} — {getZoneMetrics(loc).availableSlots} free (
                      {getZoneStatus(loc)})
                    </option>
                  ))}
                </select>
              </label>
            )}

            {!zoneFull && (
              <label>
                Preferred parking slot (optional)
                <select
                  value={selectedSlotId}
                  onChange={(event) => setSelectedSlotId(event.target.value)}
                  disabled={zoneUnavailable || availableSlotsList.length === 0}
                >
                  <option value="">Auto-assign any open bay in zone</option>
                  {availableSlotsList.map((slot) => (
                    <option key={slot.id} value={slot.id}>
                      {slot.id} — {slot.slotCategory}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label>
              Full name *
              <input
                type="text"
                placeholder="Enter your full name"
                value={visitorName}
                onChange={(event) => setVisitorName(event.target.value)}
                required
              />
            </label>

            <label>
              Phone number (optional)
              <input
                type="tel"
                placeholder="For booking/waitlist updates (demo only)"
                value={visitorPhone}
                onChange={(event) => setVisitorPhone(event.target.value)}
              />
            </label>

            <div className="form-row-two">
              <label>
                Vehicle type *
                <select
                  value={vehicleType}
                  onChange={(event) => setVehicleType(event.target.value)}
                >
                  {VEHICLE_CATEGORIES.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Vehicle registration number *
                <input
                  type="text"
                  placeholder="Example: AP05AB1234"
                  value={vehicleNumber}
                  onChange={(event) => setVehicleNumber(event.target.value)}
                  required
                />
              </label>
            </div>

            {!zoneFull && (
              <>
                <div className="form-row-two">
                  <label>
                    Arrival date *
                    <input
                      type="date"
                      min={getTodayDateString()}
                      value={arrivalDate}
                      onChange={(event) => setArrivalDate(event.target.value)}
                      required
                    />
                  </label>

                  <label>
                    Arrival time *
                    <select
                      value={arrivalTime}
                      onChange={(event) => setArrivalTime(event.target.value)}
                    >
                      {ARRIVAL_TIMES.map((slot) => (
                        <option key={slot.value} value={slot.value}>
                          {slot.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="reservation-checkbox">
                  <input
                    type="checkbox"
                    checked={accessibilityRequested}
                    onChange={(event) =>
                      setAccessibilityRequested(event.target.checked)
                    }
                  />
                  Request accessible / family drop-off assistance (subject to
                  on-site availability; not legally certified)
                </label>
              </>
            )}

            {error && <StatusBanner variant="error" message={error} />}

            <button
              type="submit"
              className={`reservation-primary-button ${zoneFull ? 'waitlist-submit-btn' : ''}`}
              disabled={zoneBlocked || submitting}
            >
              {submitting
                ? 'Processing...'
                : zoneBlocked
                  ? `Zone ${zoneStatus}`
                  : zoneFull
                    ? 'Join Waiting List →'
                    : 'Confirm Reservation & Generate QR →'}
            </button>
              </form>
            </>
          )}

          <p className="reservation-disclaimer">
            Demo mode stores bookings &amp; waitlist entries in browser
            localStorage. For production concurrency safety, the prepared AWS
            backend uses DynamoDB conditional transactions to prevent double
            booking.
          </p>
        </section>
      </div>
    </div>
  )
}

export default ReservationPanel
