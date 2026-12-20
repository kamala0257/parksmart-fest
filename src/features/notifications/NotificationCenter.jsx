import { useMemo, useState } from 'react'
import DataModeBadge from '../../components/common/DataModeBadge'
import './NotificationCenter.css'

const TYPE_META = {
  RESERVATION_CONFIRMED: { label: 'Confirmed', badgeClass: 'ntf-green' },
  RESERVATION_CANCELLED: { label: 'Cancelled', badgeClass: 'ntf-red' },
  CHECK_IN_COMPLETED: { label: 'Checked In', badgeClass: 'ntf-blue' },
  CHECK_OUT_COMPLETED: { label: 'Checked Out', badgeClass: 'ntf-slate' },
  WAITLIST_JOINED: { label: 'Waitlist', badgeClass: 'ntf-orange' },
  WAITLIST_SLOT_AVAILABLE: { label: 'Slot Open!', badgeClass: 'ntf-green' },
  WAITLIST_CANCELLED: { label: 'Waitlist', badgeClass: 'ntf-slate' },
  ARRIVAL_REMINDER: { label: 'Reminder', badgeClass: 'ntf-blue' },
  ZONE_STATUS_CHANGED: { label: 'Zone Alert', badgeClass: 'ntf-red' },
  ADMIN_ANNOUNCEMENT: { label: 'Announcement', badgeClass: 'ntf-purple' },
  EMERGENCY_REPORT: { label: 'Safety', badgeClass: 'ntf-orange' },
  SAFETY_REPORT_UPDATED: { label: 'Safety Update', badgeClass: 'ntf-blue' }
}

function NotificationCenter({
  notifications = [],
  onBack,
  onMarkRead,
  onMarkAllRead,
  onOpenZone,
  onOpenBookings
}) {
  const [filter, setFilter] = useState('All')

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications]
  )

  const filtered = useMemo(() => {
    if (filter === 'Unread') return notifications.filter((item) => !item.read)
    if (filter === 'Alerts') {
      return notifications.filter((item) =>
        [
          'WAITLIST_SLOT_AVAILABLE',
          'ARRIVAL_REMINDER',
          'ZONE_STATUS_CHANGED',
          'ADMIN_ANNOUNCEMENT'
        ].includes(item.type)
      )
    }
    return notifications
  }, [notifications, filter])

  return (
    <div className="ntf-page">
      <button type="button" className="ntf-back-button" onClick={onBack}>
        ← Back to Dashboard
      </button>

      <header className="ntf-header">
        <div>
          <span className="ntf-eyebrow">
            PARKSMART FEST / SMART NOTIFICATION CENTER
          </span>
          <h1>Notifications &amp; Alerts</h1>
          <p>
            Track reservation confirmations, cancellations, waiting-list slot
            openings, arrival reminders, zone status changes, and announcements.
          </p>
        </div>
        <DataModeBadge />
      </header>

      <div className="ntf-sns-notice" role="note">
        <strong>Local In-App Delivery:</strong> Notifications are stored locally
        in demo mode. External SMS/email/push delivery via{' '}
        <strong>AWS SNS</strong> is prepared in the backend architecture and is
        not connected yet.
      </div>

      <section className="ntf-toolbar">
        <div className="ntf-filters" role="group" aria-label="Notification filters">
          <button
            type="button"
            className={filter === 'All' ? 'active' : ''}
            onClick={() => setFilter('All')}
          >
            All ({notifications.length})
          </button>
          <button
            type="button"
            className={filter === 'Unread' ? 'active' : ''}
            onClick={() => setFilter('Unread')}
          >
            Unread ({unreadCount})
          </button>
          <button
            type="button"
            className={filter === 'Alerts' ? 'active' : ''}
            onClick={() => setFilter('Alerts')}
          >
            Waitlist &amp; Alerts
          </button>
        </div>

        <button
          type="button"
          className="ntf-mark-all-btn"
          disabled={unreadCount === 0}
          onClick={onMarkAllRead}
        >
          Mark all as read
        </button>
      </section>

      {filtered.length === 0 ? (
        <div className="ntf-empty">
          <h3>No notifications to display.</h3>
          <p>
            {filter === 'Unread'
              ? 'All caught up! Switch to "All" to review earlier updates.'
              : 'Create a reservation, join a waitlist, or check zone updates to receive notifications here.'}
          </p>
        </div>
      ) : (
        <ul className="ntf-list">
          {filtered.map((item) => {
            const meta = TYPE_META[item.type] || {
              label: 'Update',
              badgeClass: 'ntf-slate'
            }

            return (
              <li
                key={item.id}
                className={`ntf-card ${item.read ? 'ntf-read' : 'ntf-unread'}`}
              >
                <div className="ntf-card-top">
                  <div className="ntf-title-group">
                    {!item.read && (
                      <span className="ntf-unread-dot" aria-label="Unread" />
                    )}
                    <span className={`ntf-type-badge ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                    <strong>{item.title}</strong>
                  </div>
                  <time>
                    {item.createdAt
                      ? new Date(item.createdAt).toLocaleString()
                      : ''}
                  </time>
                </div>

                <p className="ntf-message">{item.message}</p>

                <div className="ntf-card-actions">
                  {!item.read && onMarkRead && (
                    <button
                      type="button"
                      className="ntf-btn-secondary"
                      onClick={() => onMarkRead(item.id)}
                    >
                      Mark read
                    </button>
                  )}

                  {item.type === 'WAITLIST_SLOT_AVAILABLE' && onOpenBookings && (
                    <button
                      type="button"
                      className="ntf-btn-primary"
                      onClick={onOpenBookings}
                    >
                      Go to Waitlist / Reserve →
                    </button>
                  )}

                  {item.locationId && onOpenZone && (
                    <button
                      type="button"
                      className="ntf-btn-secondary"
                      onClick={() => onOpenZone(item.locationId)}
                    >
                      View Zone
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

export default NotificationCenter
