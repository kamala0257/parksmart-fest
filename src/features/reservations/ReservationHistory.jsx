import { useEffect, useMemo, useState } from 'react'
import { isApiMode } from '../../config/appConfig'
import {
  getCurrentAuthUser,
  signOutCognito,
  subscribeAuthState
} from '../../services/authService'
import CognitoSignInForm from '../../components/common/CognitoSignInForm'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import DataModeBadge from '../../components/common/DataModeBadge'
import QrCodeCard from '../../components/common/QrCodeCard'
import StatusBanner from '../../components/common/StatusBanner'
import './ReservationHistory.css'

function ReservationHistory({
  reservations = [],
  waitlist = [],
  onBack,
  onFindParking,
  onReserveFromWaitlist,
  onCancelReservation,
  onCancelWaitlist,
  onOpenSmartParking
}) {
  const apiMode = isApiMode()
  const [authUser, setAuthUser] = useState(null)
  const [authReady, setAuthReady] = useState(!apiMode)
  const [activeTab, setActiveTab] = useState('bookings')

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
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [pendingCancel, setPendingCancel] = useState(null)
  const [pendingWaitlistCancel, setPendingWaitlistCancel] = useState(null)
  const [openQrId, setOpenQrId] = useState(null)
  const [feedback, setFeedback] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const summary = useMemo(() => {
    const confirmed = reservations.filter((item) => item.status === 'Confirmed').length
    const checkedIn = reservations.filter((item) => item.status === 'Checked In').length
    const cancelled = reservations.filter((item) => item.status === 'Cancelled').length
    const waiting = waitlist.filter(
      (item) => item.status === 'Waiting' || item.status === 'Slot Available'
    ).length
    return {
      total: reservations.length,
      confirmed,
      checkedIn,
      cancelled,
      waiting
    }
  }, [reservations, waitlist])

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return reservations.filter((booking) => {
      if (statusFilter !== 'All' && booking.status !== statusFilter) {
        return false
      }
      if (!query) return true
      return `${booking.bookingId} ${booking.visitorName} ${booking.vehicleNumber} ${booking.locationName} ${booking.slotId || ''}`
        .toLowerCase()
        .includes(query)
    })
  }, [reservations, search, statusFilter])

  const filteredWaitlist = useMemo(() => {
    const query = search.trim().toLowerCase()
    return waitlist.filter((entry) => {
      if (!query) return true
      return `${entry.waitlistId} ${entry.visitorName} ${entry.vehicleNumber} ${entry.locationName}`
        .toLowerCase()
        .includes(query)
    })
  }, [waitlist, search])

  const handleConfirmCancel = async () => {
    if (!pendingCancel) return
    const targetId = pendingCancel.bookingId
    setPendingCancel(null)
    setBusyId(targetId)
    setFeedback(null)

    try {
      const result = await onCancelReservation(
        targetId,
        'Cancelled by visitor',
        'visitor'
      )
      if (result?.ok) {
        setFeedback({
          variant: 'success',
          message: `Reservation ${targetId} was cancelled and parking availability has been updated.`
        })
      } else {
        setFeedback({
          variant: 'error',
          message:
            result?.error?.message ||
            'Could not cancel reservation. Please try again.'
        })
      }
    } catch (err) {
      setFeedback({
        variant: 'error',
        message: err?.message || 'Unexpected error while cancelling reservation.'
      })
    } finally {
      setBusyId(null)
    }
  }

  const handleConfirmWaitlistCancel = async () => {
    if (!pendingWaitlistCancel || !onCancelWaitlist) return
    const targetId = pendingWaitlistCancel.waitlistId
    setPendingWaitlistCancel(null)
    setBusyId(targetId)
    setFeedback(null)

    try {
      const result = await onCancelWaitlist(targetId, 'visitor')
      if (result?.ok) {
        setFeedback({
          variant: 'success',
          message: `Waitlist entry ${targetId} has been cancelled.`
        })
      } else {
        setFeedback({
          variant: 'error',
          message:
            result?.error?.message ||
            'Could not cancel waitlist request. Please try again.'
        })
      }
    } catch (err) {
      setFeedback({
        variant: 'error',
        message: err?.message || 'Unexpected error cancelling waitlist entry.'
      })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="history-page">
      <button type="button" className="history-back-button" onClick={onBack}>
        ← Back to Dashboard
      </button>

      <header className="history-header">
        <div>
          <span className="history-eyebrow">
            PARKSMART FEST / MY BOOKINGS &amp; WAITLIST
          </span>
          <h1>Reservations &amp; Waiting List</h1>
          <p>
            Access QR check-in passes, cancel active bookings to release slots,
            and track your waiting-list queue position.
          </p>
        </div>
        <DataModeBadge />
      </header>

      {feedback && (
        <StatusBanner
          variant={feedback.variant}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {apiMode && !authReady ? (
        <section className="history-empty">
          <h3>Checking your Cognito session...</h3>
        </section>
      ) : apiMode && !authUser ? (
        <section className="admin-auth-card" style={{ maxWidth: 520, margin: '20px auto' }}>
          <h2>Sign In to View Your Reservations</h2>
          <p className="admin-auth-sub">
            In API mode, reservation history and cancellation require a verified
            Amazon Cognito session so only your own bookings are accessible.
          </p>
          <CognitoSignInForm
            submitLabel="Sign In to View Bookings →"
            onSuccess={({ user }) => setAuthUser(user)}
          />
        </section>
      ) : (
        <>
          {apiMode && authUser && (
            <div className="cognito-status-box" style={{ marginBottom: 16 }}>
              <span>
                Signed in as <strong>{authUser.email || authUser.userId}</strong>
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

          <section className="history-stats history-stats-four">
        <div>
          <span>Active Bookings</span>
          <strong className="history-green">{summary.confirmed}</strong>
        </div>
        <div>
          <span>Checked In</span>
          <strong className="history-blue">{summary.checkedIn}</strong>
        </div>
        <div>
          <span>Waitlist Queue</span>
          <strong className="history-orange">{summary.waiting}</strong>
        </div>
        <div>
          <span>Cancelled</span>
          <strong className="history-muted">{summary.cancelled}</strong>
        </div>
      </section>

      <div className="history-tabs" role="tablist" aria-label="Booking sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'bookings'}
          className={activeTab === 'bookings' ? 'active' : ''}
          onClick={() => setActiveTab('bookings')}
        >
          Reservations ({reservations.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'waitlist'}
          className={activeTab === 'waitlist' ? 'active' : ''}
          onClick={() => setActiveTab('waitlist')}
        >
          Waitlist ({apiMode ? 'Demo Only' : `${summary.waiting} active`})
        </button>
      </div>

      <section className="history-controls">
        <input
          type="text"
          aria-label="Search reservations and waitlist"
          placeholder="Search by ID, name, plate, zone, or slot..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        {activeTab === 'bookings' && (
          <select
            aria-label="Filter reservations by status"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="All">All statuses</option>
            <option value="Confirmed">Confirmed</option>
            <option value="Checked In">Checked In</option>
            <option value="Checked Out">Checked Out</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        )}

        {onFindParking && (
          <button
            type="button"
            className="history-new-button"
            onClick={onFindParking}
          >
            + New Reservation
          </button>
        )}
      </section>

      {activeTab === 'bookings' && (
        <>
          {filtered.length === 0 ? (
            <div className="history-empty">
              <h3>
                {reservations.length === 0
                  ? 'No reservations yet.'
                  : 'No reservations match your filter.'}
              </h3>
              <p>
                {reservations.length === 0
                  ? 'Find a suitable parking zone and reserve a slot to generate your QR pass.'
                  : 'Try clearing your search or selecting "All statuses".'}
              </p>
              {reservations.length === 0 && onFindParking && (
                <button
                  type="button"
                  className="history-new-button"
                  onClick={onFindParking}
                >
                  Find My Parking →
                </button>
              )}
            </div>
          ) : (
            <div className="history-grid">
              {filtered.map((booking) => {
                const isConfirmed = booking.status === 'Confirmed'
                const showQr = openQrId === booking.bookingId
                const statusClass = booking.status
                  .toLowerCase()
                  .replace(/\s+/g, '-')

                return (
                  <article className="history-card" key={booking.bookingId}>
                    <div className="history-card-top">
                      <strong className="history-booking-id">
                        {booking.bookingId}
                      </strong>
                      <span className={`history-status ${statusClass}`}>
                        {booking.status}
                      </span>
                    </div>

                    <h3>{booking.locationName}</h3>
                    <p className="history-address">{booking.locationAddress}</p>

                    <div className="history-details">
                      <div>
                        <span>Visitor</span>
                        <strong>{booking.visitorName}</strong>
                      </div>
                      <div>
                        <span>Vehicle</span>
                        <strong>
                          {booking.vehicleType} · {booking.vehicleNumber}
                        </strong>
                      </div>
                      <div>
                        <span>Slot</span>
                        <strong>{booking.slotId || 'Zone auto-assign'}</strong>
                      </div>
                      <div>
                        <span>Arrival</span>
                        <strong>
                          {booking.arrivalDate} at {booking.arrivalTime}
                        </strong>
                      </div>
                    </div>

                    {booking.cancellationReason && (
                      <p className="history-cancel-note">
                        Note: {booking.cancellationReason}
                      </p>
                    )}

                    {showQr && isConfirmed && (
                      <div className="history-qr-drawer">
                        <QrCodeCard booking={booking} size={148} />
                      </div>
                    )}

                    <div className="history-card-actions">
                      {isConfirmed && (
                        <button
                          type="button"
                          className="history-action-qr"
                          onClick={() =>
                            setOpenQrId(showQr ? null : booking.bookingId)
                          }
                        >
                          {showQr ? 'Hide QR' : 'Show QR Pass'}
                        </button>
                      )}

                      {onOpenSmartParking && (
                        <button
                          type="button"
                          className="history-action-secondary"
                          onClick={() =>
                            onOpenSmartParking(booking.locationId, booking.slotId)
                          }
                        >
                          View Zone
                        </button>
                      )}

                      {isConfirmed && (
                        <button
                          type="button"
                          className="history-action-danger"
                          disabled={busyId === booking.bookingId}
                          onClick={() => setPendingCancel(booking)}
                        >
                          {busyId === booking.bookingId
                            ? 'Cancelling...'
                            : 'Cancel'}
                        </button>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </>
      )}

      {activeTab === 'waitlist' && (
        <>
          {apiMode ? (
            <div className="history-empty">
              <h3>Waitlist is not wired to AWS API mode yet.</h3>
              <p>
                The deployed core API covers locations, slots, reservations,
                recommendations, forecasts, and admin CRUD. Switch to demo mode
                to preview the waitlist queue.
              </p>
            </div>
          ) : filteredWaitlist.length === 0 ? (
            <div className="history-empty">
              <h3>No waitlist requests yet.</h3>
              <p>
                When a parking zone is full, you can join its waiting list and
                track your queue position here.
              </p>
            </div>
          ) : (
            <div className="history-grid">
              {filteredWaitlist.map((entry) => {
                const isActive =
                  entry.status === 'Waiting' || entry.status === 'Slot Available'
                const slotReady = entry.status === 'Slot Available'
                const statusClass = entry.status
                  .toLowerCase()
                  .replace(/\s+/g, '-')

                return (
                  <article className="history-card" key={entry.waitlistId}>
                    <div className="history-card-top">
                      <strong className="history-booking-id">
                        {entry.waitlistId}
                      </strong>
                      <span className={`history-status ${statusClass}`}>
                        {entry.status}
                      </span>
                    </div>

                    <h3>{entry.locationName}</h3>

                    {slotReady && (
                      <p className="waitlist-ready-alert">
                        A slot is now open at {entry.locationName}! Complete your
                        reservation before capacity fills.
                      </p>
                    )}

                    <div className="history-details">
                      <div>
                        <span>Visitor</span>
                        <strong>{entry.visitorName}</strong>
                      </div>
                      <div>
                        <span>Vehicle</span>
                        <strong>
                          {entry.vehicleType} · {entry.vehicleNumber}
                        </strong>
                      </div>
                      <div>
                        <span>Queue Position</span>
                        <strong>
                          {entry.position ? `#${entry.position}` : '—'}
                        </strong>
                      </div>
                      <div>
                        <span>Requested</span>
                        <strong>
                          {entry.createdAt
                            ? new Date(entry.createdAt).toLocaleString()
                            : '—'}
                        </strong>
                      </div>
                    </div>

                    <div className="history-card-actions">
                      {slotReady && onReserveFromWaitlist && (
                        <button
                          type="button"
                          className="history-new-button"
                          onClick={() => onReserveFromWaitlist(entry.locationId)}
                        >
                          Reserve Now →
                        </button>
                      )}

                      {isActive && onCancelWaitlist && (
                        <button
                          type="button"
                          className="history-action-danger"
                          disabled={busyId === entry.waitlistId}
                          onClick={() => setPendingWaitlistCancel(entry)}
                        >
                          {busyId === entry.waitlistId
                            ? 'Cancelling...'
                            : 'Cancel Waitlist'}
                        </button>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </>
      )}

        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingCancel)}
        title="Cancel reservation?"
        message={
          pendingCancel
            ? `Cancel booking ${pendingCancel.bookingId} for ${pendingCancel.locationName}${pendingCancel.slotId ? ` (slot ${pendingCancel.slotId})` : ''}? Availability will be updated immediately.`
            : ''
        }
        confirmLabel="Yes, cancel booking"
        cancelLabel="Keep reservation"
        variant="danger"
        onConfirm={handleConfirmCancel}
        onCancel={() => setPendingCancel(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingWaitlistCancel)}
        title="Cancel waitlist request?"
        message={
          pendingWaitlistCancel
            ? `Remove ${pendingWaitlistCancel.vehicleNumber} from the ${pendingWaitlistCancel.locationName} waiting list?`
            : ''
        }
        confirmLabel="Yes, remove"
        cancelLabel="Stay on waitlist"
        variant="danger"
        onConfirm={handleConfirmWaitlistCancel}
        onCancel={() => setPendingWaitlistCancel(null)}
      />
    </div>
  )
}

export default ReservationHistory
