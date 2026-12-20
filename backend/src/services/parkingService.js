export function makeActivityRecord(type, message, details = {}, actorId = 'system') {
  const timestamp = new Date().toISOString()
  const eventId = `ACT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
  const ttlEpoch = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30 // 30 days
  return {
    pk: 'ACTIVITY',
    timestampId: `${timestamp}#${eventId}`,
    eventId,
    type,
    message,
    actorId,
    details,
    timestamp,
    ttlEpoch
  }
}

export function normalizeLocationResponse(location) {
  if (!location) return null
  const locationId = String(location.locationId ?? location.id)
  return {
    ...location,
    id: locationId,
    locationId,
    reservedSlots: Number(location.reservedSlots ?? location.reservedCount ?? 0)
  }
}

export function createParkingService(repo) {
  return {
    async listLocations() {
      const items = await repo.listLocations()
      return items.map(normalizeLocationResponse)
    },

    async getLocation(locationId) {
      const item = await repo.getLocationById(locationId)
      return normalizeLocationResponse(item)
    },

    async getSlotAvailability(locationId) {
      const location = await repo.getLocationById(locationId)
      if (!location) return null
      const normalizedLoc = normalizeLocationResponse(location)
      const slots = await repo.listSlotsByLocation(locationId)
      const totalSlots = Number(normalizedLoc.totalSlots) || 0
      const occupiedSlots = Number(normalizedLoc.occupiedSlots) || 0
      const reservedSlots = Number(normalizedLoc.reservedSlots) || 0
      const availableSlots = Math.max(0, totalSlots - occupiedSlots)
      const occupancyPercentage =
        totalSlots > 0 ? Math.round((occupiedSlots / totalSlots) * 100) : 0
      return {
        locationId: normalizedLoc.locationId,
        id: normalizedLoc.id,
        locationName: normalizedLoc.name,
        status: normalizedLoc.status,
        totalSlots,
        occupiedSlots,
        reservedSlots,
        availableSlots,
        metrics: {
          totalSlots,
          occupiedSlots,
          reservedSlots,
          availableSlots,
          occupancyPercentage
        },
        slots
      }
    },

    async reportExitStatus(locationId, exitId, status, note = '', actorId = 'admin') {
      const nextStatus = status === 'blocked' ? 'blocked' : 'open'
      const updated = await repo.updateExitStatus(locationId, exitId, nextStatus, note)
      if (!updated) return null
      if (updated.notFoundExit) return updated

      await repo.logActivity(
        makeActivityRecord(
          nextStatus === 'blocked' ? 'EXIT_BLOCKED' : 'EXIT_REOPENED',
          `Exit ${exitId} at ${updated.name} marked ${nextStatus}.`,
          { locationId, exitId, note },
          actorId
        )
      )
      return normalizeLocationResponse(updated)
    }
  }
}
