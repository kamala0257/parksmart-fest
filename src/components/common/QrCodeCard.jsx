import { useMemo } from 'react'
import { buildReservationQrPayload, generateQrMatrix } from '../../utils/qrCode'
import './common.css'

function QrCodeCard({ booking, size = 168, showPayload = true }) {
  const payload = useMemo(
    () => buildReservationQrPayload(booking),
    [booking]
  )
  const matrix = useMemo(
    () => (payload ? generateQrMatrix(payload) : null),
    [payload]
  )

  if (!matrix) return null

  const quietZone = 3
  const viewSize = matrix.size + quietZone * 2

  return (
    <div className="ps-qr-card">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${viewSize} ${viewSize}`}
        role="img"
        aria-label={`QR check-in code for reservation ${booking.bookingId}`}
        shapeRendering="crispEdges"
        className="ps-qr-svg"
      >
        <rect width={viewSize} height={viewSize} fill="#ffffff" />
        {matrix.modules.map((row, r) =>
          row.map((dark, c) =>
            dark ? (
              <rect
                key={`${r}-${c}`}
                x={c + quietZone}
                y={r + quietZone}
                width={1}
                height={1}
                fill="#111827"
              />
            ) : null
          )
        )}
      </svg>

      <div className="ps-qr-meta">
        <strong>Gate Check-In QR</strong>
        <small>Present at parking entrance</small>
        {showPayload && <code>{booking.bookingId}</code>}
      </div>
    </div>
  )
}

export default QrCodeCard
