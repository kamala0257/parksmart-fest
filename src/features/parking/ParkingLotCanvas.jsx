import { useMemo } from 'react'
import { getBestAlternativeExit } from '../../utils/parkingMetrics'
import './SmartParkingView.css'

export const COL_X = [9, 24, 39, 61, 76, 91]
export const ROW_Y = [16, 33, 62, 79]
export const ROW_AISLE_Y = [24.5, 47.5, 49.5, 70.5]
export const ENTRANCE_POINT = { x: 50, y: 94 }
export const EXIT_POINT = { x: 50, y: 6 }

export function buildLaneRoutePoints(slot) {
  if (!slot) return [ENTRANCE_POINT]
  const targetX = COL_X[slot.col]
  const targetY = ROW_Y[slot.row]
  const laneY = ROW_AISLE_Y[slot.row]

  return [
    ENTRANCE_POINT,
    { x: 50, y: laneY },
    { x: targetX, y: laneY },
    { x: targetX, y: targetY }
  ]
}

export function buildTurnInstructions(slot, entranceName = 'Main Vehicle Entrance') {
  if (!slot) {
    return 'Select an available green bay (or your reserved blue bay) to preview aisle routing.'
  }
  const side = slot.col < 3 ? 'Left Wing' : 'Right Wing'
  const turn = slot.col < 3 ? 'Turn Left' : 'Turn Right'
  const bayTurn = slot.row % 2 === 0 ? 'Turn Right into bay' : 'Turn Left into bay'
  return `Enter ${entranceName} → Drive along Central Spine → ${turn} into Row ${slot.row + 1} (${side}) → ${bayTurn} ${slot.id} (illustrative).`
}

export function computePolylineSegments(points) {
  const segments = []
  let totalLength = 0

  for (let i = 0; i < points.length - 1; i += 1) {
    const start = points[i]
    const end = points[i + 1]
    const length = Math.hypot(end.x - start.x, end.y - start.y)
    if (length > 0) {
      const angleDeg = (Math.atan2(end.y - start.y, end.x - start.x) * 180) / Math.PI
      segments.push({ start, end, length, startDist: totalLength, angleDeg })
      totalLength += length
    }
  }

  return { segments, totalLength }
}

export function samplePolylineWithHeading(points, progressFraction) {
  if (points.length === 0) return { ...ENTRANCE_POINT, angleDeg: -90 }
  if (points.length === 1 || progressFraction <= 0) {
    return { ...points[0], angleDeg: -90 }
  }

  const { segments, totalLength } = computePolylineSegments(points)
  if (totalLength === 0) return { ...points[0], angleDeg: -90 }

  if (progressFraction >= 1) {
    const lastSeg = segments[segments.length - 1]
    return {
      ...points[points.length - 1],
      angleDeg: lastSeg ? lastSeg.angleDeg : -90
    }
  }

  const targetDist = totalLength * progressFraction
  for (const seg of segments) {
    if (targetDist <= seg.startDist + seg.length) {
      const localT = (targetDist - seg.startDist) / seg.length
      return {
        x: seg.start.x + (seg.end.x - seg.start.x) * localT,
        y: seg.start.y + (seg.end.y - seg.start.y) * localT,
        angleDeg: seg.angleDeg
      }
    }
  }

  return { ...points[points.length - 1], angleDeg: -90 }
}

/**
 * Shared bird's-eye parking facility visualization used by both
 * SmartParkingView (navigation + reservation) and AdminPanel (slot management).
 *
 * Color indicators:
 * - Green: Available
 * - Red: Occupied
 * - Blue: Reserved
 * - Yellow: Selected
 * - Grey: Unavailable / Blocked
 */
