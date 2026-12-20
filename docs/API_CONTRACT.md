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
| 4 | `POST /reservations` | `handlers/reservations.createReservationHandler` | Public / Optional JWT | Create reservation atomically (DynamoDB transaction) |
| 5 | `POST /reservations/{bookingId}/cancel` | `handlers/reservations.cancelReservationHandler` | Owner / Admin | Cancel booking & release slot atomically |
| 6 | `GET /reservations` | `handlers/reservations.getReservationsHandler` | Optional JWT / Admin | Query reservations (`?status=&locationId=&query=`) |
| 7 | `PATCH /locations/{locationId}/slots/{slotId}` | `handlers/admin.updateSlotStatusHandler` | Cognito `Admins` | Update slot status (`available`, `occupied`, `reserved`, `blocked`) |
| 8 | `POST /recommendations` | `handlers/intelligence.getRecommendationsHandler` | Public | CrowdFlow ranked recommendations |
| 9 | `GET /predictions/demand` | `handlers/intelligence.getDemandPredictionsHandler` | Public | FestCast demand forecast (`?targetHour=&eventIntensity=`) |
| 10a | `POST /admin/locations` | `handlers/admin.addLocationHandler` | Cognito `Admins` | Add parking zone |
| 10b | `PATCH /admin/locations/{locationId}` | `handlers/admin.updateLocationHandler` | Cognito `Admins` | Edit zone details, status, or congestion |
| 10c | `DELETE /admin/locations/{locationId}` | `handlers/admin.deleteLocationHandler` | Cognito `Admins` | Delete parking zone |
| 10d | `GET /admin/activity` | `handlers/admin.getActivityLogHandler` | Cognito `Admins` | Fetch recent activity log events |
| 11 | `PATCH /locations/{locationId}/exits/{exitId}` | `handlers/parking.updateExitStatusHandler` | Public / Admin | SafeExit report blocked/reopened exit |
| 12 | `GET /waitlist` / `POST /waitlist` / `POST /waitlist/{waitlistId}/cancel` | `handlers/enhancements` | Public / Admin | Smart Parking Waitlist queue & cancellations |
| 13 | `POST /admin/gate/verify`, `/checkin`, `/checkout`, `/walkin` | `handlers/enhancements` | Cognito `Admins` | QR verification, check-in, check-out, walk-in entry |
| 14 | `GET /notifications`, `PATCH /notifications/{id}/read`, `POST /notifications/read-all` | `handlers/enhancements` | Public | In-app Smart Notification Center |
| 15 | `POST /admin/announcements` | `handlers/enhancements.publishAnnouncementHandler` | Cognito `Admins` | Publish announcement (optional AWS SNS broadcast) |
| 16 | `GET /safety-reports`, `POST /safety-reports`, `PATCH /admin/safety-reports/{reportId}` | `handlers/enhancements` | Public / Admin | Emergency & safety issue reporting and resolution |
| 17 | `GET /parked-vehicles`, `POST /parked-vehicles`, `POST /parked-vehicles/{recordId}/retrieve` | `handlers/enhancements` | Public | ParkBack saved vehicle bays & retrieval |
| 18 | `PATCH /admin/locations/{locationId}/queue` | `handlers/enhancements.updateZoneQueueHandler` | Cognito `Admins` | QueueSense live gate queue count & wait time update |
| 19 | `POST /admin/reservations/release-expired` | `handlers/enhancements.releaseExpiredReservationsHandler` | Cognito `Admins` | SlotGuard overdue reservation release |
| 20 | `POST /admin/locations/{locationId}/cameras`, `DELETE /admin/locations/{locationId}/cameras/{cameraId}` | `handlers/enhancements` | Cognito `Admins` | Camera stream configuration & removal |
| 21 | `POST /vision/frames` | `handlers/enhancements.ingestVisionFrameHandler` | Service / Admin | CV occupancy & lane-obstruction inference ingestion (anonymous, confidence-filtered) |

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
