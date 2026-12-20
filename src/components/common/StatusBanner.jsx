import './common.css'

function StatusBanner({
  variant = 'info',
  title,
  message,
  onRetry,
  onDismiss,
  retryLabel = 'Retry'
}) {
  if (!message && !title) return null

  const role = variant === 'error' ? 'alert' : 'status'

  return (
    <div className={`ps-banner ps-banner-${variant}`} role={role}>
      <div className="ps-banner-body">
        {title && <strong>{title}</strong>}
        {message && <span>{message}</span>}
      </div>

      <div className="ps-banner-actions">
        {onRetry && (
          <button
            type="button"
            className="ps-banner-btn"
            onClick={onRetry}
          >
            {retryLabel}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            className="ps-banner-dismiss"
            onClick={onDismiss}
            aria-label="Dismiss message"
          >
            ✕
          </button>
        )}
      </div>
    </div>
  )
}

export default StatusBanner
