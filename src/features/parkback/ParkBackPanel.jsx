import { useEffect, useMemo, useState } from 'react'
import { VEHICLE_CATEGORIES } from '../../data/parkingData'
import { buildVisualSlots } from '../../utils/parkingMetrics'
import ParkingLotCanvas from '../parking/ParkingLotCanvas'
import DataModeBadge from '../../components/common/DataModeBadge'
import StatusBanner from '../../components/common/StatusBanner'
import './ParkBackPanel.css'

function buildWalkBackSteps(zone, slotId) {
  if (!zone) return []
  const slotNum = slotId ? Number.parseInt(slotId.slice(1), 10) : null
  const row = Number.isFinite(slotNum) ? Math.floor((slotNum - 1) / 6) + 1 : null
  const col = Number.isFinite(slotNum) ? ((slotNum - 1) % 6) + 1 : null
  const wing = col !== null ? (col <= 3 ? 'Left Wing' : 'Right Wing') : 'Parking Wing'

  return [
    `Walk from the Festival Grounds toward ${zone.name} (${zone.address}).`,
    `Enter via the Pedestrian Walkway on the North-West side (kept separate from vehicle lanes).`,
    row
      ? `Follow the pedestrian corridor to Row ${row} (${wing}).`
      : 'Check row markers along the pedestrian walkway.',
    slotId
      ? `Your vehicle is recorded at Bay ${slotId} (highlighted in sky-blue on the layout below).`
      : 'Locate your vehicle in the general parking area.'
  ]
}

