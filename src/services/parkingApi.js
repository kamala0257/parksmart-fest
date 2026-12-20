import { isApiMode } from '../config/appConfig'
import { apiRequest } from './apiClient'
import { demoProvider } from './demoProvider'

/**
 * Unified ParkSmart API service layer.
 *
 * Explicitly routes calls to either:
 * - localStorage demoProvider (when VITE_DATA_MODE=demo, default)
 * - AWS API Gateway REST endpoints (when VITE_DATA_MODE=api)
 *
 * Never silently falls back from API mode to demo mode.
 */
export const parkingApi = {
  getLocations() {
    if (isApiMode()) return apiRequest('/locations')
    return demoProvider.getLocations()
  },

  getLocationById(locationId) {
    if (isApiMode()) return apiRequest(`/locations/${encodeURIComponent(locationId)}`)
    return demoProvider.getLocationById(locationId)
  },

  getSlotAvailability(locationId) {
    if (isApiMode()) {
      return apiRequest(`/locations/${encodeURIComponent(locationId)}/slots`)
    }
    return demoProvider.getSlotAvailability(locationId)
  },

  createReservation(payload) {
    if (isApiMode()) {
      return apiRequest('/reservations', {
        method: 'POST',
        body: payload,
        requiresAuth: true
      })
    }
    return demoProvider.createReservation(payload)
  },

  cancelReservation(bookingId, reason, actor) {
    if (isApiMode()) {
      return apiRequest(
        `/reservations/${encodeURIComponent(bookingId)}/cancel`,
        {
          method: 'POST',
          body: { reason, actor },
          requiresAuth: true
        }
      )
    }
    return demoProvider.cancelReservation(bookingId, reason, actor)
  },

  verifyReservation(bookingInput) {
    if (isApiMode()) {
      return apiRequest('/admin/gate/verify', {
        method: 'POST',
        body: { bookingInput },
        requiresAuth: true
      })
    }
    return demoProvider.verifyReservation(bookingInput)
  },

  checkInReservation(bookingInput) {
    if (isApiMode()) {
      return apiRequest('/admin/gate/checkin', {
        method: 'POST',
        body: { bookingInput },
        requiresAuth: true
      })
    }
    return demoProvider.checkInReservation(bookingInput)
  },

  checkOutVehicle(bookingId) {
    if (isApiMode()) {
      return apiRequest('/admin/gate/checkout', {
        method: 'POST',
        body: { bookingId },
        requiresAuth: true
      })
    }
    return demoProvider.checkOutVehicle(bookingId)
  },

  registerWalkInEntry(payload) {
    if (isApiMode()) {
      return apiRequest('/admin/gate/walkin', {
        method: 'POST',
        body: payload,
        requiresAuth: true
      })
    }
    return demoProvider.registerWalkInEntry(payload)
  },

  getReservations(filters = {}) {
    if (isApiMode()) {
      const params = new URLSearchParams()
      if (filters.status) params.set('status', filters.status)
      if (filters.locationId) params.set('locationId', String(filters.locationId))
      if (filters.query) params.set('query', filters.query)
      const qs = params.toString()
      return apiRequest(`/reservations${qs ? `?${qs}` : ''}`, {
        requiresAuth: true
      })
    }
    return demoProvider.getReservations(filters)
  },

  getWaitlist() {
    if (isApiMode()) return apiRequest('/waitlist')
    return demoProvider.getWaitlist()
  },

  joinWaitlist(payload) {
    if (isApiMode()) {
      return apiRequest('/waitlist', { method: 'POST', body: payload })
    }
    return demoProvider.joinWaitlist(payload)
  },

  cancelWaitlistEntry(waitlistId, actor = 'visitor') {
    if (isApiMode()) {
      return apiRequest(
        `/waitlist/${encodeURIComponent(waitlistId)}/cancel`,
        {
          method: 'POST',
          body: { actor },
          requiresAuth: actor === 'admin'
        }
      )
    }
    return demoProvider.cancelWaitlistEntry(waitlistId, actor)
  },

  getNotifications() {
    if (isApiMode()) return apiRequest('/notifications')
    return demoProvider.getNotifications()
  },

  markNotificationRead(notificationId) {
    if (isApiMode()) {
      return apiRequest(
        `/notifications/${encodeURIComponent(notificationId)}/read`,
        { method: 'PATCH' }
      )
    }
    return demoProvider.markNotificationRead(notificationId)
  },

  markAllNotificationsRead() {
    if (isApiMode()) {
      return apiRequest('/notifications/read-all', { method: 'POST' })
    }
    return demoProvider.markAllNotificationsRead()
  },

  dismissNotification(notificationId) {
    if (isApiMode()) {
      return apiRequest(`/notifications/${encodeURIComponent(notificationId)}`, {
        method: 'DELETE'
      })
    }
    return demoProvider.dismissNotification(notificationId)
  },

  clearAllNotifications() {
    if (isApiMode()) {
      return apiRequest('/notifications', { method: 'DELETE' })
    }
    return demoProvider.clearAllNotifications()
  },

  pushSystemAlert(payload) {
    if (isApiMode()) {
      return apiRequest('/notifications', { method: 'POST', body: payload })
    }
    return demoProvider.pushSystemAlert(payload)
  },

  publishAnnouncement(payload) {
    if (isApiMode()) {
      return apiRequest('/admin/announcements', {
        method: 'POST',
        body: payload,
        requiresAuth: true
      })
    }
    return demoProvider.publishAnnouncement(payload)
  },

  getSafetyReports() {
    if (isApiMode()) return apiRequest('/safety-reports')
    return demoProvider.getSafetyReports()
  },

  submitSafetyReport(payload) {
    if (isApiMode()) {
      return apiRequest('/safety-reports', { method: 'POST', body: payload })
    }
    return demoProvider.submitSafetyReport(payload)
  },

  updateSafetyReportStatus(reportId, status, resolutionNote) {
    if (isApiMode()) {
      return apiRequest(
        `/admin/safety-reports/${encodeURIComponent(reportId)}`,
        {
          method: 'PATCH',
          body: { status, resolutionNote },
          requiresAuth: true
        }
      )
    }
    return demoProvider.updateSafetyReportStatus(reportId, status, resolutionNote)
  },

  updateSlotStatus(locationId, slotId, status, note) {
    if (isApiMode()) {
      return apiRequest(
        `/locations/${encodeURIComponent(locationId)}/slots/${encodeURIComponent(slotId)}`,
        {
          method: 'PATCH',
          body: { status, note },
          requiresAuth: true
        }
      )
    }
    return demoProvider.updateSlotStatus(locationId, slotId, status, note)
  },

  getRecommendations(criteria = {}) {
    if (isApiMode()) {
      return apiRequest('/recommendations', { method: 'POST', body: criteria })
    }
    return demoProvider.getRecommendations(criteria)
  },

  getDemandPredictions(options = {}) {
    if (isApiMode()) {
      const params = new URLSearchParams()
      if (options.targetHour !== undefined) {
        params.set('targetHour', String(options.targetHour))
      }
      if (options.eventIntensity) {
        params.set('eventIntensity', options.eventIntensity)
      }
      const qs = params.toString()
      return apiRequest(`/predictions/demand${qs ? `?${qs}` : ''}`)
    }
    return demoProvider.getDemandPredictions(options)
  },

  addLocation(payload) {
    if (isApiMode()) {
      return apiRequest('/admin/locations', {
        method: 'POST',
        body: payload,
        requiresAuth: true
      })
    }
    return demoProvider.addLocation(payload)
  },

  updateLocation(locationId, updates) {
    if (isApiMode()) {
      return apiRequest(`/admin/locations/${encodeURIComponent(locationId)}`, {
        method: 'PATCH',
        body: updates,
        requiresAuth: true
      })
    }
    return demoProvider.updateLocation(locationId, updates)
  },

  deleteLocation(locationId) {
    if (isApiMode()) {
      return apiRequest(`/admin/locations/${encodeURIComponent(locationId)}`, {
        method: 'DELETE',
        requiresAuth: true
      })
    }
    return demoProvider.deleteLocation(locationId)
  },

  reportBlockedExit(locationId, exitId, status, note) {
    if (isApiMode()) {
      return apiRequest(
        `/locations/${encodeURIComponent(locationId)}/exits/${encodeURIComponent(exitId)}`,
        {
          method: 'PATCH',
          body: { status, note },
          requiresAuth: true
        }
      )
    }
    return demoProvider.reportBlockedExit(locationId, exitId, status, note)
  },

  getActivityLog() {
    if (isApiMode()) {
      return apiRequest('/admin/activity', { requiresAuth: true })
    }
    return demoProvider.getActivityLog()
  },

  getParkedVehicles() {
    if (isApiMode()) return apiRequest('/parkback')
    return demoProvider.getParkedVehicles()
  },

  saveParkedVehicle(payload) {
    if (isApiMode()) {
      return apiRequest('/parkback', { method: 'POST', body: payload })
    }
    return demoProvider.saveParkedVehicle(payload)
  },

  markVehicleRetrieved(parkedId) {
    if (isApiMode()) {
      return apiRequest(`/parkback/${encodeURIComponent(parkedId)}/retrieve`, {
        method: 'POST'
      })
    }
    return demoProvider.markVehicleRetrieved(parkedId)
  },

  releaseExpiredReservations() {
    if (isApiMode()) {
      return apiRequest('/admin/reservations/release-expired', {
        method: 'POST',
        requiresAuth: true
      })
    }
    return demoProvider.releaseExpiredReservations()
  },

  updateZoneQueue(locationId, queuePayload) {
    if (isApiMode()) {
      return apiRequest(`/admin/locations/${encodeURIComponent(locationId)}/queue`, {
        method: 'PATCH',
        body: queuePayload,
        requiresAuth: true
      })
    }
    return demoProvider.updateZoneQueue(locationId, queuePayload)
  },

  saveZoneCamera(locationId, cameraPayload) {
    if (isApiMode()) {
      return apiRequest(`/admin/locations/${encodeURIComponent(locationId)}/cameras`, {
        method: 'POST',
        body: cameraPayload,
        requiresAuth: true
      })
    }
    return demoProvider.saveZoneCamera(locationId, cameraPayload)
  },

  removeZoneCamera(locationId, cameraId) {
    if (isApiMode()) {
      return apiRequest(
        `/admin/locations/${encodeURIComponent(locationId)}/cameras/${encodeURIComponent(cameraId)}`,
        {
          method: 'DELETE',
          requiresAuth: true
        }
      )
    }
    return demoProvider.removeZoneCamera(locationId, cameraId)
  }
}