function ParkingLotCanvas({
  location,
  slots = [],
  selectedSlotId = null,
  userReservedSlotIds = [],
  parkedSlotId = null,
  allowSelectingAnySlot = false,
  navigating = false,
  progress = 0,
  vehicleFilter = 'All',
  accessibleOnly = false,
  evOnly = false,
  showWalkBackPath = false,
  onSelectSlot
}) {
  const userReservedSet = useMemo(
    () => new Set(userReservedSlotIds || []),
    [userReservedSlotIds]
  )

  const selectedSlot = useMemo(
    () => slots.find((slot) => slot.id === selectedSlotId) || null,
    [slots, selectedSlotId]
  )

  const routePoints = useMemo(
    () => buildLaneRoutePoints(selectedSlot),
    [selectedSlot]
  )

  const polylineAttr = useMemo(
    () => routePoints.map((pt) => `${pt.x},${pt.y}`).join(' '),
    [routePoints]
  )

  const vehiclePose = useMemo(
    () => samplePolylineWithHeading(routePoints, progress / 100),
    [routePoints, progress]
  )

  const bestExit = useMemo(
    () => getBestAlternativeExit(location?.exits || []),
    [location?.exits]
  )

  const zoneBlocked =
    location?.status === 'blocked' || location?.status === 'maintenance'

  const isSlotDimmed = (slot) => {
    if (accessibleOnly && !slot.isAccessible && !slot.isFamilyDropOff) {
      return true
    }
    if (evOnly && !slot.isEvCharging) {
      return true
    }
    if (vehicleFilter === 'Two-Wheeler') {
      return (
        !slot.compatibleVehicles.includes('Bike') &&
        !slot.compatibleVehicles.includes('Scooter')
      )
    }
    if (vehicleFilter === 'Four-Wheeler') {
      return (
        !slot.compatibleVehicles.includes('Car') &&
        !slot.compatibleVehicles.includes('EV') &&
        !slot.compatibleVehicles.includes('Van')
      )
    }
    if (
      vehicleFilter !== 'All' &&
      !slot.compatibleVehicles.includes(vehicleFilter)
    ) {
      return true
    }
    return false
  }

  const rowGroups = [0, 1, 2, 3].map((rowIndex) =>
    slots.filter((slot) => slot.row === rowIndex)
  )

  const parkedSlot = useMemo(
    () => slots.find((slot) => slot.id === parkedSlotId) || null,
    [slots, parkedSlotId]
  )

  const renderSlotButton = (slot) => {
    const dimmed = isSlotDimmed(slot)
    const isSelected = selectedSlotId === slot.id
    const isUserBooking = userReservedSet.has(slot.id)
    const isParkedHere = parkedSlotId === slot.id
    const canClick = allowSelectingAnySlot
      ? !navigating
      : (slot.status === 'available' || isUserBooking || isParkedHere) &&
        !navigating &&
        !zoneBlocked

    const icon =
      slot.status === 'occupied'
        ? '🚙'
        : slot.status === 'reserved'
          ? '🅿️'
          : slot.status === 'unknown'
            ? '❓'
            : slot.status === 'blocked' || slot.status === 'out_of_service'
              ? '⛔'
              : slot.isAccessible
                ? '♿'
                : slot.isEvCharging
                  ? '⚡'
                  : slot.isFamilyDropOff
                    ? '👨‍👩‍👧'
                    : slot.slotCategory === 'Bike/Scooter'
                      ? '🏍️'
                      : 'P'

    const statusLabel = isParkedHere
      ? 'Parked'
      : isUserBooking
        ? 'Yours'
        : slot.status === 'available'
          ? 'Free'
          : slot.status === 'unknown'
            ? 'Unknown'
            : slot.status === 'blocked' || slot.status === 'out_of_service'
              ? 'Out/Svc'
              : slot.status.charAt(0).toUpperCase() + slot.status.slice(1)

    return (
      <button
        type="button"
        key={slot.id}
        className={`parking-slot ${slot.status} ${isSelected ? 'selected' : ''} ${
          isUserBooking ? 'user-booked' : ''
        } ${isParkedHere ? 'parked-here' : ''} ${
          slot.isAccessible ? 'accessible-bay' : ''
        } ${slot.isEvCharging ? 'ev-bay' : ''} ${
          slot.isFamilyDropOff ? 'family-bay' : ''
        } ${dimmed ? 'dimmed' : ''}`}
        disabled={!canClick}
        aria-pressed={isSelected}
        title={`${slot.id} · ${slot.slotCategory} · ${statusLabel} · ${slot.compatibleVehicles.join(', ')}`}
        onClick={() => onSelectSlot?.(slot)}
      >
        {isParkedHere && <span className="slot-owner-tag parked-tag">CAR</span>}
        {!isParkedHere && isUserBooking && (
          <span className="slot-owner-tag">YOURS</span>
        )}
        <span className="slot-car" aria-hidden="true">
          {icon}
        </span>
        <strong>{slot.id}</strong>
        <small>{statusLabel}</small>
      </button>
    )
  }

  return (
    <div className="facility-shell">
      <div className="parking-legend" aria-label="Parking slot color legend">
        <span>
          <i className="legend-available" /> Available
        </span>
        <span>
          <i className="legend-occupied" /> Occupied
        </span>
        <span>
          <i className="legend-reserved" /> Reserved
        </span>
        <span>
          <i className="legend-selected" /> Selected
        </span>
        <span>
          <i className="legend-unknown" /> Unknown
        </span>
        <span>
          <i className="legend-blocked" /> Out of Service
        </span>
        <span>♿ Accessible</span>
        <span>⚡ EV Charging</span>
        <span>👨‍👩‍👧 Family Drop-Off</span>
        <span>📹 Camera Mount</span>
      </div>

      {Array.isArray(location?.surroundingRoads) &&
        location.surroundingRoads.length > 0 && (
          <div className="surrounding-roads-bar">
            <span>Surrounding Roads:</span>
            <strong>{location.surroundingRoads.join(' · ')}</strong>
          </div>
        )}

      <div className="parking-lot" role="region" aria-label="Bird's-eye parking facility layout">
        {/* Camera location cues */}
        <span className="cam-mount cam-top-left" title="Camera mount: North-West bay overview (hardware pending unless configured)">
          📹 Cam 1
        </span>
        <span className="cam-mount cam-bottom-right" title="Camera mount: Entry Gate overview (hardware pending unless configured)">
          📹 Cam 2
        </span>

        {/* Exit Gate Header */}
        <div className="parking-exit-bar">
          <span>
            ↑ EXIT GATE{' '}
            {bestExit
              ? `· ${bestExit.name} (${bestExit.congestionLevel} traffic)`
              : '· Check SafeExit'}
          </span>
        </div>

        {/* Accessible pedestrian walkway cue */}
        <div className="parking-crosswalk" aria-hidden="true">
          <span>PEDESTRIAN WALKWAY · ACCESSIBLE &amp; DROP-OFF ACCESS</span>
        </div>

        <div className="parking-lot-rows">
          {rowGroups.map((rowSlots, rowIndex) => (
            <div key={rowIndex} className="lot-row-wrapper">
              {rowIndex === 2 && (
                <div className="parking-central-aisle">
                  <span>← TWO-WAY DRIVING LANE →</span>
                </div>
              )}
              <div className="parking-row-strip">
                <div className="parking-row-side">
                  {rowSlots.slice(0, 3).map(renderSlotButton)}
                </div>
                <div className="parking-center-lane" aria-hidden="true">
                  <span className="lane-arrow">↑</span>
                </div>
                <div className="parking-row-side">
                  {rowSlots.slice(3, 6).map(renderSlotButton)}
                </div>
              </div>
            </div>
          ))}
        </div>

        <svg
          className="parking-route"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          {selectedSlot && (
            <>
              <polyline
                points={polylineAttr}
                fill="none"
                stroke="#facc15"
                strokeWidth="1.6"
                strokeLinejoin="round"
                strokeLinecap="round"
                strokeDasharray="2.2 1.4"
              />
              <polyline
                points={`${COL_X[selectedSlot.col]},${ROW_Y[selectedSlot.row]} 50,${ROW_AISLE_Y[selectedSlot.row]} ${EXIT_POINT.x},${EXIT_POINT.y}`}
                fill="none"
                stroke="#4ade80"
                strokeWidth="0.7"
                strokeOpacity="0.6"
                strokeDasharray="1.5 1.5"
              />
            </>
          )}
          {showWalkBackPath && parkedSlot && (
            <polyline
              points={`50,12 16,12 16,${ROW_AISLE_Y[parkedSlot.row]} ${COL_X[parkedSlot.col]},${ROW_AISLE_Y[parkedSlot.row]} ${COL_X[parkedSlot.col]},${ROW_Y[parkedSlot.row]}`}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="1.5"
              strokeLinejoin="round"
              strokeDasharray="2 1.2"
            />
          )}
        </svg>

        {!allowSelectingAnySlot && (
          <div
            className={`demo-vehicle ${navigating ? 'moving' : ''}`}
            style={{
              left: `${vehiclePose.x}%`,
              top: `${vehiclePose.y}%`,
              transform: `translate(-50%, -50%) rotate(${vehiclePose.angleDeg + 90}deg)`
            }}
            aria-hidden="true"
          >
            🚗
          </div>
        )}

        <div className="parking-entrance">
          <span>
            ↓ ENTRY GATE · {location?.entrancePoint?.name || 'Main Vehicle Gate'}
            {location?.congestionLevel === 'Heavy'
              ? ` · CONGESTION (${location.estimatedWaitMinutes ?? 0}m)`
              : ''}
          </span>
        </div>
      </div>
    </div>
  )
}

export default ParkingLotCanvas