function ParkBackPanel({
  locations = [],
  reservations = [],
  parkedVehicles = [],
  onBack,
  onSaveParkedVehicle,
  onMarkRetrieved,
  onOpenSafeWalk,
  onOpenSmartParking
}) {
  const [locationId, setLocationId] = useState(
    locations[0]?.id ? String(locations[0].id) : ''
  )
  const [slotId, setSlotId] = useState('A01')
  const [vehicleNumber, setVehicleNumber] = useState('')
  const [vehicleType, setVehicleType] = useState('Car')
  const [note, setNote] = useState('')
  const [gpsReference, setGpsReference] = useState(null)
  const [gpsError, setGpsError] = useState('')
  const [gpsLoading, setGpsLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)

  useEffect(() => {
    if (!locationId && locations[0]?.id) {
      setLocationId(String(locations[0].id))
    }
  }, [locationId, locations])

  const activeParked = useMemo(
    () => parkedVehicles.filter((item) => item.status === 'Parked'),
    [parkedVehicles]
  )

  const retrievedHistory = useMemo(
    () => parkedVehicles.filter((item) => item.status === 'Retrieved'),
    [parkedVehicles]
  )

  const checkedInBookings = useMemo(
    () =>
      reservations.filter(
        (b) => b.status === 'Checked In' || b.status === 'Confirmed'
      ),
    [reservations]
  )

  const selectedZone = useMemo(
    () =>
      locations.find((loc) => String(loc.id) === String(locationId)) ||
      locations[0] ||
      null,
    [locations, locationId]
  )

  const selectedZoneSlots = useMemo(
    () => buildVisualSlots(selectedZone),
    [selectedZone]
  )

  const captureOutdoorGps = () => {
    if (!navigator.geolocation) {
      setGpsError('Browser geolocation is not supported on this device.')
      return
    }
    setGpsLoading(true)
    setGpsError('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsReference({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy)
        })
        setGpsLoading(false)
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'GPS permission denied. Bay number saving still works normally.'
            : `Unable to read GPS (${err.message}).`
        )
        setGpsLoading(false)
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleSaveManual = async (event) => {
    event.preventDefault()
    if (!selectedZone || !onSaveParkedVehicle) return
    setBusy(true)
    setFeedback(null)

    const res = await onSaveParkedVehicle({
      locationId: selectedZone.id,
      slotId: slotId || null,
      vehicleNumber: vehicleNumber.trim(),
      vehicleType,
      note: note.trim(),
      gpsReference
    })
    setBusy(false)

    if (res?.ok) {
      setFeedback({
        variant: 'success',
        message: `Saved ${selectedZone.name}${slotId ? ` · Bay ${slotId}` : ''} to ParkBack.`
      })
      setNote('')
      setVehicleNumber('')
      setGpsReference(null)
    } else {
      setFeedback({
        variant: 'error',
        message: res?.error?.message || 'Unable to save parked location.'
      })
    }
  }

  const handleSaveFromBooking = async (booking) => {
    if (!onSaveParkedVehicle) return
    setBusy(true)
    setFeedback(null)
    const res = await onSaveParkedVehicle({
      bookingId: booking.bookingId,
      locationId: booking.locationId,
      slotId: booking.slotId || null,
      vehicleNumber: booking.vehicleNumber,
      vehicleType: booking.vehicleType,
      note: `Linked to booking ${booking.bookingId}`
    })
    setBusy(false)
    if (res?.ok) {
      setFeedback({
        variant: 'success',
        message: `Saved booking ${booking.bookingId} to ParkBack.`
      })
    } else {
      setFeedback({
        variant: 'error',
        message: res?.error?.message || 'Unable to save booking to ParkBack.'
      })
    }
  }

  const handleRetrieve = async (parkedId) => {
    if (!onMarkRetrieved) return
    setBusy(true)
    setFeedback(null)
    const res = await onMarkRetrieved(parkedId)
    setBusy(false)
    if (res?.ok) {
      setFeedback({
        variant: 'success',
        message: 'Vehicle marked as retrieved. Have a safe trip!'
      })
    } else {
      setFeedback({
        variant: 'error',
        message: res?.error?.message || 'Unable to mark vehicle retrieved.'
      })
    }
  }

  return (
    <div className="parkback-page">
      {onBack && (
        <button type="button" className="parkback-back-btn" onClick={onBack}>
          ← Back
        </button>
      )}

      <header className="parkback-header">
        <div>
          <span className="parkback-eyebrow">
            PARKSMART FEST / PARKBACK — FIND MY PARKED VEHICLE
          </span>
          <h1>ParkBack Vehicle Locator</h1>
          <p>
            Save your exact parking zone and bay, inspect the saved facility
            layout, follow pedestrian walking directions back, and mark your
            vehicle retrieved when leaving.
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

      {/* Active Saved Parked Vehicle(s) */}
      {activeParked.map((record) => {
        const zone = locations.find(
          (loc) => String(loc.id) === String(record.locationId)
        )
        const slots = buildVisualSlots(zone)
        const steps = buildWalkBackSteps(zone, record.slotId)

        return (
          <section className="parkback-active-card" key={record.parkedId}>
            <div className="parkback-active-head">
              <div>
                <span className="parkback-eyebrow">CURRENTLY PARKED</span>
                <h2>
                  {record.locationName}
                  {record.slotId ? ` · Bay ${record.slotId}` : ''}
                </h2>
                <p>
                  {record.vehicleType}
                  {record.vehicleNumber ? ` (${record.vehicleNumber})` : ''} ·
                  Parked at{' '}
                  {record.parkedAt
                    ? new Date(record.parkedAt).toLocaleString()
                    : '—'}
                </p>
              </div>

              <div className="parkback-active-actions">
                {onOpenSmartParking && (
                  <button
                    type="button"
                    className="parkback-secondary-btn"
                    onClick={() =>
                      onOpenSmartParking(record.locationId, record.slotId)
                    }
                  >
                    Open Bay View
                  </button>
                )}
                {onOpenSafeWalk && (
                  <button
                    type="button"
                    className="parkback-secondary-btn"
                    onClick={() => onOpenSafeWalk(record.locationId, record.slotId)}
                  >
                    View SafeWalk &amp; SafeExit →
                  </button>
                )}
                <button
                  type="button"
                  className="parkback-retrieve-btn"
                  disabled={busy}
                  onClick={() => handleRetrieve(record.parkedId)}
                >
                  Mark Vehicle Retrieved ✓
                </button>
              </div>
            </div>

            {record.gpsReference && (
              <p className="parkback-gps-ref">
                Outdoor GPS reference saved: {record.gpsReference.latitude.toFixed(5)},{' '}
                {record.gpsReference.longitude.toFixed(5)} (~
                {record.gpsReference.accuracy}m accuracy · lot gate reference only)
              </p>
            )}

            {record.note && (
              <p className="parkback-note">Note: {record.note}</p>
            )}

            <div className="parkback-split">
              <div>
                <h3>Walking Directions Back to Your Vehicle</h3>
                <ol className="parkback-steps">
                  {steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                {zone && (
                  <a
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${zone.lat},${zone.lng}`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="parkback-maps-link"
                  >
                    Open zone location in Google Maps ↗
                  </a>
                )}
              </div>

              {zone && (
                <div>
                  <ParkingLotCanvas
                    location={zone}
                    slots={slots}
                    parkedSlotId={record.slotId}
                    selectedSlotId={record.slotId}
                    showWalkBackPath={true}
                    allowSelectingAnySlot={true}
                  />
                </div>
              )}
            </div>
          </section>
        )
      })}

      <div className="parkback-grid">
        <section className="parkback-card">
          <h2>Save Parked Vehicle Location</h2>
          <p>
            Parked just now? Record your zone and bay number so you can easily
            walk back after the festival.
          </p>

          <form className="parkback-form" onSubmit={handleSaveManual}>
            <label>
              Parking zone *
              <select
                value={selectedZone?.id ?? ''}
                onChange={(e) => setLocationId(e.target.value)}
              >
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="parkback-two-col">
              <label>
                Parking slot / bay
                <select
                  value={slotId}
                  onChange={(e) => setSlotId(e.target.value)}
                >
                  <option value="">General area (no bay number)</option>
                  {selectedZoneSlots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.id} ({s.slotCategory})
                    </option>
                  ))}
                </select>
              </label>

              <label>
                Vehicle type
                <select
                  value={vehicleType}
                  onChange={(e) => setVehicleType(e.target.value)}
                >
                  {VEHICLE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              Vehicle registration (optional)
              <input
                type="text"
                placeholder="Example: AP05AB1234"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
              />
            </label>

            <label>
              Landmark / floor note (optional)
              <input
                type="text"
                placeholder="Example: Near North light pole #4"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>

            <div className="parkback-gps-capture">
              <button
                type="button"
                className="parkback-secondary-btn"
                disabled={gpsLoading}
                onClick={captureOutdoorGps}
              >
                {gpsLoading
                  ? 'Reading GPS...'
                  : gpsReference
                    ? `📍 GPS Captured (~${gpsReference.accuracy}m)`
                    : '📍 Capture Outdoor GPS Reference (Optional)'}
              </button>
              <small>
                Records lot entrance GPS reference only (not indoor bay level).
              </small>
              {gpsError && <span className="parkback-gps-err">{gpsError}</span>}
            </div>

            <button
              type="submit"
              className="parkback-save-btn"
              disabled={busy || !selectedZone}
            >
              {busy ? 'Saving...' : 'Save Parked Location'}
            </button>
          </form>
        </section>

        <section className="parkback-card">
          <h2>Quick-Save from Active Reservations</h2>
          {checkedInBookings.length === 0 ? (
            <p className="parkback-empty">
              No active or checked-in reservations found. Save manually on the
              left or make a reservation first.
            </p>
          ) : (
            <ul className="parkback-booking-list">
              {checkedInBookings.map((b) => (
                <li key={b.bookingId}>
                  <div>
                    <strong>
                      {b.locationName}
                      {b.slotId ? ` · Bay ${b.slotId}` : ''}
                    </strong>
                    <small>
                      {b.bookingId} · {b.vehicleNumber} ({b.status})
                    </small>
                  </div>
                  <button
                    type="button"
                    className="parkback-secondary-btn"
                    disabled={busy}
                    onClick={() => handleSaveFromBooking(b)}
                  >
                    Save to ParkBack
                  </button>
                </li>
              ))}
            </ul>
          )}

          {retrievedHistory.length > 0 && (
            <div className="parkback-history">
              <h3>Retrieved Vehicles ({retrievedHistory.length})</h3>
              <ul>
                {retrievedHistory.slice(0, 5).map((item) => (
                  <li key={item.parkedId}>
                    <span>
                      {item.locationName}
                      {item.slotId ? ` · ${item.slotId}` : ''}
                      {item.vehicleNumber ? ` (${item.vehicleNumber})` : ''}
                    </span>
                    <small>
                      Retrieved{' '}
                      {item.retrievedAt
                        ? new Date(item.retrievedAt).toLocaleString()
                        : ''}
                    </small>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}

export default ParkBackPanel
