import { useMemo, useState } from 'react'
import { appConfig } from '../../config/appConfig'
import DataModeBadge from '../../components/common/DataModeBadge'
import StatusBanner from '../../components/common/StatusBanner'
import './EmergencyPanel.css'

const REPORT_CATEGORIES = [
  { value: 'blocked_exit', label: 'Blocked Parking Exit' },
  { value: 'unauthorized_occupation', label: 'SlotGuard: Unauthorized Bay Occupation' },
  { value: 'lane_blocked', label: 'SlotGuard: Blocked Internal Driving Lane' },
  { value: 'parking_problem', label: 'Parking Problem / Bay Obstruction' },
  { value: 'inaccessible_area', label: 'Inaccessible Parking Area' },
  { value: 'safety_concern', label: 'Safety or Lighting Concern' }
]

function EmergencyPanel({
  locations = [],
  reports = [],
  onBack,
  onOpenSafeExit,
  onSubmitReport
}) {
  const [category, setCategory] = useState('blocked_exit')
  const [locationId, setLocationId] = useState(
    locations[0]?.id ? String(locations[0].id) : ''
  )
  const [exitId, setExitId] = useState('')
  const [reporterName, setReporterName] = useState('')
  const [contactInfo, setContactInfo] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState(null)

  const selectedZone = useMemo(
    () => locations.find((loc) => String(loc.id) === String(locationId)) || null,
    [locations, locationId]
  )

  const availableExits = useMemo(
    () => selectedZone?.exits || [],
    [selectedZone]
  )

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFeedback(null)

    if (description.trim().length < 6) {
      setFeedback({
        variant: 'error',
        message: 'Please provide details about the issue (at least 6 characters).'
      })
      return
    }

    setSubmitting(true)
    try {
      const res = await onSubmitReport({
        category,
        locationId: locationId || null,
        exitId: category === 'blocked_exit' ? exitId || null : null,
        reporterName: reporterName.trim(),
        contactInfo: contactInfo.trim(),
        description: description.trim()
      })
      if (res?.ok) {
        setFeedback({
          variant: 'success',
          message: `Report ${res.data?.report?.reportId || ''} submitted. Administrators can review and update its status.`
        })
        setDescription('')
        setExitId('')
      } else {
        setFeedback({
          variant: 'error',
          message: res?.error?.message || 'Unable to submit assistance report.'
        })
      }
    } catch (err) {
      setFeedback({
        variant: 'error',
        message: err?.message || 'Unexpected error submitting report.'
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="emergency-page">
      <button type="button" className="emergency-back-button" onClick={onBack}>
        ← Back to Dashboard
      </button>

      <header className="emergency-header">
        <div>
          <span className="emergency-eyebrow">
            PARKSMART FEST / EMERGENCY &amp; SAFETY ASSISTANCE
          </span>
          <h1>Emergency Assistance &amp; Issue Reporting</h1>
          <p>
            View configurable event desk contacts and submit blocked-exit,
            accessibility, parking, or safety reports directly to operations.
          </p>
        </div>
        <DataModeBadge />
      </header>

      <section className="emergency-contacts-card" aria-label="Configurable emergency contact information">
        <div className="contacts-head">
          <div>
            <h2>Configurable Event Assistance Contacts</h2>
            <p>
              Configured via public <code>VITE_EMERGENCY_*</code> environment
              variables. These are configurable organizer placeholders — not
              verified official emergency dispatch numbers.
            </p>
          </div>
          {onOpenSafeExit && (
            <button
              type="button"
              className="emergency-safeexit-link"
              onClick={onOpenSafeExit}
            >
              Open SafeExit Map →
            </button>
          )}
        </div>

        <div className="contacts-grid">
          <div className="contact-box">
            <span>Control Desk</span>
            <strong>{appConfig.emergencyContacts.controlRoomName}</strong>
            <small>{appConfig.emergencyContacts.controlRoomPhone}</small>
          </div>
          <div className="contact-box">
            <span>Venue Security Desk (Configurable)</span>
            <strong>On-Site Parking Security</strong>
            <small>{appConfig.emergencyContacts.securityContact}</small>
          </div>
          <div className="contact-box">
            <span>First Aid / Medical Desk (Configurable)</span>
            <strong>Festival Medical Booth</strong>
            <small>{appConfig.emergencyContacts.medicalContact}</small>
          </div>
        </div>
      </section>

      {feedback && (
        <StatusBanner
          variant={feedback.variant}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <div className="emergency-layout">
        <section className="emergency-form-card">
          <h2>Submit a Report</h2>
          <p>
            Reports are logged immediately in local storage (or DynamoDB when
            API mode is configured) for administrator review.
          </p>

          <form onSubmit={handleSubmit} noValidate>
            <label>
              Issue category *
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                {REPORT_CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Parking zone
              <select
                value={locationId}
                onChange={(e) => {
                  setLocationId(e.target.value)
                  setExitId('')
                }}
              >
                <option value="">General festival area</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </label>

            {category === 'blocked_exit' && availableExits.length > 0 && (
              <label>
                Specific exit lane (updates SafeExit status)
                <select
                  value={exitId}
                  onChange={(e) => setExitId(e.target.value)}
                >
                  <option value="">Select exit lane (optional)</option>
                  {availableExits.map((exit) => (
                    <option key={exit.id} value={exit.id}>
                      {exit.name} ({exit.status})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="emergency-two-col">
              <label>
                Your name (optional)
                <input
                  type="text"
                  placeholder="Visitor name"
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                />
              </label>
              <label>
                Phone / Vehicle plate (optional)
                <input
                  type="text"
                  placeholder="For follow-up"
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                />
              </label>
            </div>

            <label>
              Description *
              <textarea
                rows="4"
                placeholder="Describe the blocked exit, accessibility barrier, parking obstruction, or safety concern..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </label>

            <button
              type="submit"
              className="emergency-submit-btn"
              disabled={submitting}
            >
              {submitting ? 'Submitting...' : 'Submit Assistance Report'}
            </button>
          </form>
        </section>

        <section className="emergency-reports-card">
          <h2>Recent Submitted Reports ({reports.length})</h2>
          {reports.length === 0 ? (
            <p className="emergency-empty">
              No safety or parking issue reports submitted yet.
            </p>
          ) : (
            <ul className="emergency-reports-list">
              {reports.map((report) => (
                <li key={report.reportId} className="emergency-report-item">
                  <div className="report-top">
                    <code>{report.reportId}</code>
                    <span
                      className={`report-status status-${report.status.toLowerCase().replace(/\s+/g, '-')}`}
                    >
                      {report.status}
                    </span>
                  </div>
                  <strong>
                    {REPORT_CATEGORIES.find((c) => c.value === report.category)
                      ?.label || report.category}{' '}
                    · {report.locationName}
                  </strong>
                  <p>{report.description}</p>
                  {report.resolutionNote && (
                    <p className="report-resolution">
                      Admin update: {report.resolutionNote}
                    </p>
                  )}
                  <small>
                    Submitted by {report.reporterName} ·{' '}
                    {report.createdAt
                      ? new Date(report.createdAt).toLocaleString()
                      : ''}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

export default EmergencyPanel
