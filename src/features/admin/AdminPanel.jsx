import { useEffect, useMemo, useState } from 'react'
import {
  isApiMode,
  isCognitoConfigured
} from '../../config/appConfig'
import {
  FESTIVAL_ENTRANCES,
  VEHICLE_CATEGORIES
} from '../../data/parkingData'
import { parkingApi } from '../../services/parkingApi'
import {
  buildVisualSlots,
  getFleetSummary,
  getZoneMetrics,
  getZoneStatus
} from '../../utils/parkingMetrics'
import {
  computeParkingAnalytics,
  isReservationOverdue
} from '../../utils/analytics'
import { forecastDemand } from '../festcast/festcastEngine'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import DataModeBadge from '../../components/common/DataModeBadge'
import StatusBanner from '../../components/common/StatusBanner'
import ParkingLotCanvas from '../parking/ParkingLotCanvas'
import ParkingCameraSection from '../parking/ParkingCameraSection'
import './AdminPanel.css'

const SESSION_KEY = 'parksmart-admin-demo-session'

const EMPTY_FORM = {
  id: null,
  name: '',
  address: '',
  totalSlots: '100',
  occupiedSlots: '0',
  distance: '1.0 km',
  lat: '17.6915',
  lng: '83.0030',
  nearestEntrance: FESTIVAL_ENTRANCES[0],
  congestionLevel: 'Moderate',
  status: 'open',
  blockedReason: '',
  vehicleTypes: ['Car', 'Bike', 'Scooter', 'Other'],
  accessible: false,
  familyDropOff: false,
  specialVehiclesText: '',
  isDemoLocation: true
}

function loadDemoSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function AdminPanel({
  locations = [],
  reservations = [],
  waitlist = [],
  safetyReports = [],
  onDataChanged,
  onBack
}) {
  const apiMode = isApiMode()
  const cognitoReady = isCognitoConfigured()

  const [session, setSession] = useState(() => (apiMode ? null : loadDemoSession()))
  const [operatorName, setOperatorName] = useState('')
  const [activeTab, setActiveTab] = useState('zones')
  const [formState, setFormState] = useState(EMPTY_FORM)
  const [editingMode, setEditingMode] = useState(false)

  const [slotZoneId, setSlotZoneId] = useState(locations[0]?.id ?? null)
  const [adminSelectedSlotId, setAdminSelectedSlotId] = useState('A01')
  const [bookingFilter, setBookingFilter] = useState('All')
  const [bookingSearch, setBookingSearch] = useState('')
  const [activityLog, setActivityLog] = useState([])
  const [activityLoading, setActivityLoading] = useState(false)

  // Gate / QR Check-in & Walk-In Entry states
  const [scanInput, setScanInput] = useState('')
  const [verifyResult, setVerifyResult] = useState(null)
  const [walkInZoneId, setWalkInZoneId] = useState(locations[0]?.id ?? '')
  const [walkInPlate, setWalkInPlate] = useState('')
  const [walkInType, setWalkInType] = useState('Car')
  const [walkInName, setWalkInName] = useState('')
  const [walkInSlotId, setWalkInSlotId] = useState('')

  // Safety & Announcements state
  const [announcementTitle, setAnnouncementTitle] = useState('')
  const [announcementMsg, setAnnouncementMsg] = useState('')
  const [resolutionNotes, setResolutionNotes] = useState({})

  // Camera management state
  const [cameraZoneId, setCameraZoneId] = useState(locations[0]?.id ?? '')
  const [cameraName, setCameraName] = useState('')
  const [cameraUrl, setCameraUrl] = useState('')
  const [cameraType, setCameraType] = useState('video')
  const [cameraPosition, setCameraPosition] = useState('Entrance Gate')

  const [feedback, setFeedback] = useState(null)
  const [busy, setBusy] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [cancelReason, setCancelReason] = useState('Invalid or overdue booking (admin)')

  const summary = useMemo(() => getFleetSummary(locations), [locations])
  const analytics = useMemo(
    () => computeParkingAnalytics(locations, reservations),
    [locations, reservations]
  )
  const adminForecast = useMemo(
    () => forecastDemand(locations, { targetHour: 18, eventIntensity: 'Normal' }),
    [locations]
  )
  const activeCameraZone = useMemo(() => {
    if (!locations.length) return null
    return (
      locations.find((loc) => String(loc.id) === String(cameraZoneId)) ||
      locations[0]
    )
  }, [locations, cameraZoneId])

  const selectedSlotZone = useMemo(() => {
    if (!locations.length) return null
    return (
      locations.find((loc) => String(loc.id) === String(slotZoneId)) ||
      locations[0]
    )
  }, [locations, slotZoneId])

  const visualSlots = useMemo(
    () => buildVisualSlots(selectedSlotZone),
    [selectedSlotZone]
  )

  const walkInZone = useMemo(() => {
    if (!locations.length) return null
    return (
      locations.find((loc) => String(loc.id) === String(walkInZoneId)) ||
      locations[0]
    )
  }, [locations, walkInZoneId])

  const walkInOpenSlots = useMemo(
    () =>
      buildVisualSlots(walkInZone).filter((slot) => slot.status === 'available'),
    [walkInZone]
  )

  const currentlyParked = useMemo(
    () => reservations.filter((item) => item.status === 'Checked In'),
    [reservations]
  )

  const overdueBookings = useMemo(
    () => reservations.filter((item) => isReservationOverdue(item)),
    [reservations]
  )

  const filteredBookings = useMemo(() => {
    const q = bookingSearch.trim().toLowerCase()
    return reservations.filter((item) => {
      if (bookingFilter !== 'All' && item.status !== bookingFilter) return false
      if (!q) return true
      return `${item.bookingId} ${item.visitorName} ${item.vehicleNumber} ${item.locationName} ${item.slotId || ''}`
        .toLowerCase()
        .includes(q)
    })
  }, [reservations, bookingFilter, bookingSearch])

  const fetchActivity = async () => {
    setActivityLoading(true)
    const res = await parkingApi.getActivityLog()
    if (res.ok && Array.isArray(res.data)) {
      setActivityLog(res.data)
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Unable to load activity log.'
      })
    }
    setActivityLoading(false)
  }

  useEffect(() => {
    if (session && activeTab === 'activity') {
      fetchActivity()
    }
  }, [session, activeTab])

  const handleDemoSignIn = (event) => {
    event.preventDefault()
    if (apiMode) return
    const nextSession = {
      operator: operatorName.trim() || 'Demo Admin Operator',
      authMode: 'local-demo-only',
      signedInAt: new Date().toISOString()
    }
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSession))
    setSession(nextSession)
    setFeedback({
      variant: 'warning',
      message:
        'Signed in to local demo admin session. Configure AWS Cognito before deploying to production.'
    })
  }

  const handleSignOut = () => {
    sessionStorage.removeItem(SESSION_KEY)
    setSession(null)
    setFeedback(null)
  }

  const handleVerifyBooking = async (event) => {
    event.preventDefault()
    setFeedback(null)
    setVerifyResult(null)
    setBusy(true)
    const res = await parkingApi.verifyReservation(scanInput)
    setBusy(false)
    if (!res.ok) {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Verification failed.'
      })
      return
    }
    setVerifyResult(res.data)
  }

  const handleCheckIn = async (bookingIdOverride = null) => {
    const target = bookingIdOverride || verifyResult?.booking?.bookingId || scanInput
    setBusy(true)
    const res = await parkingApi.checkInReservation(target)
    setBusy(false)
    if (res.ok) {
      await onDataChanged?.(res.data)
      setFeedback({
        variant: 'success',
        message: `Checked in ${res.data.booking.bookingId} (${res.data.booking.vehicleNumber}) at ${res.data.booking.locationName}.`
      })
      setScanInput('')
      setVerifyResult(null)
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Check-in failed.'
      })
    }
  }

  const handleCheckOut = async (bookingId) => {
    setBusy(true)
    const res = await parkingApi.checkOutVehicle(bookingId)
    setBusy(false)
    if (res.ok) {
      await onDataChanged?.(res.data)
      setFeedback({
        variant: 'success',
        message: `Checked out ${res.data.booking.vehicleNumber} (${bookingId}). Zone availability updated.`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Check-out failed.'
      })
    }
  }

  const handleRegisterWalkIn = async (event) => {
    event.preventDefault()
    if (!walkInZone) return
    setBusy(true)
    const res = await parkingApi.registerWalkInEntry({
      locationId: walkInZone.id,
      vehicleNumber: walkInPlate,
      vehicleType: walkInType,
      visitorName: walkInName,
      slotId: walkInSlotId || null
    })
    setBusy(false)

    if (res.ok) {
      await onDataChanged?.(res.data)
      setFeedback({
        variant: 'success',
        message: `Walk-in vehicle ${res.data.booking.vehicleNumber} checked in (${res.data.booking.bookingId}).`
      })
      setWalkInPlate('')
      setWalkInName('')
      setWalkInSlotId('')
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Unable to register walk-in entry.'
      })
    }
  }

  const handleAdjustOccupancy = async (location, delta) => {
    const metrics = getZoneMetrics(location)
    const nextOccupied = Math.max(
      metrics.reservedSlots,
      Math.min(metrics.totalSlots, metrics.occupiedSlots + delta)
    )
    if (nextOccupied === metrics.occupiedSlots) return

    setBusy(true)
    const result = await parkingApi.updateLocation(location.id, {
      occupiedSlots: nextOccupied
    })
    setBusy(false)

    if (result.ok) {
      await onDataChanged?.(result.data)
      setFeedback({
        variant: 'success',
        message: `${location.name} occupancy updated to ${nextOccupied} / ${metrics.totalSlots}.`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: result.error?.message || 'Failed to update occupancy.'
      })
    }
  }

  const handleZoneStatusChange = async (location, nextStatus) => {
    setBusy(true)
    const result = await parkingApi.updateLocation(location.id, {
      status: nextStatus,
      blockedReason:
        nextStatus === 'open'
          ? ''
          : location.blockedReason || `Marked ${nextStatus} by admin`
    })
    setBusy(false)

    if (result.ok) {
      await onDataChanged?.(result.data)
      setFeedback({
        variant: 'success',
        message: `${location.name} status set to ${nextStatus}.`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: result.error?.message || 'Failed to update zone status.'
      })
    }
  }

  const handleCongestionChange = async (location, nextLevel) => {
    setBusy(true)
    const result = await parkingApi.updateLocation(location.id, {
      congestionLevel: nextLevel
    })
    setBusy(false)

    if (result.ok) {
      await onDataChanged?.(result.data)
      setFeedback({
        variant: 'success',
        message: `${location.name} simulated congestion set to ${nextLevel}.`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: result.error?.message || 'Failed to update congestion.'
      })
    }
  }

  const startEditLocation = (location) => {
    setFormState({
      id: location.id,
      name: location.name || '',
      address: location.address || '',
      totalSlots: String(location.totalSlots ?? 100),
      occupiedSlots: String(location.occupiedSlots ?? 0),
      distance: location.distance || '1.0 km',
      lat: String(location.lat ?? 17.6915),
      lng: String(location.lng ?? 83.003),
      nearestEntrance: location.nearestEntrance || FESTIVAL_ENTRANCES[0],
      congestionLevel: location.congestionLevel || 'Moderate',
      status: location.status || 'open',
      blockedReason: location.blockedReason || '',
      vehicleTypes: Array.isArray(location.vehicleTypes)
        ? [...location.vehicleTypes]
        : ['Car', 'Bike', 'Scooter', 'Other'],
      accessible: Boolean(location.accessible),
      familyDropOff: Boolean(location.familyDropOff),
      specialVehiclesText: Array.isArray(location.specialVehicles)
        ? location.specialVehicles.join(', ')
        : '',
      isDemoLocation: location.isDemoLocation !== false
    })
    setEditingMode(true)
    setActiveTab('form')
    setFeedback(null)
  }

  const resetForm = () => {
    setFormState(EMPTY_FORM)
    setEditingMode(false)
  }

  const toggleVehicleCategory = (category) => {
    setFormState((prev) => {
      const exists = prev.vehicleTypes.includes(category)
      const nextTypes = exists
        ? prev.vehicleTypes.filter((item) => item !== category)
        : [...prev.vehicleTypes, category]
      return { ...prev, vehicleTypes: nextTypes }
    })
  }

  const handleSaveLocation = async (event) => {
    event.preventDefault()
    setFeedback(null)

    if (formState.vehicleTypes.length === 0) {
      setFeedback({
        variant: 'error',
        message: 'Select at least one supported vehicle category.'
      })
      return
    }

    const payload = {
      name: formState.name.trim(),
      address: formState.address.trim(),
      totalSlots: Number(formState.totalSlots),
      occupiedSlots: Number(formState.occupiedSlots),
      distance: formState.distance.trim(),
      lat: Number(formState.lat),
      lng: Number(formState.lng),
      nearestEntrance: formState.nearestEntrance,
      congestionLevel: formState.congestionLevel,
      status: formState.status,
      blockedReason:
        formState.status === 'open' ? '' : formState.blockedReason.trim(),
      vehicleTypes: formState.vehicleTypes,
      accessible: formState.accessible,
      familyDropOff: formState.familyDropOff,
      specialVehicles: formState.specialVehiclesText
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean),
      isDemoLocation: formState.isDemoLocation
    }

    setBusy(true)
    const result = editingMode
      ? await parkingApi.updateLocation(formState.id, payload)
      : await parkingApi.addLocation(payload)
    setBusy(false)

    if (!result.ok) {
      setFeedback({
        variant: 'error',
        message: result.error?.message || 'Unable to save parking zone.'
      })
      return
    }

    await onDataChanged?.(result.data)
    setFeedback({
      variant: 'success',
      message: editingMode
        ? `Updated "${payload.name}" successfully.`
        : `Added "${payload.name}" successfully.`
    })
    resetForm()
    setActiveTab('zones')
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    const target = deleteTarget
    setDeleteTarget(null)
    setBusy(true)

    const result = await parkingApi.deleteLocation(target.id)
    setBusy(false)

    if (result.ok) {
      await onDataChanged?.(result.data)
      setFeedback({
        variant: 'success',
        message: `Deleted "${target.name}"${
          result.data?.cancelledReservations > 0
            ? ` and cancelled ${result.data.cancelledReservations} active reservation(s).`
            : '.'
        }`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: result.error?.message || 'Failed to delete parking zone.'
      })
    }
  }

  const handleSlotStatusUpdate = async (slotId, nextStatus) => {
    if (!selectedSlotZone) return
    setBusy(true)
    const result = await parkingApi.updateSlotStatus(
      selectedSlotZone.id,
      slotId,
      nextStatus,
      'Updated via Admin Dashboard'
    )
    setBusy(false)

    if (result.ok) {
      await onDataChanged?.(result.data)
      setFeedback({
        variant: 'success',
        message: `Slot ${slotId} in ${selectedSlotZone.name} set to ${nextStatus}.`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: result.error?.message || 'Failed to update slot status.'
      })
    }
  }

  const handleConfirmCancelBooking = async () => {
    if (!cancelTarget) return
    const target = cancelTarget
    setCancelTarget(null)
    setBusy(true)

    const result = await parkingApi.cancelReservation(
      target.bookingId,
      cancelReason.trim() || 'Cancelled by administrator',
      'admin'
    )
    setBusy(false)

    if (result.ok) {
      await onDataChanged?.(result.data)
      setFeedback({
        variant: 'success',
        message: `Reservation ${target.bookingId} cancelled and slot released.`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: result.error?.message || 'Failed to cancel reservation.'
      })
    }
  }

  const handleAdminCancelWaitlist = async (waitlistId) => {
    setBusy(true)
    const res = await parkingApi.cancelWaitlistEntry(waitlistId, 'admin')
    setBusy(false)
    if (res.ok) {
      await onDataChanged?.(res.data)
      setFeedback({
        variant: 'success',
        message: `Waitlist entry ${waitlistId} cancelled.`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Failed to cancel waitlist entry.'
      })
    }
  }

  const handlePublishAnnouncement = async (event) => {
    event.preventDefault()
    setBusy(true)
    const res = await parkingApi.publishAnnouncement({
      title: announcementTitle,
      message: announcementMsg
    })
    setBusy(false)
    if (res.ok) {
      await onDataChanged?.(res.data)
      setAnnouncementTitle('')
      setAnnouncementMsg('')
      setFeedback({
        variant: 'success',
        message: 'Announcement sent to the Smart Notification Center.'
      })
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Unable to publish announcement.'
      })
    }
  }

  const handleUpdateReportStatus = async (reportId, status) => {
    setBusy(true)
    const res = await parkingApi.updateSafetyReportStatus(
      reportId,
      status,
      resolutionNotes[reportId] || ''
    )
    setBusy(false)
    if (res.ok) {
      await onDataChanged?.(res.data)
      setFeedback({
        variant: 'success',
        message: `Report ${reportId} marked "${status}".`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Unable to update report status.'
      })
    }
  }

  const handleReleaseAllOverdue = async () => {
    setBusy(true)
    const res = await parkingApi.releaseExpiredReservations()
    setBusy(false)
    if (res.ok) {
      await onDataChanged?.(res.data)
      setFeedback({
        variant: 'success',
        message: `SlotGuard released ${res.data.releasedCount} overdue reservation(s) back to open capacity.`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Unable to release overdue reservations.'
      })
    }
  }

  const handleAdjustQueue = async (location, delta) => {
    const nextQueue = Math.max(0, (location.queueLengthVehicles ?? 0) + delta)
    const nextWait = Math.max(0, Math.round(nextQueue * 0.85))
    setBusy(true)
    const res = await parkingApi.updateZoneQueue(location.id, {
      queueLengthVehicles: nextQueue,
      estimatedWaitMinutes: nextWait
    })
    setBusy(false)
    if (res.ok) {
      await onDataChanged?.(res.data)
      setFeedback({
        variant: 'success',
        message: `${location.name} QueueSense updated: ${nextQueue} vehicles (~${nextWait} min wait).`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Unable to update queue count.'
      })
    }
  }

  const handleAddCamera = async (event) => {
    event.preventDefault()
    if (!activeCameraZone) return
    setBusy(true)
    const res = await parkingApi.saveZoneCamera(activeCameraZone.id, {
      name: cameraName,
      url: cameraUrl,
      type: cameraType,
      position: cameraPosition
    })
    setBusy(false)
    if (res.ok) {
      await onDataChanged?.(res.data)
      setCameraName('')
      setCameraUrl('')
      setFeedback({
        variant: 'success',
        message: `Camera stream added to ${activeCameraZone.name}.`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Unable to add camera stream.'
      })
    }
  }

  const handleRemoveCamera = async (cameraId) => {
    if (!activeCameraZone) return
    setBusy(true)
    const res = await parkingApi.removeZoneCamera(activeCameraZone.id, cameraId)
    setBusy(false)
    if (res.ok) {
      await onDataChanged?.(res.data)
      setFeedback({
        variant: 'success',
        message: 'Camera configuration removed.'
      })
    } else {
      setFeedback({
        variant: 'error',
        message: res.error?.message || 'Unable to remove camera.'
      })
    }
  }

  if (!session) {
    return (
      <div className="admin-page">
        <div className="admin-auth-wrap">
          <button type="button" className="admin-back-link" onClick={onBack}>
            ← Visitor Dashboard
          </button>

          <div className="admin-auth-card">
            <div className="admin-auth-top">
              <span className="admin-eyebrow">PARKSMART FEST / ADMIN</span>
              <DataModeBadge compact />
            </div>

            <h1>Administrator Sign In</h1>
            <p className="admin-auth-sub">
              {apiMode
                ? 'API mode requires AWS Cognito JWT authentication. Connect your Cognito User Pool before enabling admin mutations.'
                : 'Local demo mode provides a preview session only. No password is stored or verified on the frontend.'}
            </p>

            <div className="admin-security-warning" role="note">
              <strong>Security Notice:</strong> A frontend-only admin screen is{' '}
              <strong>not</strong> secure authentication. For production AWS
              deployment, protect all <code>/admin/*</code> API Gateway routes
              with an AWS Cognito JWT Authorizer and an IAM/group role check.
            </div>

            <div className="cognito-status-box">
              <span>AWS Cognito status:</span>
              <strong>
                {cognitoReady
                  ? 'Public env vars detected (wire Hosted UI / SDK token provider)'
                  : 'Not configured yet (see docs/DEPLOYMENT_GUIDE.md)'}
              </strong>
            </div>

            {!apiMode ? (
              <form className="admin-auth-form" onSubmit={handleDemoSignIn}>
                <label>
                  Operator display name (demo session only)
                  <input
                    type="text"
                    placeholder="Example: Festival Ops Lead"
                    value={operatorName}
                    onChange={(event) => setOperatorName(event.target.value)}
                  />
                </label>

                <button type="submit" className="add-location-button">
                  Enter Local Admin Demo Session →
                </button>
              </form>
            ) : (
              <p className="admin-api-blocked">
                Local demo bypass is disabled in <code>VITE_DATA_MODE=api</code>.
                Register a Cognito token provider via{' '}
                <code>setAuthTokenProvider</code> in{' '}
                <code>src/services/apiClient.js</code>.
              </p>
            )}
          </div>
        </div>
      </div>
    )
  }

  const openReportsCount = safetyReports.filter((r) => r.status !== 'Resolved').length
  const activeWaitlistCount = waitlist.filter(
    (w) => w.status === 'Waiting' || w.status === 'Slot Available'
  ).length

  return (
    <div className="admin-page">
      <header className="admin-header">
        <div>
          <span className="admin-eyebrow">
            PARKSMART FEST / OPERATIONS · {session.operator}
          </span>
          <h1>Admin Dashboard</h1>
          <p>
            Manage zones, QR gate check-ins, entry/exit, real analytics,
            waitlist, safety reports, and announcements.
          </p>
        </div>

        <div className="admin-header-actions">
          <DataModeBadge />
          <button type="button" className="admin-signout-btn" onClick={handleSignOut}>
            Sign Out
          </button>
          <button type="button" className="back-button" onClick={onBack}>
            ← Visitor Dashboard
          </button>
        </div>
      </header>

      {feedback && (
        <StatusBanner
          variant={feedback.variant}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <section className="admin-stats admin-stats-six">
        <div className="admin-stat">
          <span>Parking Zones</span>
          <h2>{summary.totalZones}</h2>
        </div>
        <div className="admin-stat">
          <span>Available</span>
          <h2 className="admin-green">{summary.availableSlots}</h2>
        </div>
        <div className="admin-stat">
          <span>Occupied</span>
          <h2 className="admin-orange">{summary.occupiedSlots}</h2>
        </div>
        <div className="admin-stat">
          <span>Checked In</span>
          <h2 className="admin-blue">{currentlyParked.length}</h2>
        </div>
        <div className="admin-stat">
          <span>Waitlist Active</span>
          <h2>{activeWaitlistCount}</h2>
        </div>
        <div className="admin-stat">
          <span>Occupancy %</span>
          <h2>{summary.occupancyPercentage}%</h2>
        </div>
      </section>

      <nav className="admin-tabs" aria-label="Admin sections">
        <button
          type="button"
          className={activeTab === 'zones' ? 'active' : ''}
          onClick={() => setActiveTab('zones')}
        >
          Zones ({locations.length})
        </button>
        <button
          type="button"
          className={activeTab === 'gate' ? 'active' : ''}
          onClick={() => setActiveTab('gate')}
        >
          Gate &amp; QR Check-In ({currentlyParked.length})
        </button>
        <button
          type="button"
          className={activeTab === 'analytics' ? 'active' : ''}
          onClick={() => setActiveTab('analytics')}
        >
          Analytics
        </button>
        <button
          type="button"
          className={activeTab === 'slots' ? 'active' : ''}
          onClick={() => setActiveTab('slots')}
        >
          Visual Slots
        </button>
        <button
          type="button"
          className={activeTab === 'cameras' ? 'active' : ''}
          onClick={() => setActiveTab('cameras')}
        >
          Cameras &amp; CV
        </button>
        <button
          type="button"
          className={activeTab === 'reservations' ? 'active' : ''}
          onClick={() => setActiveTab('reservations')}
        >
          Reservations ({analytics.activeReservations})
        </button>
        <button
          type="button"
          className={activeTab === 'waitlist' ? 'active' : ''}
          onClick={() => setActiveTab('waitlist')}
        >
          Waitlist ({activeWaitlistCount})
        </button>
        <button
          type="button"
          className={activeTab === 'safety' ? 'active' : ''}
          onClick={() => setActiveTab('safety')}
        >
          Safety &amp; Alerts ({openReportsCount})
        </button>
        <button
          type="button"
          className={activeTab === 'form' ? 'active' : ''}
          onClick={() => {
            if (!editingMode) resetForm()
            setActiveTab('form')
          }}
        >
          {editingMode ? 'Edit Zone' : '+ Add Zone'}
        </button>
        <button
          type="button"
          className={activeTab === 'activity' ? 'active' : ''}
          onClick={() => setActiveTab('activity')}
        >
          Activity
        </button>
      </nav>

      {activeTab === 'zones' && (
        <section className="admin-section">
          <div className="admin-location-grid">
            {locations.map((location) => {
              const metrics = getZoneMetrics(location)
              const status = getZoneStatus(location)
              const activeInZone = reservations.filter(
                (r) =>
                  String(r.locationId) === String(location.id) &&
                  (r.status === 'Confirmed' || r.status === 'Checked In')
              ).length

              return (
                <article className="admin-location-card" key={location.id}>
                  <div className="admin-card-top">
                    <div>
                      <h3>{location.name}</h3>
                      <p className="admin-card-addr">{location.address}</p>
                    </div>
                    <span className={`status ${status.toLowerCase()}`}>
                      {status}
                    </span>
                  </div>

                  <div className="admin-availability">
                    <div>
                      <span>Available</span>
                      <strong className="admin-green">
                        {metrics.availableSlots}
                      </strong>
                    </div>
                    <div>
                      <span>Occupied</span>
                      <strong>{metrics.occupiedSlots}</strong>
                    </div>
                    <div>
                      <span>Reserved</span>
                      <strong className="admin-blue">
                        {metrics.reservedSlots}
                      </strong>
                    </div>
                    <div>
                      <span>Occupancy</span>
                      <strong>{metrics.occupancyPercentage}%</strong>
                    </div>
                  </div>

                  <div className="occupancy-controls">
                    <button
                      type="button"
                      disabled={
                        busy || metrics.occupiedSlots <= metrics.reservedSlots
                      }
                      onClick={() => handleAdjustOccupancy(location, -1)}
                      title="Decrease occupied count (cannot drop below reserved slots)"
                    >
                      −
                    </button>
                    <span>Adjust walk-in occupancy</span>
                    <button
                      type="button"
                      disabled={busy || metrics.occupiedSlots >= metrics.totalSlots}
                      onClick={() => handleAdjustOccupancy(location, 1)}
                    >
                      +
                    </button>
                  </div>

                  <div className="occupancy-controls">
                    <button
                      type="button"
                      disabled={busy || (location.queueLengthVehicles ?? 0) === 0}
                      onClick={() => handleAdjustQueue(location, -2)}
                    >
                      −
                    </button>
                    <span>
                      QueueSense: <strong>{location.queueLengthVehicles ?? 0}</strong> cars (~
                      {location.estimatedWaitMinutes ?? 0}m)
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAdjustQueue(location, 2)}
                    >
                      +
                    </button>
                  </div>

                  <div className="admin-inline-selects">
                    <label>
                      Zone status
                      <select
                        value={location.status || 'open'}
                        disabled={busy}
                        onChange={(event) =>
                          handleZoneStatusChange(location, event.target.value)
                        }
                      >
                        <option value="open">Open</option>
                        <option value="blocked">Blocked</option>
                        <option value="maintenance">Maintenance</option>
                      </select>
                    </label>

                    <label>
                      Congestion (simulated)
                      <select
                        value={location.congestionLevel || 'Moderate'}
                        disabled={busy}
                        onChange={(event) =>
                          handleCongestionChange(location, event.target.value)
                        }
                      >
                        <option value="Low">Low</option>
                        <option value="Moderate">Moderate</option>
                        <option value="Heavy">Heavy</option>
                      </select>
                    </label>
                  </div>

                  <div className="admin-card-actions">
                    <button
                      type="button"
                      className="edit-location-btn"
                      onClick={() => startEditLocation(location)}
                    >
                      Edit Zone
                    </button>
                    <button
                      type="button"
                      className="delete-location"
                      disabled={busy}
                      onClick={() =>
                        setDeleteTarget({ ...location, activeInZone })
                      }
                    >
                      Delete
                    </button>
                  </div>
                </article>
              )
            })}
            <div className="admin-panel-card">
              <h3>FestCast Demand Outlook (18:00 Heuristic)</h3>
              <p className="admin-card-addr">
                Baseline heuristic (non-ML) estimate for evening peak demand.
              </p>
              <ul className="analytics-list">
                {adminForecast.zones.map((z) => (
                  <li key={`fc-${z.locationId}`}>
                    <span>{z.locationName}</span>
                    <strong>
                      ~{z.predictedOccupancyPct}% ({z.riskLevel} risk)
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'cameras' && (
        <section className="admin-section">
          <div className="admin-gate-grid">
            <div className="admin-panel-card">
              <div className="admin-slots-header">
                <div>
                  <h2>Manage Zone Cameras</h2>
                  <p>
                    Attach compatible IP camera / HLS / MP4 streams per zone.
                  </p>
                </div>
                <label className="admin-zone-select">
                  Zone
                  <select
                    value={activeCameraZone?.id ?? ''}
                    onChange={(e) => setCameraZoneId(e.target.value)}
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <form className="gate-walkin-form" onSubmit={handleAddCamera}>
                <label>
                  Camera label *
                  <input
                    type="text"
                    placeholder="Example: Main Entrance Gate Cam"
                    value={cameraName}
                    onChange={(e) => setCameraName(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Stream URL (MP4 / WebM / Image Snapshot) *
                  <input
                    type="url"
                    placeholder="https://example.com/stream.mp4"
                    value={cameraUrl}
                    onChange={(e) => setCameraUrl(e.target.value)}
                    required
                  />
                </label>
                <div className="gate-two-col">
                  <label>
                    Stream type
                    <select
                      value={cameraType}
                      onChange={(e) => setCameraType(e.target.value)}
                    >
                      <option value="video">Video Stream</option>
                      <option value="image">Image / MJPEG Snapshot</option>
                    </select>
                  </label>
                  <label>
                    Mount location
                    <select
                      value={cameraPosition}
                      onChange={(e) => setCameraPosition(e.target.value)}
                    >
                      <option value="Entrance Gate">Entrance Gate</option>
                      <option value="Central Driving Lane">Central Driving Lane</option>
                      <option value="Exit Gate">Exit Gate</option>
                    </select>
                  </label>
                </div>
                <button
                  type="submit"
                  className="add-location-button"
                  disabled={busy || !activeCameraZone}
                >
                  + Add Camera Stream
                </button>
              </form>
            </div>

            <div className="admin-panel-card">
              <h2>Configured Cameras ({activeCameraZone?.cameras?.length || 0})</h2>
              {!activeCameraZone?.cameras ||
              activeCameraZone.cameras.length === 0 ? (
                <p className="admin-empty">
                  No camera streams configured for {activeCameraZone?.name}. The
                  system honestly shows &ldquo;Camera feed unavailable&rdquo; until
                  connected.
                </p>
              ) : (
                <ul className="analytics-list">
                  {activeCameraZone.cameras.map((cam) => (
                    <li key={cam.id}>
                      <div>
                        <strong>{cam.name}</strong>
                        <small style={{ display: 'block', color: '#64786c' }}>
                          {cam.position} · {cam.type}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="delete-location compact-btn"
                        disabled={busy}
                        onClick={() => handleRemoveCamera(cam.id)}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {activeCameraZone && (
            <ParkingCameraSection location={activeCameraZone} />
          )}
        </section>
      )}

      {activeTab === 'gate' && (
        <section className="admin-section">
          <div className="admin-gate-grid">
            <div className="admin-panel-card">
              <h2>QR / Booking ID Check-In</h2>
              <p className="admin-card-addr">
                Enter a Booking ID (e.g. <code>PSF-20261220-XXXXXX</code>) or
                paste scanned QR payload (<code>PSF|...</code>).
              </p>

              <form className="gate-verify-form" onSubmit={handleVerifyBooking}>
                <input
                  type="text"
                  placeholder="Enter Booking ID or paste QR payload..."
                  value={scanInput}
                  onChange={(e) => setScanInput(e.target.value)}
                  required
                />
                <button type="submit" className="back-button" disabled={busy}>
                  Verify
                </button>
              </form>

              {verifyResult && (
                <div
                  className={`verify-card ${verifyResult.eligible ? 'verify-ok' : 'verify-blocked'}`}
                >
                  <div className="verify-top">
                    <strong>{verifyResult.booking.bookingId}</strong>
                    <span>{verifyResult.booking.status}</span>
                  </div>
                  <p>
                    {verifyResult.booking.visitorName} ·{' '}
                    {verifyResult.booking.vehicleType} (
                    {verifyResult.booking.vehicleNumber})
                  </p>
                  <p>
                    {verifyResult.booking.locationName}
                    {verifyResult.booking.slotId
                      ? ` · Slot ${verifyResult.booking.slotId}`
                      : ''}{' '}
                    · {verifyResult.booking.arrivalDate}{' '}
                    {verifyResult.booking.arrivalTime}
                  </p>
                  <p className="verify-reason">{verifyResult.reason}</p>

                  {verifyResult.eligible && (
                    <button
                      type="button"
                      className="add-location-button"
                      disabled={busy}
                      onClick={() => handleCheckIn()}
                    >
                      Mark Vehicle Checked In →
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="admin-panel-card">
              <h2>Register Walk-In Vehicle Entry</h2>
              <p className="admin-card-addr">
                Record unreserved gate arrivals; increments zone occupancy
                safely within total capacity.
              </p>

              <form className="gate-walkin-form" onSubmit={handleRegisterWalkIn}>
                <label>
                  Parking zone
                  <select
                    value={walkInZone?.id ?? ''}
                    onChange={(e) => {
                      setWalkInZoneId(e.target.value)
                      setWalkInSlotId('')
                    }}
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name} ({getZoneMetrics(loc).availableSlots} free)
                      </option>
                    ))}
                  </select>
                </label>

                <div className="gate-two-col">
                  <label>
                    Vehicle registration *
                    <input
                      type="text"
                      placeholder="AP05AB1234"
                      value={walkInPlate}
                      onChange={(e) => setWalkInPlate(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    Vehicle type
                    <select
                      value={walkInType}
                      onChange={(e) => setWalkInType(e.target.value)}
                    >
                      {VEHICLE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="gate-two-col">
                  <label>
                    Visitor name (optional)
                    <input
                      type="text"
                      placeholder="Walk-In Visitor"
                      value={walkInName}
                      onChange={(e) => setWalkInName(e.target.value)}
                    />
                  </label>
                  <label>
                    Assign slot (optional)
                    <select
                      value={walkInSlotId}
                      onChange={(e) => setWalkInSlotId(e.target.value)}
                    >
                      <option value="">Zone general pool</option>
                      {walkInOpenSlots.map((slot) => (
                        <option key={slot.id} value={slot.id}>
                          {slot.id} ({slot.slotCategory})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <button
                  type="submit"
                  className="add-location-button"
                  disabled={busy}
                >
                  + Register Entry &amp; Check In
                </button>
              </form>
            </div>
          </div>

          <div className="admin-panel-card gate-list-card">
            <h2>Currently Parked Vehicles ({currentlyParked.length})</h2>
            {currentlyParked.length === 0 ? (
              <p className="admin-empty">
                No vehicles are currently checked in.
              </p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Vehicle</th>
                      <th>Visitor</th>
                      <th>Zone / Slot</th>
                      <th>Checked In</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentlyParked.map((entry) => {
                      const parkedMs = entry.checkedInAt
                        ? Date.now() - new Date(entry.checkedInAt).getTime()
                        : 0
                      const overstay = parkedMs > 3 * 60 * 60 * 1000
                      return (
                      <tr key={entry.bookingId}>
                        <td>
                          <code>{entry.bookingId}</code>
                          {overstay && (
                            <span className="overstay-pill">Overstay &gt;3h</span>
                          )}
                        </td>
                        <td>
                          {entry.vehicleType} ({entry.vehicleNumber})
                        </td>
                        <td>{entry.visitorName}</td>
                        <td>
                          {entry.locationName}
                          {entry.slotId ? ` · ${entry.slotId}` : ''}
                        </td>
                        <td>
                          {entry.checkedInAt
                            ? new Date(entry.checkedInAt).toLocaleTimeString()
                            : '—'}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="edit-location-btn compact-btn"
                            disabled={busy}
                            onClick={() => handleCheckOut(entry.bookingId)}
                          >
                            Check Out
                          </button>
                        </td>
                      </tr>
                    )})}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="admin-panel-card gate-list-card">
            <div className="admin-slots-header">
              <div>
                <h2>SlotGuard Overdue Reservations ({overdueBookings.length})</h2>
                <p className="admin-card-addr">
                  Confirmed bookings whose arrival window has elapsed without
                  check-in.
                </p>
              </div>
              {overdueBookings.length > 0 && (
                <button
                  type="button"
                  className="delete-location compact-btn"
                  disabled={busy}
                  onClick={handleReleaseAllOverdue}
                >
                  Release All Overdue ({overdueBookings.length})
                </button>
              )}
            </div>
            {overdueBookings.length === 0 ? (
              <p className="admin-empty">No overdue reservations right now.</p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Booking ID</th>
                      <th>Visitor</th>
                      <th>Vehicle</th>
                      <th>Zone / Slot</th>
                      <th>Scheduled</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {overdueBookings.map((booking) => (
                      <tr key={booking.bookingId}>
                        <td>
                          <code>{booking.bookingId}</code>
                        </td>
                        <td>{booking.visitorName}</td>
                        <td>{booking.vehicleNumber}</td>
                        <td>
                          {booking.locationName}
                          {booking.slotId ? ` · ${booking.slotId}` : ''}
                        </td>
                        <td>
                          {booking.arrivalDate} {booking.arrivalTime}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="delete-location compact-btn"
                            disabled={busy}
                            onClick={() => {
                              setCancelReason('Overdue / no-show release (admin)')
                              setCancelTarget(booking)
                            }}
                          >
                            Release Overdue
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="admin-panel-card">
              <h3>FestCast Demand Outlook (18:00 Heuristic)</h3>
              <p className="admin-card-addr">
                Baseline heuristic (non-ML) estimate for evening peak demand.
              </p>
              <ul className="analytics-list">
                {adminForecast.zones.map((z) => (
                  <li key={`fc-${z.locationId}`}>
                    <span>{z.locationName}</span>
                    <strong>
                      ~{z.predictedOccupancyPct}% ({z.riskLevel} risk)
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'cameras' && (
        <section className="admin-section">
          <div className="admin-gate-grid">
            <div className="admin-panel-card">
              <div className="admin-slots-header">
                <div>
                  <h2>Manage Zone Cameras</h2>
                  <p>
                    Attach compatible IP camera / HLS / MP4 streams per zone.
                  </p>
                </div>
                <label className="admin-zone-select">
                  Zone
                  <select
                    value={activeCameraZone?.id ?? ''}
                    onChange={(e) => setCameraZoneId(e.target.value)}
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <form className="gate-walkin-form" onSubmit={handleAddCamera}>
                <label>
                  Camera label *
                  <input
                    type="text"
                    placeholder="Example: Main Entrance Gate Cam"
                    value={cameraName}
                    onChange={(e) => setCameraName(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Stream URL (MP4 / WebM / Image Snapshot) *
                  <input
                    type="url"
                    placeholder="https://example.com/stream.mp4"
                    value={cameraUrl}
                    onChange={(e) => setCameraUrl(e.target.value)}
                    required
                  />
                </label>
                <div className="gate-two-col">
                  <label>
                    Stream type
                    <select
                      value={cameraType}
                      onChange={(e) => setCameraType(e.target.value)}
                    >
                      <option value="video">Video Stream</option>
                      <option value="image">Image / MJPEG Snapshot</option>
                    </select>
                  </label>
                  <label>
                    Mount location
                    <select
                      value={cameraPosition}
                      onChange={(e) => setCameraPosition(e.target.value)}
                    >
                      <option value="Entrance Gate">Entrance Gate</option>
                      <option value="Central Driving Lane">Central Driving Lane</option>
                      <option value="Exit Gate">Exit Gate</option>
                    </select>
                  </label>
                </div>
                <button
                  type="submit"
                  className="add-location-button"
                  disabled={busy || !activeCameraZone}
                >
                  + Add Camera Stream
                </button>
              </form>
            </div>

            <div className="admin-panel-card">
              <h2>Configured Cameras ({activeCameraZone?.cameras?.length || 0})</h2>
              {!activeCameraZone?.cameras ||
              activeCameraZone.cameras.length === 0 ? (
                <p className="admin-empty">
                  No camera streams configured for {activeCameraZone?.name}. The
                  system honestly shows &ldquo;Camera feed unavailable&rdquo; until
                  connected.
                </p>
              ) : (
                <ul className="analytics-list">
                  {activeCameraZone.cameras.map((cam) => (
                    <li key={cam.id}>
                      <div>
                        <strong>{cam.name}</strong>
                        <small style={{ display: 'block', color: '#64786c' }}>
                          {cam.position} · {cam.type}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="delete-location compact-btn"
                        disabled={busy}
                        onClick={() => handleRemoveCamera(cam.id)}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {activeCameraZone && (
            <ParkingCameraSection location={activeCameraZone} />
          )}
        </section>
      )}

      {activeTab === 'analytics' && (
        <section className="admin-section">
          <div className="analytics-notice" role="note">
            <strong>Actual Stored Data Only:</strong> All figures below are
            computed directly from stored zone records and reservation entries —
            zero synthetic analytics are generated.
          </div>

          <div className="analytics-kpis">
            <div className="admin-stat">
              <span>Total Reservations</span>
              <h2>{analytics.totalReservations}</h2>
            </div>
            <div className="admin-stat">
              <span>Active (Confirmed)</span>
              <h2 className="admin-green">{analytics.activeReservations}</h2>
            </div>
            <div className="admin-stat">
              <span>Checked-In Vehicles</span>
              <h2 className="admin-blue">{analytics.checkedInVehicles}</h2>
            </div>
            <div className="admin-stat">
              <span>Checked-Out Vehicles</span>
              <h2>{analytics.checkedOutVehicles}</h2>
            </div>
            <div className="admin-stat">
              <span>Cancelled</span>
              <h2 className="admin-orange">{analytics.cancelledReservations}</h2>
            </div>
          </div>

          <div className="analytics-grid">
            <div className="admin-panel-card">
              <h3>Parking Occupancy by Zone</h3>
              <div className="analytics-bars">
                {analytics.occupancyByZone.map((zone) => (
                  <div key={zone.locationId} className="analytics-bar-row">
                    <div className="analytics-bar-head">
                      <strong>{zone.locationName}</strong>
                      <span>
                        {zone.occupiedSlots}/{zone.totalSlots} (
                        {zone.occupancyPercentage}%)
                      </span>
                    </div>
                    <div className="analytics-track">
                      <div
                        className="analytics-fill"
                        style={{ width: `${zone.occupancyPercentage}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="admin-panel-card">
              <h3>Most Popular Parking Zones</h3>
              {analytics.popularZones.length === 0 ? (
                <p className="admin-empty">
                  No reservations recorded yet to rank zone popularity.
                </p>
              ) : (
                <ul className="analytics-list">
                  {analytics.popularZones.map((zone, idx) => (
                    <li key={zone.locationId}>
                      <span>
                        #{idx + 1} {zone.locationName}
                      </span>
                      <strong>{zone.reservationCount} booking(s)</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="admin-panel-card">
              <h3>Peak Reservation Periods</h3>
              {analytics.peakPeriods.length === 0 ? (
                <p className="admin-empty">
                  Peak hours will appear once reservations are stored.
                </p>
              ) : (
                <ul className="analytics-list">
                  {analytics.peakPeriods.map((period) => (
                    <li key={period.hourLabel}>
                      <span>{period.hourLabel} arrival slot</span>
                      <strong>{period.count} reservation(s)</strong>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="admin-panel-card">
              <h3>Historical Reservation Trends</h3>
              {analytics.historicalTrends.length === 0 ? (
                <p className="admin-empty">
                  Daily trend counts will populate from stored reservations.
                </p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Total</th>
                        <th>Confirmed</th>
                        <th>Checked In</th>
                        <th>Checked Out</th>
                        <th>Cancelled</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.historicalTrends.map((row) => (
                        <tr key={row.date}>
                          <td>{row.date}</td>
                          <td>{row.total}</td>
                          <td>{row.confirmed}</td>
                          <td>{row.checkedIn}</td>
                          <td>{row.checkedOut}</td>
                          <td>{row.cancelled}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="admin-panel-card">
              <h3>FestCast Demand Outlook (18:00 Heuristic)</h3>
              <p className="admin-card-addr">
                Baseline heuristic (non-ML) estimate for evening peak demand.
              </p>
              <ul className="analytics-list">
                {adminForecast.zones.map((z) => (
                  <li key={`fc-${z.locationId}`}>
                    <span>{z.locationName}</span>
                    <strong>
                      ~{z.predictedOccupancyPct}% ({z.riskLevel} risk)
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'cameras' && (
        <section className="admin-section">
          <div className="admin-gate-grid">
            <div className="admin-panel-card">
              <div className="admin-slots-header">
                <div>
                  <h2>Manage Zone Cameras</h2>
                  <p>
                    Attach compatible IP camera / HLS / MP4 streams per zone.
                  </p>
                </div>
                <label className="admin-zone-select">
                  Zone
                  <select
                    value={activeCameraZone?.id ?? ''}
                    onChange={(e) => setCameraZoneId(e.target.value)}
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <form className="gate-walkin-form" onSubmit={handleAddCamera}>
                <label>
                  Camera label *
                  <input
                    type="text"
                    placeholder="Example: Main Entrance Gate Cam"
                    value={cameraName}
                    onChange={(e) => setCameraName(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Stream URL (MP4 / WebM / Image Snapshot) *
                  <input
                    type="url"
                    placeholder="https://example.com/stream.mp4"
                    value={cameraUrl}
                    onChange={(e) => setCameraUrl(e.target.value)}
                    required
                  />
                </label>
                <div className="gate-two-col">
                  <label>
                    Stream type
                    <select
                      value={cameraType}
                      onChange={(e) => setCameraType(e.target.value)}
                    >
                      <option value="video">Video Stream</option>
                      <option value="image">Image / MJPEG Snapshot</option>
                    </select>
                  </label>
                  <label>
                    Mount location
                    <select
                      value={cameraPosition}
                      onChange={(e) => setCameraPosition(e.target.value)}
                    >
                      <option value="Entrance Gate">Entrance Gate</option>
                      <option value="Central Driving Lane">Central Driving Lane</option>
                      <option value="Exit Gate">Exit Gate</option>
                    </select>
                  </label>
                </div>
                <button
                  type="submit"
                  className="add-location-button"
                  disabled={busy || !activeCameraZone}
                >
                  + Add Camera Stream
                </button>
              </form>
            </div>

            <div className="admin-panel-card">
              <h2>Configured Cameras ({activeCameraZone?.cameras?.length || 0})</h2>
              {!activeCameraZone?.cameras ||
              activeCameraZone.cameras.length === 0 ? (
                <p className="admin-empty">
                  No camera streams configured for {activeCameraZone?.name}. The
                  system honestly shows &ldquo;Camera feed unavailable&rdquo; until
                  connected.
                </p>
              ) : (
                <ul className="analytics-list">
                  {activeCameraZone.cameras.map((cam) => (
                    <li key={cam.id}>
                      <div>
                        <strong>{cam.name}</strong>
                        <small style={{ display: 'block', color: '#64786c' }}>
                          {cam.position} · {cam.type}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="delete-location compact-btn"
                        disabled={busy}
                        onClick={() => handleRemoveCamera(cam.id)}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {activeCameraZone && (
            <ParkingCameraSection location={activeCameraZone} />
          )}
        </section>
      )}

      {activeTab === 'slots' && (
        <section className="admin-section admin-panel-card">
          <div className="admin-slots-header">
            <div>
              <h2>Visual Parking Facility Layout</h2>
              <p>
                Click any bay in the facility layout below to inspect its status
                or mark it available, occupied, reserved, or blocked.
              </p>
            </div>
            <label className="admin-zone-select">
              Zone
              <select
                value={selectedSlotZone?.id ?? ''}
                onChange={(event) => setSlotZoneId(event.target.value)}
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {selectedSlotZone && (
            <>
              <ParkingLotCanvas
                location={selectedSlotZone}
                slots={visualSlots}
                selectedSlotId={adminSelectedSlotId}
                allowSelectingAnySlot={true}
                onSelectSlot={(slot) => setAdminSelectedSlotId(slot.id)}
              />

              {(() => {
                const inspectedSlot =
                  visualSlots.find((s) => s.id === adminSelectedSlotId) ||
                  visualSlots[0]
                if (!inspectedSlot) return null
                const activeSlotBooking = reservations.find(
                  (b) =>
                    String(b.locationId) === String(selectedSlotZone.id) &&
                    b.slotId === inspectedSlot.id &&
                    (b.status === 'Confirmed' || b.status === 'Checked In')
                )

                return (
                  <div className="admin-slot-inspector">
                    <div>
                      <strong>
                        Selected Bay: {inspectedSlot.id} ({inspectedSlot.slotCategory})
                      </strong>
                      <span>
                        Current status: <b>{inspectedSlot.status}</b>
                        {activeSlotBooking
                          ? ` · Booking ${activeSlotBooking.bookingId} (${activeSlotBooking.vehicleNumber})`
                          : ''}
                      </span>
                    </div>

                    <div className="admin-slot-inspector-actions">
                      <button
                        type="button"
                        className="slot-btn-available"
                        disabled={busy || inspectedSlot.status === 'available'}
                        onClick={() =>
                          handleSlotStatusUpdate(inspectedSlot.id, 'available')
                        }
                      >
                        Mark Available
                      </button>
                      <button
                        type="button"
                        className="slot-btn-occupied"
                        disabled={busy || inspectedSlot.status === 'occupied'}
                        onClick={() =>
                          handleSlotStatusUpdate(inspectedSlot.id, 'occupied')
                        }
                      >
                        Mark Occupied
                      </button>
                      <button
                        type="button"
                        className="slot-btn-reserved"
                        disabled={busy || inspectedSlot.status === 'reserved'}
                        onClick={() =>
                          handleSlotStatusUpdate(inspectedSlot.id, 'reserved')
                        }
                      >
                        Mark Reserved
                      </button>
                      <button
                        type="button"
                        className="slot-btn-blocked"
                        disabled={busy || inspectedSlot.status === 'blocked'}
                        onClick={() =>
                          handleSlotStatusUpdate(inspectedSlot.id, 'blocked')
                        }
                      >
                        Report Blocked
                      </button>
                    </div>
                  </div>
                )
              })()}
            </>
          )}
        </section>
      )}

      {activeTab === 'reservations' && (
        <section className="admin-section admin-panel-card">
          <h2>Manage Reservations</h2>
          <div className="admin-res-filters">
            <input
              type="text"
              placeholder="Search booking ID, name, plate, zone..."
              value={bookingSearch}
              onChange={(event) => setBookingSearch(event.target.value)}
            />
            <select
              value={bookingFilter}
              onChange={(event) => setBookingFilter(event.target.value)}
            >
              <option value="All">All statuses</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Checked In">Checked In</option>
              <option value="Checked Out">Checked Out</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          {filteredBookings.length === 0 ? (
            <p className="admin-empty">No reservations match your filters.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Booking ID</th>
                    <th>Visitor</th>
                    <th>Zone / Slot</th>
                    <th>Vehicle</th>
                    <th>Arrival</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBookings.map((booking) => (
                    <tr key={booking.bookingId}>
                      <td>
                        <code>{booking.bookingId}</code>
                      </td>
                      <td>{booking.visitorName}</td>
                      <td>
                        {booking.locationName}
                        {booking.slotId ? ` · ${booking.slotId}` : ''}
                      </td>
                      <td>
                        {booking.vehicleType} ({booking.vehicleNumber})
                      </td>
                      <td>
                        {booking.arrivalDate} {booking.arrivalTime}
                      </td>
                      <td>
                        <span
                          className={`status ${
                            booking.status === 'Confirmed'
                              ? 'available'
                              : booking.status === 'Checked In'
                                ? 'limited'
                                : 'maintenance'
                          }`}
                        >
                          {booking.status}
                        </span>
                      </td>
                      <td>
                        <div className="table-action-row">
                          {booking.status === 'Confirmed' && (
                            <>
                              <button
                                type="button"
                                className="edit-location-btn compact-btn"
                                disabled={busy || isReservationOverdue(booking)}
                                onClick={() => handleCheckIn(booking.bookingId)}
                              >
                                Check In
                              </button>
                              <button
                                type="button"
                                className="delete-location compact-btn"
                                disabled={busy}
                                onClick={() => setCancelTarget(booking)}
                              >
                                Cancel
                              </button>
                            </>
                          )}
                          {booking.status === 'Checked In' && (
                            <button
                              type="button"
                              className="edit-location-btn compact-btn"
                              disabled={busy}
                              onClick={() => handleCheckOut(booking.bookingId)}
                            >
                              Check Out
                            </button>
                          )}
                          {booking.status !== 'Confirmed' &&
                            booking.status !== 'Checked In' && (
                              <span className="admin-muted">—</span>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'waitlist' && (
        <section className="admin-section admin-panel-card">
          <h2>Smart Parking Waitlist ({waitlist.length})</h2>
          {waitlist.length === 0 ? (
            <p className="admin-empty">No waitlist requests recorded yet.</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Pos</th>
                    <th>Visitor</th>
                    <th>Vehicle</th>
                    <th>Zone</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {waitlist.map((entry) => (
                    <tr key={entry.waitlistId}>
                      <td>
                        <code>{entry.waitlistId}</code>
                      </td>
                      <td>{entry.position ? `#${entry.position}` : '—'}</td>
                      <td>{entry.visitorName}</td>
                      <td>
                        {entry.vehicleType} ({entry.vehicleNumber})
                      </td>
                      <td>{entry.locationName}</td>
                      <td>{entry.status}</td>
                      <td>
                        {(entry.status === 'Waiting' ||
                          entry.status === 'Slot Available') && (
                          <button
                            type="button"
                            className="delete-location compact-btn"
                            disabled={busy}
                            onClick={() =>
                              handleAdminCancelWaitlist(entry.waitlistId)
                            }
                          >
                            Remove
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {activeTab === 'safety' && (
        <section className="admin-section">
          <div className="admin-gate-grid">
            <div className="admin-panel-card">
              <h2>Publish Admin Announcement</h2>
              <p className="admin-card-addr">
                Posts directly to the in-app Notification Center (SNS-ready
                contract; no external SMS/push connected).
              </p>
              <form
                className="gate-walkin-form"
                onSubmit={handlePublishAnnouncement}
              >
                <label>
                  Announcement title *
                  <input
                    type="text"
                    placeholder="Example: Gate B Shuttle Active"
                    value={announcementTitle}
                    onChange={(e) => setAnnouncementTitle(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Message *
                  <textarea
                    rows="3"
                    placeholder="Share parking updates or guidance with visitors..."
                    value={announcementMsg}
                    onChange={(e) => setAnnouncementMsg(e.target.value)}
                    required
                  />
                </label>
                <button
                  type="submit"
                  className="add-location-button"
                  disabled={busy}
                >
                  Publish Announcement
                </button>
              </form>
            </div>

            <div className="admin-panel-card">
              <h2>Safety &amp; Emergency Reports ({safetyReports.length})</h2>
              {safetyReports.length === 0 ? (
                <p className="admin-empty">
                  No visitor safety or accessibility reports submitted yet.
                </p>
              ) : (
                <div className="admin-reports-list">
                  {safetyReports.map((report) => (
                    <div key={report.reportId} className="admin-report-card">
                      <div className="verify-top">
                        <code>{report.reportId}</code>
                        <span className="status limited">{report.status}</span>
                      </div>
                      <strong>
                        {report.category.replace('_', ' ')} ·{' '}
                        {report.locationName}
                      </strong>
                      <p>{report.description}</p>
                      <div className="admin-report-controls">
                        <input
                          type="text"
                          placeholder="Resolution / action note..."
                          value={resolutionNotes[report.reportId] ?? report.resolutionNote ?? ''}
                          onChange={(e) =>
                            setResolutionNotes((prev) => ({
                              ...prev,
                              [report.reportId]: e.target.value
                            }))
                          }
                        />
                        <select
                          aria-label={`Status for report ${report.reportId}`}
                          value={report.status}
                          disabled={busy}
                          onChange={(e) =>
                            handleUpdateReportStatus(
                              report.reportId,
                              e.target.value
                            )
                          }
                        >
                          <option value="Open">Open</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Resolved">Resolved</option>
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="admin-panel-card">
              <h3>FestCast Demand Outlook (18:00 Heuristic)</h3>
              <p className="admin-card-addr">
                Baseline heuristic (non-ML) estimate for evening peak demand.
              </p>
              <ul className="analytics-list">
                {adminForecast.zones.map((z) => (
                  <li key={`fc-${z.locationId}`}>
                    <span>{z.locationName}</span>
                    <strong>
                      ~{z.predictedOccupancyPct}% ({z.riskLevel} risk)
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'cameras' && (
        <section className="admin-section">
          <div className="admin-gate-grid">
            <div className="admin-panel-card">
              <div className="admin-slots-header">
                <div>
                  <h2>Manage Zone Cameras</h2>
                  <p>
                    Attach compatible IP camera / HLS / MP4 streams per zone.
                  </p>
                </div>
                <label className="admin-zone-select">
                  Zone
                  <select
                    value={activeCameraZone?.id ?? ''}
                    onChange={(e) => setCameraZoneId(e.target.value)}
                  >
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <form className="gate-walkin-form" onSubmit={handleAddCamera}>
                <label>
                  Camera label *
                  <input
                    type="text"
                    placeholder="Example: Main Entrance Gate Cam"
                    value={cameraName}
                    onChange={(e) => setCameraName(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Stream URL (MP4 / WebM / Image Snapshot) *
                  <input
                    type="url"
                    placeholder="https://example.com/stream.mp4"
                    value={cameraUrl}
                    onChange={(e) => setCameraUrl(e.target.value)}
                    required
                  />
                </label>
                <div className="gate-two-col">
                  <label>
                    Stream type
                    <select
                      value={cameraType}
                      onChange={(e) => setCameraType(e.target.value)}
                    >
                      <option value="video">Video Stream</option>
                      <option value="image">Image / MJPEG Snapshot</option>
                    </select>
                  </label>
                  <label>
                    Mount location
                    <select
                      value={cameraPosition}
                      onChange={(e) => setCameraPosition(e.target.value)}
                    >
                      <option value="Entrance Gate">Entrance Gate</option>
                      <option value="Central Driving Lane">Central Driving Lane</option>
                      <option value="Exit Gate">Exit Gate</option>
                    </select>
                  </label>
                </div>
                <button
                  type="submit"
                  className="add-location-button"
                  disabled={busy || !activeCameraZone}
                >
                  + Add Camera Stream
                </button>
              </form>
            </div>

            <div className="admin-panel-card">
              <h2>Configured Cameras ({activeCameraZone?.cameras?.length || 0})</h2>
              {!activeCameraZone?.cameras ||
              activeCameraZone.cameras.length === 0 ? (
                <p className="admin-empty">
                  No camera streams configured for {activeCameraZone?.name}. The
                  system honestly shows &ldquo;Camera feed unavailable&rdquo; until
                  connected.
                </p>
              ) : (
                <ul className="analytics-list">
                  {activeCameraZone.cameras.map((cam) => (
                    <li key={cam.id}>
                      <div>
                        <strong>{cam.name}</strong>
                        <small style={{ display: 'block', color: '#64786c' }}>
                          {cam.position} · {cam.type}
                        </small>
                      </div>
                      <button
                        type="button"
                        className="delete-location compact-btn"
                        disabled={busy}
                        onClick={() => handleRemoveCamera(cam.id)}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {activeCameraZone && (
            <ParkingCameraSection location={activeCameraZone} />
          )}
        </section>
      )}

      {activeTab === 'form' && (
        <section className="admin-section add-location-section">
          <div className="admin-form-head">
            <div>
              <h2>{editingMode ? 'Edit Parking Zone' : 'Add New Parking Zone'}</h2>
              <p>Configure capacity, coordinates, status, vehicles, and AccessPark bays.</p>
            </div>
            {editingMode && (
              <button
                type="button"
                className="admin-signout-btn"
                onClick={() => {
                  resetForm()
                  setActiveTab('zones')
                }}
              >
                Cancel Edit
              </button>
            )}
          </div>

          <form className="add-location-form" onSubmit={handleSaveLocation}>
            <label>
              Parking Name *
              <input
                value={formState.name}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="Example: East Gate Parking"
                required
              />
            </label>

            <label>
              Address *
              <input
                value={formState.address}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, address: e.target.value }))
                }
                placeholder="Address or demo label"
                required
              />
            </label>

            <label>
              Total Slots *
              <input
                type="number"
                min="1"
                step="1"
                value={formState.totalSlots}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, totalSlots: e.target.value }))
                }
                required
              />
            </label>

            <label>
              Occupied Slots *
              <input
                type="number"
                min="0"
                step="1"
                value={formState.occupiedSlots}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, occupiedSlots: e.target.value }))
                }
                required
              />
            </label>

            <label>
              Distance Label *
              <input
                value={formState.distance}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, distance: e.target.value }))
                }
                placeholder="Example: 0.9 km"
                required
              />
            </label>

            <label>
              Nearest Entrance
              <select
                value={formState.nearestEntrance}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    nearestEntrance: e.target.value
                  }))
                }
              >
                {FESTIVAL_ENTRANCES.filter(
                  (e) => e !== 'Any nearby entrance'
                ).map((entrance) => (
                  <option key={entrance} value={entrance}>
                    {entrance}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Latitude *
              <input
                type="number"
                step="any"
                value={formState.lat}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, lat: e.target.value }))
                }
                required
              />
            </label>

            <label>
              Longitude *
              <input
                type="number"
                step="any"
                value={formState.lng}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, lng: e.target.value }))
                }
                required
              />
            </label>

            <label>
              Zone Status
              <select
                value={formState.status}
                onChange={(e) =>
                  setFormState((p) => ({ ...p, status: e.target.value }))
                }
              >
                <option value="open">Open</option>
                <option value="blocked">Blocked</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </label>

            <label>
              Entrance Congestion (simulated)
              <select
                value={formState.congestionLevel}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    congestionLevel: e.target.value
                  }))
                }
              >
                <option value="Low">Low</option>
                <option value="Moderate">Moderate</option>
                <option value="Heavy">Heavy</option>
              </select>
            </label>

            {formState.status !== 'open' && (
              <label className="span-two">
                Blocked / Maintenance Reason
                <input
                  value={formState.blockedReason}
                  onChange={(e) =>
                    setFormState((p) => ({
                      ...p,
                      blockedReason: e.target.value
                    }))
                  }
                  placeholder="Example: Waterlogging near gate"
                />
              </label>
            )}

            <label className="span-two">
              Special vehicle bay notes (comma-separated)
              <input
                value={formState.specialVehiclesText}
                onChange={(e) =>
                  setFormState((p) => ({
                    ...p,
                    specialVehiclesText: e.target.value
                  }))
                }
                placeholder="Example: EV-ready bay (demo), Oversized van bay (demo)"
              />
            </label>

            <div className="span-two admin-checks-group">
              <span className="admin-checks-title">Supported vehicle types</span>
              <div className="admin-checks-row">
                {VEHICLE_CATEGORIES.map((category) => (
                  <label key={category} className="admin-inline-check">
                    <input
                      type="checkbox"
                      checked={formState.vehicleTypes.includes(category)}
                      onChange={() => toggleVehicleCategory(category)}
                    />
                    {category}
                  </label>
                ))}
              </div>
            </div>

            <div className="span-two admin-checks-row">
              <label className="admin-inline-check">
                <input
                  type="checkbox"
                  checked={formState.accessible}
                  onChange={(e) =>
                    setFormState((p) => ({
                      ...p,
                      accessible: e.target.checked
                    }))
                  }
                />
                Accessible parking bays (demo)
              </label>

              <label className="admin-inline-check">
                <input
                  type="checkbox"
                  checked={formState.familyDropOff}
                  onChange={(e) =>
                    setFormState((p) => ({
                      ...p,
                      familyDropOff: e.target.checked
                    }))
                  }
                />
                Family drop-off area
              </label>

              <label className="admin-inline-check">
                <input
                  type="checkbox"
                  checked={formState.isDemoLocation}
                  onChange={(e) =>
                    setFormState((p) => ({
                      ...p,
                      isDemoLocation: e.target.checked
                    }))
                  }
                />
                Label coordinates as simulated demo location
              </label>
            </div>

            <button
              className="add-location-button span-two"
              type="submit"
              disabled={busy}
            >
              {busy
                ? 'Saving...'
                : editingMode
                  ? 'Save Zone Changes'
                  : '+ Add Parking Zone'}
            </button>
          </form>
        </section>
      )}

      {activeTab === 'activity' && (
        <section className="admin-section admin-panel-card">
          <div className="admin-slots-header">
            <div>
              <h2>System Activity Log</h2>
              <p>Tracks bookings, check-ins/outs, waitlist, safety reports, and zone updates.</p>
            </div>
            <button
              type="button"
              className="admin-signout-btn"
              onClick={fetchActivity}
              disabled={activityLoading}
            >
              {activityLoading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>

          {activityLog.length === 0 ? (
            <p className="admin-empty">
              No activity recorded yet. Changes to zones, slots, exits, or
              reservations will appear here.
            </p>
          ) : (
            <ul className="admin-activity-list">
              {activityLog.map((entry) => (
                <li key={entry.id}>
                  <span className="activity-type">{entry.type}</span>
                  <span className="activity-msg">{entry.message}</span>
                  <time>
                    {entry.timestamp
                      ? new Date(entry.timestamp).toLocaleString()
                      : ''}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete parking zone?"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}"?${
                deleteTarget.activeInZone > 0
                  ? ` This will also cancel ${deleteTarget.activeInZone} active reservation(s) in this zone.`
                  : ''
              }`
            : ''
        }
        confirmLabel="Yes, delete zone"
        cancelLabel="Cancel"
        variant="danger"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel reservation as admin?"
        message={
          cancelTarget
            ? `Cancel booking ${cancelTarget.bookingId} (${cancelTarget.visitorName}, ${cancelTarget.locationName}${
                cancelTarget.slotId ? `, slot ${cancelTarget.slotId}` : ''
              })? Reason: "${cancelReason}".`
            : ''
        }
        confirmLabel="Cancel booking"
        cancelLabel="Keep"
        variant="danger"
        onConfirm={handleConfirmCancelBooking}
        onCancel={() => setCancelTarget(null)}
      />

      {cancelTarget && (
        <div className="admin-cancel-reason-note">
          <label>
            Cancellation reason
            <input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
            />
          </label>
        </div>
      )}
    </div>
  )
}

export default AdminPanel
