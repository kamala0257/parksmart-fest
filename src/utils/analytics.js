import { getZoneMetrics } from './parkingMetrics.js'

/**
 * Pure analytics & booking-lifecycle helpers computed strictly from
 * actual stored ParkSmart application records. Zero fabricated metrics.
 */

export function getArrivalEpoch(booking) {
  if (!booking?.arrivalDate || !booking?.arrivalTime) return null
  const iso = `${booking.arrivalDate}T${booking.arrivalTime}:00`
  const parsed = new Date(iso)
  const ms = parsed.getTime()
  return Number.isFinite(ms) ? ms : null
}

export function isReservationExpired(booking, now = new Date(), defaultWindowMinutes = 30) {
  if (!booking || booking.status !== 'Confirmed') return false
  const arrivalMs = getArrivalEpoch(booking)
  if (arrivalMs === null) return false
  const windowMinutes = Number.isFinite(Number(booking.arrivalWindowMinutes))
    ? Number(booking.arrivalWindowMinutes)
    : defaultWindowMinutes
  return now.getTime() > arrivalMs + windowMinutes * 60000
}

export function isReservationOverdue(booking, now = new Date(), defaultWindowMinutes = 30) {
  return isReservationExpired(booking, now, defaultWindowMinutes)
}

export function computeParkingAnalytics(locations = [], reservations = [], now = new Date()) {
  const counts = {
    totalReservations: reservations.length,
    activeReservations: 0,
    cancelledReservations: 0,
    checkedInVehicles: 0,
    checkedOutVehicles: 0,
    overdueReservations: 0
  }

  const byZoneMap = new Map()
  const byHourMap = new Map()
  const byDateMap = new Map()

  for (const loc of locations) {
    const metrics = getZoneMetrics(loc)
    byZoneMap.set(String(loc.id), {
      locationId: loc.id,
      locationName: loc.name,
      totalSlots: metrics.totalSlots,
      occupiedSlots: metrics.occupiedSlots,
      availableSlots: metrics.availableSlots,
      occupancyPercentage: metrics.occupancyPercentage,
      reservationCount: 0,
      activeCount: 0,
      checkedInCount: 0
    })
  }

  for (const booking of reservations) {
    if (booking.status === 'Confirmed') {
      counts.activeReservations += 1
      if (isReservationOverdue(booking, now)) {
        counts.overdueReservations += 1
      }
    } else if (booking.status === 'Cancelled') {
      counts.cancelledReservations += 1
    } else if (booking.status === 'Checked In') {
      counts.checkedInVehicles += 1
    } else if (booking.status === 'Checked Out') {
      counts.checkedOutVehicles += 1
    }

    const locKey = String(booking.locationId)
    if (!byZoneMap.has(locKey)) {
      byZoneMap.set(locKey, {
        locationId: booking.locationId,
        locationName: booking.locationName || `Zone ${booking.locationId}`,
        totalSlots: 0,
        occupiedSlots: 0,
        availableSlots: 0,
        occupancyPercentage: 0,
        reservationCount: 0,
        activeCount: 0,
        checkedInCount: 0
      })
    }
    const zoneEntry = byZoneMap.get(locKey)
    zoneEntry.reservationCount += 1
    if (booking.status === 'Confirmed') zoneEntry.activeCount += 1
    if (booking.status === 'Checked In') zoneEntry.checkedInCount += 1

    // Peak reservation periods by scheduled arrival hour
    if (booking.arrivalTime) {
      const hour = String(booking.arrivalTime).slice(0, 2)
      if (/^\d{2}$/.test(hour)) {
        const label = `${hour}:00`
        byHourMap.set(label, (byHourMap.get(label) || 0) + 1)
      }
    }

    // Historical reservation trend by arrivalDate (or createdAt date fallback)
    const dateKey =
      booking.arrivalDate ||
      (booking.createdAt ? String(booking.createdAt).slice(0, 10) : null)
    if (dateKey) {
      if (!byDateMap.has(dateKey)) {
        byDateMap.set(dateKey, {
          date: dateKey,
          total: 0,
          confirmed: 0,
          checkedIn: 0,
          checkedOut: 0,
          cancelled: 0
        })
      }
      const d = byDateMap.get(dateKey)
      d.total += 1
      if (booking.status === 'Confirmed') d.confirmed += 1
      else if (booking.status === 'Checked In') d.checkedIn += 1
      else if (booking.status === 'Checked Out') d.checkedOut += 1
      else if (booking.status === 'Cancelled') d.cancelled += 1
    }
  }

  const occupancyByZone = Array.from(byZoneMap.values())
  const popularZones = [...occupancyByZone]
    .filter((z) => z.reservationCount > 0)
    .sort((a, b) => b.reservationCount - a.reservationCount)

  const peakPeriods = Array.from(byHourMap.entries())
    .map(([hourLabel, count]) => ({ hourLabel, count }))
    .sort((a, b) => b.count - a.count || a.hourLabel.localeCompare(b.hourLabel))

  const historicalTrends = Array.from(byDateMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date)
  )

  return {
    ...counts,
    occupancyByZone,
    popularZones,
    peakPeriods,
    historicalTrends,
    generatedAt: now.toISOString(),
    dataSource: 'Stored application records (no simulated analytics)'
  }
}
