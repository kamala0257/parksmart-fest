import { randomUUID } from 'node:crypto'
import { makeActivityRecord, normalizeLocationResponse } from './parkingService.js'
import { pickAllowedLocationUpdates } from '../middleware/validators.js'

export function createAdminService(repo) {
  return {
    async addLocation(payload, actorId = 'admin') {
      const now = new Date().toISOString()
      const locationId = String(
        payload.locationId || `LOC-${randomUUID().slice(0, 8).toUpperCase()}`
      )
      const safePayload = pickAllowedLocationUpdates(payload)
      const item = {
        ...safePayload,
        locationId,
        occupiedSlots: Number(safePayload.occupiedSlots ?? 0),
        reservedSlots: 0,
        status: safePayload.status || 'open',
        congestionLevel: safePayload.congestionLevel || 'Moderate',
        isDemoLocation: safePayload.isDemoLocation ?? true,
        exits: safePayload.exits || [],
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
      return normalizeLocationResponse(item)
    },

    async updateLocation(locationId, updates, actorId = 'admin') {
      const current = await repo.getLocationById(locationId)
      if (!current) return null

      const safeUpdates = pickAllowedLocationUpdates(updates)
      const nextTotal =
        safeUpdates.totalSlots !== undefined
          ? Number(safeUpdates.totalSlots)
          : Number(current.totalSlots)
      const nextOccupied =
        safeUpdates.occupiedSlots !== undefined
          ? Number(safeUpdates.occupiedSlots)
          : Number(current.occupiedSlots)

      if (Number.isFinite(nextTotal) && Number.isFinite(nextOccupied) && nextOccupied > nextTotal) {
        return {
          error: {
            status: 400,
            code: 'INVALID_CAPACITY',
            message: 'occupiedSlots cannot exceed totalSlots.'
          }
        }
      }

      if (Object.keys(safeUpdates).length === 0) {
        return normalizeLocationResponse(current)
      }

      const updated = await repo.updateLocationFields(locationId, safeUpdates)
      await repo.logActivity(
        makeActivityRecord(
          'ZONE_UPDATED',
          `Admin updated parking zone "${updated.name}".`,
          { locationId, fields: Object.keys(safeUpdates) },
          actorId
        )
      )
      return normalizeLocationResponse(updated)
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
