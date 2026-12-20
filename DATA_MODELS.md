# ParkSmart Fest — Data Models & DynamoDB Schemas

> Canonical source of truth: [backend/src/models/dynamoSchemas.js](./backend/src/models/dynamoSchemas.js) & [src/services/occupancyService.js](./src/services/occupancyService.js).

## 1. Users (`ParkSmartUsers`)
- **Partition Key:** `userId` (`S` — Cognito `sub`)
- **GSI:** `EmailIndex` (`email` `S`)
- **Attributes:** `userId`, `email`, `fullName`, `phone`, `role` (`visitor` | `admin`), `preferredLanguage` (`en-IN` | `te-IN`), `createdAt`, `updatedAt`.

## 2. Parking Facilities / Zones (`ParkSmartLocations`)
- **Partition Key:** `locationId` (`S`)
- **GSI:** `StatusIndex` (`status` `S`, `distanceKm` `N`)
- **Attributes:** `name`, `address`, `totalSlots`, `occupiedSlots`, `reservedSlots`, `distance`, `distanceKm`, `lat`, `lng`, `boundary`, `entrancePoint`, `alternativeEntrances`, `emergencyAssemblyPoint`, `surroundingRoads`, `nearbyLandmarks`, `pricePerHour`, `pricingNote`, `openingHours`, `isOpeningVerified`, `isAvailabilityVerified`, `isDemoLocation`, `status` (`open` | `blocked` | `maintenance`), `congestionLevel` (`Low` | `Moderate` | `Heavy`), `queueLengthVehicles`, `estimatedWaitMinutes`, `vehicleTypes`, `accessible`, `accessibleSlots`, `evChargingSlots`, `familyDropOff`, `familyDropOffSlots`, `cameras`, `exits`, `version`, `updatedAt`.

## 3. Canonical Parking Slots (`ParkSmartSlots`)
Canonical backend attribute is `status` (lowercase). `src/services/occupancyService.js` (`normalizeSlotModel`) maps it to uppercase UI `occupancyStatus` (`AVAILABLE` | `OCCUPIED` | `RESERVED` | `UNKNOWN` | `OUT_OF_SERVICE`).
- **Partition Key:** `locationId` (`S`) | **Sort Key:** `slotId` (`S`)
- **GSI:** `LocationStatusIndex` (`locationId` `S`, `status` `S`)
- **Attributes:**
  - `slotId`, `facilityId`, `zone`, `coordinates` (`{ gridRow, gridCol, facilityLat, facilityLng }`)
  - `status`: **`available` | `occupied` | `reserved` | `blocked` | `unknown` | `out_of_service`** (`unknown` is never treated as `available`)
  - `reservationStatus`: `NONE` | `RESERVED` | `IN_USE` | `DISABLED` | `UNVERIFIED`
  - `vehicleTypes`, `isEvCharging`, `isAccessible`, `isFamilyDropOff`
  - `lastUpdated` (ISO timestamp, checked against 5-min `isOccupancyStale`), `dataSource` (`demo-simulator` | `ultrasonic-sensor` | `iot-gateway` | `cv-camera` | `backend-api`), `confidence` (number or `null`), `activeBookingId`.

## 4. Reservations (`ParkSmartReservations`)
- **Partition Key:** `bookingId` (`S`, format `PSF-YYYYMMDD-XXXXXX`)
- **GSIs:** `LocationDateIndex` (`locationId`, `arrivalDate`), `VehicleDateIndex` (`vehicleNumber`, `arrivalDate`), `StatusExpiryIndex` (`status`, `expiresAtEpoch`)
- **Attributes:** `bookingId`, `userId`, `visitorName`, `visitorPhone`, `vehicleNumber`, `vehicleType`, `locationId`, `locationName`, `slotId`, `arrivalDate`, `arrivalTime`, `arrivalWindowMinutes`, `expiresAtEpoch`, `accessibilityRequested`, `status` (`Confirmed` | `Checked In` | `Checked Out` | `Cancelled` | `Expired`), `checkedInAt`, `checkedOutAt`, `isWalkIn`, `cancelledBy`, `cancellationReason`, `createdAt`, `updatedAt`.

## 5. Traffic Conditions (Frontend Model / Proxy Payload)
- `id` (`SEG-*`), `roadName`, `direction`, `servesLocationIds`, `coordinates`, `baseTravelMinutes`, `delayMinutes`, `totalMinutes`, `distanceKm`, `congestionLevel` (`flowing` | `moderate` | `heavy` | `severe` | `unknown`), `verifiedIncident` (`null` unless supplied by verified provider).

## 6. Alerts & Notifications (`ParkSmartNotifications`)
- **Partition Key:** `recipientKey` (`S`), **Sort Key:** `createdAtId` (`S`, TTL on `ttlEpoch`)
- **Attributes:** `id`, `type`, `title`, `message`, `category` (`Traffic & Queue` | `Parking & Slots` | `Reservations` | `GPS & System`), `priority` (`high` | `medium` | `low`), `source` (`Simulated` | `Provider-reported` | `Backend-reported`), `locationId`, `bookingId`, `read`, `snsMessageId`, `createdAt`.

## 7. Sensor & CV Occupancy Events (`ParkSmartActivity` / Future IoT Stream)
- **CV Frame Schema (`backend/src/services/visionService.js`):**
  `locationId`, `cameraId`, `capturedAt`, `confidenceThreshold` (default `0.75`), `detections`: `[{ slotId, eventType, confidence }]` where `eventType` ∈ `vehicle_entering | vehicle_leaving | slot_occupied | slot_vacant | misaligned_vehicle | lane_blocked`. Rejects personal identity fields (`PRIVACY_POLICY_VIOLATION`).

## 8. Additional Supporting Tables
- **`ParkSmartWaitlist`** (`PK: waitlistId`, `GSI: LocationCreatedIndex`)
- **`ParkSmartSafetyReports`** (`PK: reportId`, `GSI: StatusCreatedIndex`)
- **`ParkSmartParkedVehicles`** (`PK: parkedId`, `GSI: LocationStatusIndex`)

## Conditional Double-Booking Prevention
`backend/src/repositories/dynamoRepository.js` enforces atomicity via `TransactWriteCommand`:
1. `Put` into `ParkSmartReservations` (`attribute_not_exists(bookingId)`).
2. `Update` `ParkSmartLocations` (`#status = :open AND occupiedSlots < totalSlots`).
3. `Update` `ParkSmartSlots` (`attribute_exists(slotId) AND #status = 'available'`).
4. `Put` into `ParkSmartActivity`.
On race conflict, DynamoDB throws `TransactionCanceledException` → HTTP `409 SLOT_ALREADY_RESERVED`.
