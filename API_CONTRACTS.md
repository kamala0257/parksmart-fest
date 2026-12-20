# ParkSmart Fest — API Contracts

> Canonical HTTP API Gateway (v2) + AWS Lambda request/response specification. See also [docs/API_CONTRACT.md](./docs/API_CONTRACT.md).

## Standard Envelope

Success (`200` / `201`):
```json
{
  "ok": true,
  "data": {},
  "error": null,
  "meta": {
    "mode": "api",
    "timestamp": "2026-12-20T12:00:00.000Z"
  }
}
```

Error (`4xx` / `5xx`):
```json
{
  "ok": false,
  "data": null,
  "error": {
    "code": "SLOT_ALREADY_RESERVED",
    "message": "Slot A05 is unavailable for atomic reservation.",
    "details": null
  },
  "meta": {
    "mode": "api",
    "timestamp": "2026-12-20T12:00:00.000Z"
  }
}
```

## Endpoints

| Method & Path | Lambda Handler | Auth | Purpose |
| --- | --- | --- | --- |
| `GET /locations` | `parking.getLocationsHandler` | Public | List parking zones & live capacity |
| `GET /locations/{locationId}` | `parking.getLocationByIdHandler` | Public | Single facility details, hours, pricing, exits |
| `GET /locations/{locationId}/slots` | `parking.getSlotAvailabilityHandler` | Public | Canonical slot statuses (`available`, `occupied`, `reserved`, `blocked`, `unknown`, `out_of_service`) |
| `PATCH /locations/{locationId}/exits/{exitId}` | `parking.updateExitStatusHandler` | Cognito `Admins` | Update exit status (`open`, `blocked`) using optimistic concurrency |
| `GET /parking/search` | *Universal Search Lambda (Future)* | Public | Query `?destLat=&destLng=&radiusMeters=&userLat=&userLng=` for destination-based discovery |
| `GET /geocode` | *Geocoding Proxy Lambda (Future)* | Public | Query `?q=&limit=` hiding third-party geocoding API keys on backend |
| `GET /routes` | *Directions Proxy Lambda (Future)* | Public | Query `?fromLat=&fromLng=&toLat=&toLng=&mode=driving\|walking` |
| `POST /reservations` | `reservations.createReservationHandler` | Cognito JWT (required) | Atomic conditional reservation (`TransactWriteCommand`), bound to verified Cognito `sub`; rejects past arrival dates & duplicate vehicle/date bookings |
| `POST /reservations/{bookingId}/cancel` | `reservations.cancelReservationHandler` | Owner / Cognito `Admins` (JWT required) | Cancel booking & atomically free bay (enforces JWT ownership or admin role) |
| `GET /reservations` | `reservations.getReservationsHandler` | Owner / Cognito `Admins` (JWT required) | List/search bookings (admins see all; visitors see only their own bookings) |
| `PATCH /locations/{locationId}/slots/{slotId}` | `admin.updateSlotStatusHandler` | Cognito `Admins` | Update bay status (`available`, `occupied`, `reserved`, `blocked`, `unknown`, `out_of_service`) |
| `GET /traffic` | *Traffic Proxy Lambda (Future)* | Public | Returns road corridor congestion (`flowing`, `moderate`, `heavy`, `severe`) & verified incidents |
| `POST /recommendations` | `intelligence.getRecommendationsHandler` | Public | CrowdFlow facility recommendations |
| `GET /predictions/demand` | `intelligence.getDemandPredictionsHandler` | Public | FestCast demand forecast (`targetHour`, `eventIntensity`) |
| `POST /admin/locations` | `admin.addLocationHandler` | Cognito `Admins` | Create zone |
| `PATCH /admin/locations/{locationId}` | `admin.updateLocationHandler` | Cognito `Admins` | Edit zone status, congestion, metadata (allowlisted targeted update) |
| `DELETE /admin/locations/{locationId}` | `admin.deleteLocationHandler` | Cognito `Admins` | Delete zone |
| `GET /admin/activity` | `admin.getActivityLogHandler` | Cognito `Admins` | Fetch recent activity log events (`?limit=1..100`) |
| `PATCH /admin/locations/{locationId}/queue` | `enhancements.updateZoneQueueHandler` | Cognito `Admins` | Update QueueSense length & wait estimate |
| `POST /admin/gate/verify`, `/checkin`, `/checkout`, `/walkin` | `enhancements.*` | Cognito `Admins` | QR verification, entry/exit check-in & walk-in capture |
| `POST /admin/reservations/release-expired` | `enhancements.releaseExpiredReservationsHandler` | Cognito `Admins` | Release overdue / no-show reservations |
| `GET /waitlist`, `POST /waitlist`, `POST /waitlist/{id}/cancel` | `enhancements.*` | Public / Admin | Waitlist queue & cancellations |
| `GET /parkback`, `POST /parkback`, `POST /parkback/{parkedId}/retrieve` | `enhancements.*` | Public | ParkBack saved vehicle bay & retrieval |
| `GET /notifications`, `PATCH /notifications/{id}/read`, `DELETE /notifications/{id}` | `enhancements.*` | Public | In-app Notification Center & SNS bridge |
| `POST /admin/announcements` | `enhancements.publishAnnouncementHandler` | Cognito `Admins` | Broadcast announcement (optional SNS fan-out) |
| `GET /safety-reports`, `POST /safety-reports`, `PATCH /admin/safety-reports/{id}` | `enhancements.*` | Public / Admin | Emergency, blocked-exit, & SlotGuard reporting |
| `POST /admin/locations/{id}/cameras`, `DELETE /admin/locations/{id}/cameras/{camId}` | `enhancements.*` | Cognito `Admins` | Configure IP camera streams |
| `POST /vision/frames` | `enhancements.ingestVisionFrameHandler` | Service / Admin | Anonymous bay occupancy CV inference ingestion |

## Example Payloads

### `POST /reservations`
```json
{
  "locationId": "1",
  "slotId": "A07",
  "visitorName": "Ananya Rao",
  "visitorPhone": "9876543210",
  "vehicleType": "EV",
  "vehicleNumber": "AP05EV1234",
  "arrivalDate": "2026-12-21",
  "arrivalTime": "10:00",
  "accessibilityRequested": false
}
```

### `GET /traffic` (Proxy Response Shape)
```json
{
  "ok": true,
  "data": {
    "sourceLabel": "Backend Traffic Proxy API",
    "lastUpdated": "2026-12-20T12:00:00.000Z",
    "verifiedIncidents": [],
    "segments": [
      {
        "id": "SEG-MAIN-CENTRAL",
        "roadName": "Main Festival Road",
        "direction": "Westbound toward Clock Tower Junction",
        "congestionLevel": "heavy",
        "baseTravelMinutes": 4,
        "delayMinutes": 9,
        "totalMinutes": 13,
        "distanceKm": 0.55,
        "coordinates": [[17.6918, 83.0052], [17.691, 83.003]]
      }
    ]
  }
}
```
