import { randomUUID } from 'node:crypto'
import { makeActivityRecord } from './parkingService.js'

export function createAdminService(repo) {
  return {
    async addLocation(payload, actorId = 'admin') {
      const now = new Date().toISOString()
      const locationId = payload.locationId || `LOC-${randomUUID().slice(0, 8).toUpperCase()}`
      const item = {
        ...payload,
        locationId,
        reservedSlots: 0,
        status: payload.status || 'open',
        congestionLevel: payload.congestionLevel || 'Moderate',
        isDemoLocation: payload.isDemoLocation ?? true,
        exits: payload.exits || [],
        updatedAt: now
      }
      await repo.upsertLocation(item)
      await repo.logActivity(
        makeActivityRecord(
          'ZONE_ADDED',
          `Admin added parking zone "${item.name}".`,
          { locationId },
          actorId
        )
      )
      return item
    },

    async updateLocation(locationId, updates, actorId = 'admin') {
      const current = await repo.getLocationById(locationId)
      if (!current) return null
      const updated = {
        ...current,
        ...updates,
        locationId: current.locationId,
        updatedAt: new Date().toISOString()
      }
      await repo.upsertLocation(updated)
      await repo.logActivity(
        makeActivityRecord(
          'ZONE_UPDATED',
          `Admin updated parking zone "${updated.name}".`,
          { locationId, fields: Object.keys(updates) },
          actorId
        )
      )
      return updated
    },

    async deleteLocation(locationId, actorId = 'admin') {
      const current = await repo.getLocationById(locationId)
      if (!current) return null
      await repo.deleteLocation(locationId)
      await repo.logActivity(
        makeActivityRecord(
          'ZONE_DELETED',
          `Admin deleted parking zone "${current.name}".`,
          { locationId },
          actorId
        )
      )
      return { deletedId: locationId }
    },

    async updateSlotStatus(locationId, slotId, status, note = '', actorId = 'admin') {
      const updated = await repo.updateSlotStatus(locationId, slotId, status)
      await repo.logActivity(
        makeActivityRecord(
          'SLOT_STATUS_UPDATED',
          `Admin set slot ${slotId} in ${locationId} to ${status}.`,
          { locationId, slotId, status, note },
          actorId
        )
      )
      return updated
    },

    async getActivityLog(limit = 50) {
      return repo.listActivity(limit)
    }
  }
}
