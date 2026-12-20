import { useMemo, useState } from 'react'
import { forecastDemand } from './festcastEngine'
import DataModeBadge from '../../components/common/DataModeBadge'
import './FestCastPanel.css'

function FestCastPanel({ locations = [], onBack, onReserve }) {
  const [targetHour, setTargetHour] = useState(18)
  const [eventIntensity, setEventIntensity] = useState('Normal')

  const forecast = useMemo(
    () => forecastDemand(locations, { targetHour, eventIntensity }),
    [locations, targetHour, eventIntensity]
  )

  return (
    <div className="festcast-page">
      <header className="festcast-header">
        <div className="festcast-header-top">
          <button
            type="button"
            className="festcast-back-button"
            onClick={onBack}
          >
            ← Back to Dashboard
          </button>
          <DataModeBadge />
        </div>

        <span className="festcast-eyebrow">
          PARKSMART FEST / FESTCAST DEMAND FORECAST
        </span>
        <h1>Festival Parking Demand Estimator</h1>
        <p>
          Explore projected occupancy across zones using a transparent,
          rule-based baseline heuristic — ready to swap with AWS Lambda or
          SageMaker when historical datasets exist.
        </p>
      </header>

      <div className="festcast-disclaimer-box" role="note">
        <strong>Baseline Heuristic Notice (Not a Trained AI Model):</strong>{' '}
        {forecast.confidence}. Estimates are derived mathematically from current
        occupancy, time-of-day curves, and selected event intensity.
      </div>

      <section className="festcast-controls">
        <label>
          Target arrival hour: <strong>{String(targetHour).padStart(2, '0')}:00</strong>
          <input
            type="range"
            min="8"
            max="22"
            step="1"
            value={targetHour}
            onChange={(event) => setTargetHour(Number(event.target.value))}
          />
          <div className="range-ticks">
            <span>08:00</span>
            <span>15:00</span>
            <span>22:00</span>
          </div>
        </label>

        <label>
          Festival crowd intensity
          <select
            value={eventIntensity}
            onChange={(event) => setEventIntensity(event.target.value)}
          >
            <option value="Light">Light attendance (×0.88)</option>
            <option value="Normal">Normal festival flow (×1.00)</option>
            <option value="Peak">Peak event / headliner (×1.18)</option>
          </select>
        </label>

        <div className="festcast-alert-stat">
          <span>Potentially crowded zones</span>
          <strong
            className={
              forecast.crowdedZones.length > 0 ? 'risk-high-text' : 'risk-low-text'
            }
          >
            {forecast.crowdedZones.length} / {forecast.zones.length}
          </strong>
        </div>
      </section>

      <section className="festcast-card">
        <div className="festcast-card-heading">
          <h2>Average Estimated Occupancy by Hour</h2>
          <span>{eventIntensity} intensity · Heuristic curve</span>
        </div>

        <div className="festcast-bars" role="img" aria-label="Hourly predicted occupancy bar chart">
          {forecast.hourlyTrend.map((point) => {
            const isSelected = point.hour === targetHour
            const barClass =
              point.predictedOccupancyPct >= 85
                ? 'bar-high'
                : point.predictedOccupancyPct >= 60
                  ? 'bar-moderate'
                  : 'bar-low'

            return (
              <button
                type="button"
                key={point.hour}
                className={`festcast-bar-col ${isSelected ? 'selected-hour' : ''}`}
                onClick={() => setTargetHour(point.hour)}
                title={`${point.label}: ~${point.predictedOccupancyPct}% estimated occupancy`}
              >
                <span className="bar-value">{point.predictedOccupancyPct}%</span>
                <div className="bar-track">
                  <div
                    className={`bar-fill ${barClass}`}
                    style={{ height: `${point.predictedOccupancyPct}%` }}
                  />
                </div>
                <span className="bar-label">{point.hour}h</span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="festcast-zone-section">
        <div className="festcast-section-title">
          <h2>Zone-by-Zone Outlook for {String(targetHour).padStart(2, '0')}:00</h2>
          <p>Sorted by current zone order; high-risk zones exceed 85% projected occupancy.</p>
        </div>

        <div className="festcast-zone-grid">
          {forecast.zones.map((zone) => (
            <article className="festcast-zone-card" key={zone.locationId}>
              <div className="zone-forecast-top">
                <h3>{zone.locationName}</h3>
                <span className={`risk-badge risk-${zone.riskLevel.toLowerCase()}`}>
                  {zone.riskLevel} demand
                </span>
              </div>

              <div className="forecast-compare">
                <div>
                  <span>Current (demo)</span>
                  <strong>{zone.currentOccupancyPct}%</strong>
                </div>
                <div>
                  <span>Estimated ({String(targetHour).padStart(2, '0')}:00)</span>
                  <strong>{zone.predictedOccupancyPct}%</strong>
                </div>
                <div>
                  <span>Est. free</span>
                  <strong>{zone.estimatedOpenSlots}</strong>
                </div>
              </div>

              <div className="forecast-meter">
                <div
                  className={`forecast-meter-fill risk-fill-${zone.riskLevel.toLowerCase()}`}
                  style={{ width: `${zone.predictedOccupancyPct}%` }}
                />
              </div>

              <p className="forecast-rationale">{zone.rationale}</p>

              <div className="suggested-windows">
                <span>Suggested quieter arrival times:</span>
                <div className="window-chips">
                  {zone.suggestedArrivalWindows.map((win) => (
                    <button
                      type="button"
                      key={win.hour}
                      className="window-chip"
                      onClick={() => setTargetHour(win.hour)}
                    >
                      {win.label} (~{win.predictedOccupancyPct}%)
                    </button>
                  ))}
                </div>
              </div>

              {onReserve &&
                zone.zoneStatus !== 'Blocked' &&
                zone.zoneStatus !== 'Maintenance' && (
                  <button
                    type="button"
                    className="festcast-reserve-btn"
                    onClick={() => onReserve(zone.locationId)}
                  >
                    Reserve before peak →
                  </button>
                )}
            </article>
          ))}
        </div>
      </section>

      <section className="festcast-limitations">
        <h3>Model Limitations &amp; AWS Upgrade Path</h3>
        <ul>
          {forecast.limitations.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  )
}

export default FestCastPanel
