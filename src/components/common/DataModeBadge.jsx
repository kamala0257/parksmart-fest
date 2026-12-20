import { isApiMode, isApiConfigured } from '../../config/appConfig'
import './common.css'

function DataModeBadge({ compact = false }) {
  const apiMode = isApiMode()
  const configured = isApiConfigured()

  const label = !apiMode
    ? compact
      ? 'DEMO'
      : 'DEMO MODE · Simulated local data'
    : configured
      ? compact
        ? 'API'
        : 'API MODE · AWS Endpoint Configured'
      : compact
        ? 'API UNSET'
        : 'API MODE · Endpoint Not Configured'

  const variant = !apiMode
    ? 'badge-demo'
    : configured
      ? 'badge-api'
      : 'badge-error'

  return (
    <span className={`ps-mode-badge ${variant}`} role="status">
      <span className="ps-mode-dot" aria-hidden="true" />
      {label}
    </span>
  )
}

export default DataModeBadge
