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

export function createParkingService(repo) {
  return {
    async listLocations() {
      return repo.listLocations()
    },

    async getLocation(locationId) {
      return repo.getLocationById(locationId)
    },

    async getSlotAvailability(locationId) {
      const location = await repo.getLocationById(locationId)
      if (!location) return null
      const slots = await repo.listSlotsByLocation(locationId)
      return {
        locationId: location.locationId,
        locationName: location.name,
        status: location.status,
        totalSlots: location.totalSlots,
        occupiedSlots: location.occupiedSlots,
        reservedSlots: location.reservedSlots || 0,
        availableSlots: Math.max(0, location.totalSlots - location.occupiedSlots),
        slots
      }
    },

    async reportExitStatus(locationId, exitId, status, note = '', actorId = 'visitor') {
      const location = await repo.getLocationById(locationId)
      if (!location) return null

      const nextStatus = status === 'blocked' ? 'blocked' : 'open'
      const exits = (location.exits || []).map((exit) =>
        exit.id === exitId
          ? {
              ...exit,
              status: nextStatus,
              congestionLevel:
                nextStatus === 'blocked' ? 'Heavy' : exit.congestionLevel,
              note: note || exit.note
            }
          : exit
      )

      const updated = {
        ...location,
        exits,
        updatedAt: new Date().toISOString()
      }
      await repo.upsertLocation(updated)
      await repo.logActivity(
        makeActivityRecord(
          nextStatus === 'blocked' ? 'EXIT_BLOCKED' : 'EXIT_REOPENED',
          `Exit ${exitId} at ${location.name} marked ${nextStatus}.`,
          { locationId, exitId, note },
          actorId
        )
      )
      return updated
    }
  }
}
