# ParkSmart Fest — API Contract

All endpoints return a consistent JSON envelope:

```json
{
  "ok": true,
  "data": {},
  "error": null,
  "meta": {
    "mode": "api",
    "timestamp": "2026-12-20T03:30:00.000Z"
  }
}
```

Error envelope:

```json
{
  "ok": false,
  "data": null,
  "error": {
    "code": "SLOT_ALREADY_RESERVED",
    "message": "Reservation conflict: the slot or zone capacity changed simultaneously.",
    "details": null
  },
  "meta": {
    "mode": "api",
    "timestamp": "2026-12-20T03:30:00.000Z"
  }
}
```

## Endpoints

| # | Method & Path | Lambda Handler | Auth | Purpose |
| --- | --- | --- | --- | --- |
| 1 | `GET /locations` | `handlers/parking.getLocationsHandler` | Public | List all parking zones |
| 2 | `GET /locations/{locationId}` | `handlers/parking.getLocationByIdHandler` | Public | Get single parking zone details |
| 3 | `GET /locations/{locationId}/slots` | `handlers/parking.getSlotAvailabilityHandler` | Public | Get slot-level availability for a zone |
| 4 | `POST /reservations` | `handlers/reservations.createReservationHandler` | Cognito JWT (required) | Create reservation atomically (DynamoDB transaction), bound to verified Cognito `sub` |
| 5 | `POST /reservations/{bookingId}/cancel` | `handlers/reservations.cancelReservationHandler` | Owner / Cognito `Admins` (JWT required) | Cancel booking & release slot atomically |
| 6 | `GET /reservations` | `handlers/reservations.getReservationsHandler` | Owner / Cognito `Admins` (JWT required) | Query reservations (`?status=&locationId=&query=`; scoped to owner unless admin) |
| 7 | `PATCH /locations/{locationId}/slots/{slotId}` | `handlers/admin.updateSlotStatusHandler` | Cognito `Admins` | Update slot status (`available`, `occupied`, `reserved`, `blocked`, `unknown`, `out_of_service`) |
| 8 | `POST /recommendations` | `handlers/intelligence.getRecommendationsHandler` | Public | CrowdFlow ranked recommendations |
| 9 | `GET /predictions/demand` | `handlers/intelligence.getDemandPredictionsHandler` | Public | FestCast demand forecast (`?targetHour=&eventIntensity=`) |
| 10a | `POST /admin/locations` | `handlers/admin.addLocationHandler` | Cognito `Admins` | Add parking zone |
| 10b | `PATCH /admin/locations/{locationId}` | `handlers/admin.updateLocationHandler` | Cognito `Admins` | Edit zone details, status, or congestion (allowlisted targeted update) |
| 10c | `DELETE /admin/locations/{locationId}` | `handlers/admin.deleteLocationHandler` | Cognito `Admins` | Delete parking zone |
| 10d | `GET /admin/activity` | `handlers/admin.getActivityLogHandler` | Cognito `Admins` | Fetch recent activity log events (`?limit=1..100`) |
| 11 | `PATCH /locations/{locationId}/exits/{exitId}` | `handlers/parking.updateExitStatusHandler` | Cognito `Admins` | SafeExit update exit status (`open`, `blocked`) |
| 12 | `GET /waitlist` / `POST /waitlist` / `POST /waitlist/{waitlistId}/cancel` | `handlers/enhancements` *(not wired yet)* | Public / Admin | Smart Parking Waitlist queue & cancellations |
| 13 | `POST /admin/gate/verify`, `/checkin`, `/checkout`, `/walkin` | `handlers/enhancements` *(not wired yet)* | Cognito `Admins` | QR verification, check-in, check-out, walk-in entry |
| 14 | `GET /notifications`, `PATCH /notifications/{id}/read`, `POST /notifications/read-all`, `DELETE /notifications/{id}`, `DELETE /notifications` | `handlers/enhancements` *(not wired yet)* | Public / Admin | In-app Smart Notification Center |
| 15 | `POST /admin/announcements` | `handlers/enhancements.publishAnnouncementHandler` *(factory)* | Cognito `Admins` | Publish announcement (optional AWS SNS broadcast) |
| 16 | `GET /safety-reports`, `POST /safety-reports`, `PATCH /admin/safety-reports/{reportId}` | `handlers/enhancements` *(not wired yet)* | Public / Admin | Emergency & safety issue reporting and resolution |
| 17 | `GET /parkback`, `POST /parkback`, `POST /parkback/{parkedId}/retrieve` | `handlers/enhancements` *(not wired yet)* | Public | ParkBack saved vehicle bays & retrieval |
| 18 | `PATCH /admin/locations/{locationId}/queue` | `handlers/enhancements.updateZoneQueueHandler` *(factory)* | Cognito `Admins` | QueueSense live gate queue count & wait time update |
| 19 | `POST /admin/reservations/release-expired` | `handlers/enhancements.releaseExpiredReservationsHandler` *(factory)* | Cognito `Admins` | SlotGuard overdue reservation release |
| 20 | `POST /admin/locations/{locationId}/cameras`, `DELETE /admin/locations/{locationId}/cameras/{cameraId}` | `handlers/enhancements` *(not wired yet)* | Cognito `Admins` | Camera stream configuration & removal |
| 21 | `POST /vision/frames` | `handlers/enhancements.ingestVisionFrameHandler` *(factory)* | Cognito `Admins` | CV occupancy & lane-obstruction inference ingestion (anonymous, confidence-filtered) |

## Sample Requests

### `POST /reservations`
```json
{
  "locationId": "1",
  "slotId": "A05",
  "visitorName": "Ananya Rao",
  "visitorPhone": "9876543210",
  "vehicleType": "Car",
  "vehicleNumber": "AP05AB1234",
  "arrivalDate": "2026-12-21",
  "arrivalTime": "10:00",
  "accessibilityRequested": false
}
```

### `POST /recommendations`
```json
{
  "destination": "Main Festival Entrance",
  "vehicle": "Car",
  "maxDistance": 2,
  "accessibleOnly": true,
  "familyOnly": false,
  "specialVehicleOnly": false
}
```
