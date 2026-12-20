# ParkSmart Fest — DynamoDB Data Models

Source of truth: [backend/src/models/dynamoSchemas.js](../backend/src/models/dynamoSchemas.js).

## Tables

### 1. `ParkSmartUsers`
- **PK:** `userId` (S) — Cognito `sub`
- **GSI:** `EmailIndex` (`email` S)
- **Attributes:** `email`, `fullName`, `phone`, `role`, `preferredLanguage` (`en-IN` | `te-IN`), `createdAt`, `updatedAt`.

### 2. `ParkSmartLocations`
- **PK:** `locationId` (S)
- **GSI:** `StatusIndex` (`status` S, `distanceKm` N)
- **Attributes:** `name`, `address`, `totalSlots`, `occupiedSlots`, `reservedSlots`, `distance`, `distanceKm`, `lat`, `lng`, `isDemoLocation`, `coordinateNote`, `status` (`open` | `blocked` | `maintenance`), `blockedReason`, `congestionLevel` (`Low` | `Moderate` | `Heavy`), `nearestEntrance`, `vehicleTypes`, `accessible`, `accessibleSlots`, `familyDropOff`, `familyDropOffSlots`, `specialVehicles`, `exits`, `updatedAt`.

### 3. `ParkSmartSlots`
- **PK:** `locationId` (S), **SK:** `slotId` (S)
- **GSI:** `LocationStatusIndex` (`locationId` S, `status` S)
- **Attributes:** `slotCategory`, `compatibleVehicles`, `isAccessible`, `isFamilyDropOff`, `status` (`available` | `occupied` | `reserved` | `blocked` | `unknown` | `out_of_service`), `activeBookingId`, `dataSource`, `confidence`, `updatedAt`.

### 4. `ParkSmartReservations`
- **PK:** `bookingId` (S) — format `PSF-YYYYMMDD-XXXXXX`
- **GSIs:**
  - `LocationDateIndex` (`locationId` S, `arrivalDate` S)
  - `VehicleDateIndex` (`vehicleNumber` S, `arrivalDate` S)
  - `StatusExpiryIndex` (`status` S, `expiresAtEpoch` N) — supports future EventBridge no-show release job
- **Attributes:** `userId`, `visitorName`, `visitorPhone`, `vehicleNumber`, `vehicleType`, `locationId`, `locationName`, `locationAddress`, `slotId`, `arrivalDate`, `arrivalTime`, `arrivalWindowMinutes`, `expiresAtEpoch`, `accessibilityRequested`, `status` (`Confirmed` | `Cancelled`), `cancelledBy`, `cancellationReason`, `createdAt`, `updatedAt`.

### 5. `ParkSmartActivity`
- **PK:** `pk` (S, constant `'ACTIVITY'`), **SK:** `timestampId` (S, `<ISO>#<eventId>`)
- **TTL attribute:** `ttlEpoch` (30-day automatic expiry)
- **Attributes:** `eventId`, `type`, `message`, `actorId`, `details`, `timestamp`.

### 6. `ParkSmartWaitlist`
- **PK:** `waitlistId` (S)
- **GSI:** `LocationCreatedIndex` (`locationId` S, `createdAt` S)
- **Attributes:** `locationId`, `locationName`, `visitorName`, `visitorPhone`, `vehicleNumber`, `vehicleType`, `status` (`Waiting` | `Slot Available` | `Fulfilled` | `Cancelled`), `bookingId`, `notifiedAt`, `createdAt`, `updatedAt`.

### 7. `ParkSmartNotifications`
- **PK:** `recipientKey` (S, e.g., `'GLOBAL'` or `userId`), **SK:** `createdAtId` (S, `<ISO>#<id>`)
- **TTL attribute:** `ttlEpoch` (30-day expiry)
- **Attributes:** `id`, `type`, `title`, `message`, `locationId`, `bookingId`, `read`, `snsMessageId`, `createdAt`.

### 8. `ParkSmartSafetyReports`
- **PK:** `reportId` (S)
- **GSI:** `StatusCreatedIndex` (`status` S, `createdAt` S)
- **Attributes:** `category`, `locationId`, `locationName`, `exitId`, `reporterName`, `contactInfo`, `description`, `status` (`Open` | `In Progress` | `Resolved`), `resolutionNote`, `createdAt`, `updatedAt`.

### 9. `ParkSmartParkedVehicles` (ParkBack)
- **PK:** `parkedId` (S)
- **GSI:** `LocationStatusIndex` (`locationId` S, `status` S)
- **Attributes:** `locationId`, `locationName`, `locationAddress`, `slotId`, `vehicleNumber`, `vehicleType`, `bookingId`, `note`, `status` (`Parked` | `Retrieved`), `parkedAt`, `retrievedAt`, `gpsReference`, `updatedAt`.

## Preventing Double Booking (Conditional Transactions)

`backend/src/repositories/dynamoRepository.js` uses **`TransactWriteCommand`** so all conditions succeed or roll back atomically:

1. `Put` into `ParkSmartReservations` with `ConditionExpression: attribute_not_exists(bookingId)`.
2. `Update` `ParkSmartLocations` incrementing `occupiedSlots` & `reservedSlots` with `ConditionExpression: #status = :open AND occupiedSlots < totalSlots`.
3. *(When `slotId` chosen)* `Update` `ParkSmartSlots` setting `#status = 'reserved'` with `ConditionExpression: attribute_exists(slotId) AND #status = 'available'`.
4. `Put` audit event into `ParkSmartActivity`.

If any condition fails under concurrent traffic, DynamoDB throws `TransactionCanceledException` and the handler returns HTTP `409 SLOT_ALREADY_RESERVED`.
