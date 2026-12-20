import { isAdminRequest } from '../middleware/auth.js'
import { ok, fail, parseJsonBody } from '../middleware/http.js'

/**
 * Lambda handler skeletons for Advanced ParkSmart features:
 * - Smart Parking Waitlist
 * - QR Verification, Check-In, Check-Out & Walk-In Gate Entry
 * - Smart Notification Center & Admin Announcements (SNS-ready)
 * - Emergency Assistance & Safety Reports
 *
 * Wire to DynamoDB repository methods following the same pattern as
 * handlers/parking.js and handlers/reservations.js when deploying to AWS.
 */

function requireAdmin(event) {
  if (!isAdminRequest(event)) {
    return fail(
      403,
      'FORBIDDEN',
      'Administrator privileges (Cognito Admins group) are required.',
      null,
      event
    )
  }
  return null
}

export function createEnhancementHandlers({
  waitlistService,
  gateService,
  notificationService,
  safetyService,
  parkBackService,
  queueService,
  slotGuardService,
  cameraService,
  visionService
}) {
  return {
    async joinWaitlistHandler(event) {
      const parsed = parseJsonBody(event)
      if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
      if (!waitlistService) {
        return fail(501, 'NOT_WIRED', 'Waitlist service not wired to repository yet.', null, event)
      }
      const res = await waitlistService.joinWaitlist(parsed.value)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 201, event)
    },

    async cancelWaitlistHandler(event) {
      const waitlistId = event?.pathParameters?.waitlistId
      if (!waitlistId) {
        return fail(400, 'INVALID_ID', 'waitlistId is required.', null, event)
      }
      if (!waitlistService) {
        return fail(501, 'NOT_WIRED', 'Waitlist service not wired to repository yet.', null, event)
      }
      const res = await waitlistService.cancelWaitlist(waitlistId)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 200, event)
    },

    async verifyGateBookingHandler(event) {
      const denied = requireAdmin(event)
      if (denied) return denied
      const parsed = parseJsonBody(event)
      if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
      if (!gateService) {
        return fail(501, 'NOT_WIRED', 'Gate service not wired to repository yet.', null, event)
      }
      const res = await gateService.verify(parsed.value.bookingInput)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 200, event)
    },

    async checkInGateHandler(event) {
      const denied = requireAdmin(event)
      if (denied) return denied
      const parsed = parseJsonBody(event)
      if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
      if (!gateService) {
        return fail(501, 'NOT_WIRED', 'Gate service not wired to repository yet.', null, event)
      }
      const res = await gateService.checkIn(parsed.value.bookingInput)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 200, event)
    },

    async checkOutGateHandler(event) {
      const denied = requireAdmin(event)
      if (denied) return denied
      const parsed = parseJsonBody(event)
      if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
      if (!gateService) {
        return fail(501, 'NOT_WIRED', 'Gate service not wired to repository yet.', null, event)
      }
      const res = await gateService.checkOut(parsed.value.bookingId)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 200, event)
    },

    async submitSafetyReportHandler(event) {
      const parsed = parseJsonBody(event)
      if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
      if (!safetyService) {
        return fail(501, 'NOT_WIRED', 'Safety report service not wired yet.', null, event)
      }
      const res = await safetyService.submitReport(parsed.value)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 201, event)
    },

    async publishAnnouncementHandler(event) {
      const denied = requireAdmin(event)
      if (denied) return denied
      const parsed = parseJsonBody(event)
      if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
      if (!notificationService) {
        return fail(501, 'NOT_WIRED', 'Notification service not wired to repository yet.', null, event)
      }
      const title = String(parsed.value.title || '').trim()
      const message = String(parsed.value.message || '').trim()
      if (!title || !message) {
        return fail(400, 'VALIDATION_ERROR', 'title and message are required.', null, event)
      }
      const item = await notificationService.publishEvent({
        type: 'ADMIN_ANNOUNCEMENT',
        title,
        message,
        locationId: parsed.value.locationId || null
      })
      return ok({ notification: item }, {}, 201, event)
    },

    async saveParkedVehicleHandler(event) {
      const parsed = parseJsonBody(event)
      if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
      if (!parkBackService) {
        return fail(501, 'NOT_WIRED', 'ParkBack service not wired to repository yet.', null, event)
      }
      const res = await parkBackService.saveParkedVehicle(parsed.value)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 201, event)
    },

    async retrieveParkedVehicleHandler(event) {
      const parkedId =
        event?.pathParameters?.parkedId || event?.pathParameters?.recordId
      if (!parkedId) {
        return fail(400, 'INVALID_ID', 'parkedId is required.', null, event)
      }
      if (!parkBackService) {
        return fail(501, 'NOT_WIRED', 'ParkBack service not wired to repository yet.', null, event)
      }
      const res = await parkBackService.markRetrieved(parkedId)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 200, event)
    },

    async updateZoneQueueHandler(event) {
      const denied = requireAdmin(event)
      if (denied) return denied
      const locationId = event?.pathParameters?.locationId
      const parsed = parseJsonBody(event)
      if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
      if (!queueService) {
        return fail(501, 'NOT_WIRED', 'QueueSense service not wired to repository yet.', null, event)
      }
      const res = await queueService.updateQueue(locationId, parsed.value)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 200, event)
    },

    async releaseExpiredReservationsHandler(event) {
      const denied = requireAdmin(event)
      if (denied) return denied
      if (!slotGuardService) {
        return fail(501, 'NOT_WIRED', 'SlotGuard service not wired to repository yet.', null, event)
      }
      const res = await slotGuardService.releaseExpired()
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 200, event)
    },

    async saveZoneCameraHandler(event) {
      const denied = requireAdmin(event)
      if (denied) return denied
      const locationId = event?.pathParameters?.locationId
      const parsed = parseJsonBody(event)
      if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
      if (!cameraService) {
        return fail(501, 'NOT_WIRED', 'Camera service not wired to repository yet.', null, event)
      }
      const res = await cameraService.saveCamera(locationId, parsed.value)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 200, event)
    },

    async removeZoneCameraHandler(event) {
      const denied = requireAdmin(event)
      if (denied) return denied
      const locationId = event?.pathParameters?.locationId
      const cameraId = event?.pathParameters?.cameraId
      if (!cameraService) {
        return fail(501, 'NOT_WIRED', 'Camera service not wired to repository yet.', null, event)
      }
      const res = await cameraService.removeCamera(locationId, cameraId)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 200, event)
    },

    async ingestVisionFrameHandler(event) {
      const denied = requireAdmin(event)
      if (denied) return denied
      const parsed = parseJsonBody(event)
      if (!parsed.ok) return fail(400, 'INVALID_JSON', parsed.error, null, event)
      if (!visionService) {
        return fail(501, 'NOT_WIRED', 'Vision pipeline service not wired yet.', null, event)
      }
      const res = await visionService.ingestFrame(parsed.value)
      return res.error
        ? fail(res.error.status, res.error.code, res.error.message, null, event)
        : ok(res, {}, 200, event)
    }
  }
}
