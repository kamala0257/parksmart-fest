/**
 * Modular Notification Service & AWS SNS Adapter Interface (Part 7).
 *
 * Ensures every alert specifies:
 * - category ('Traffic & Queue' | 'Parking & Slots' | 'Reservations' | 'GPS & System')
 * - priority ('high' | 'medium' | 'low')
 * - source ('Simulated' | 'Provider-reported' | 'Backend-reported')
 *
 * Optionally integrates with Browser Web Notifications API only after explicit
 * user permission. External SMS/email/push requires AWS SNS on the backend.
 */

export const NOTIFICATION_CATEGORIES = {
  TRAFFIC: 'Traffic & Queue',
  PARKING: 'Parking & Slots',
  RESERVATIONS: 'Reservations',
  SYSTEM: 'GPS & System'
}

export const ALERT_SOURCES = {
  SIMULATED: 'Simulated',
  PROVIDER: 'Provider-reported',
  BACKEND: 'Backend-reported'
}

export function inferCategoryFromType(type) {
  const t = String(type || '').toUpperCase()
  if (
    t.includes('TRAFFIC') ||
    t.includes('CONGESTION') ||
    t.includes('ACCIDENT') ||
    t.includes('ROAD') ||
    t.includes('QUEUE')
  ) {
    return NOTIFICATION_CATEGORIES.TRAFFIC
  }
  if (
    t.includes('RESERVATION') ||
    t.includes('CHECK_IN') ||
    t.includes('CHECK_OUT') ||
    t.includes('ARRIVAL') ||
    t.includes('WAITLIST')
  ) {
    return NOTIFICATION_CATEGORIES.RESERVATIONS
  }
  if (t.includes('GPS') || t.includes('EMERGENCY') || t.includes('SAFETY')) {
    return NOTIFICATION_CATEGORIES.SYSTEM
  }
  return NOTIFICATION_CATEGORIES.PARKING
}

export function inferPriorityFromType(type) {
  const t = String(type || '').toUpperCase()
  if (
    t.includes('SEVERE') ||
    t.includes('ACCIDENT') ||
    t.includes('CLOSURE') ||
    t.includes('FULL') ||
    t.includes('ZONE_STATUS') ||
    t.includes('EMERGENCY') ||
    t.includes('GPS_DENIED') ||
    t.includes('GPS_PERMISSION_DENIED') ||
    t.includes('EXPIRY')
  ) {
    return 'high'
  }
  if (
    t.includes('HEAVY') ||
    t.includes('QUEUE') ||
    t.includes('SLOT') ||
    t.includes('WAITLIST') ||
    t.includes('ANNOUNCEMENT')
  ) {
    return 'medium'
  }
  return 'low'
}

export function normalizeNotification(item = {}) {
  return {
    id:
      item.id ||
      `NTF-${Date.now().toString().slice(-6)}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    type: item.type || 'SYSTEM_UPDATE',
    title: item.title || 'ParkSmart Notification',
    message: item.message || '',
    category: item.category || inferCategoryFromType(item.type),
    priority: item.priority || inferPriorityFromType(item.type),
    source: item.source || ALERT_SOURCES.SIMULATED,
    locationId: item.locationId ?? null,
    bookingId: item.bookingId ?? null,
    read: Boolean(item.read),
    createdAt: item.createdAt || new Date().toISOString()
  }
}

export function getBrowserNotificationPermission() {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported'
  }
  return Notification.permission
}

export async function requestBrowserNotificationPermission() {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported'
  }
  try {
    return await Notification.requestPermission()
  } catch {
    return 'denied'
  }
}

export function maybeTriggerBrowserAlert(notification) {
  if (
    typeof window === 'undefined' ||
    typeof Notification === 'undefined' ||
    Notification.permission !== 'granted'
  ) {
    return false
  }
  try {
    new Notification(`ParkSmart · ${notification.title}`, {
      body: `${notification.message} [${notification.source || 'Simulated'}]`
    })
    return true
  } catch {
    return false
  }
}
