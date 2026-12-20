# Handover Guide for AWS Integration Developer

This document gives the next developer an exact, honest breakdown of the ParkSmart Fest codebase so AWS services can be wired cleanly **without rewriting the React UI**.

---

## 1. What Works Locally Right Now (`VITE_DATA_MODE=demo`)
- Complete React 19 + Vite SPA with sticky single-line header navigation (`HOME`, `EXPLORE`, `LIVE BAY VIEW`, `MY PARKING`, `INTELLIGENCE`, `ALERTS`, `EMERGENCY`, `ADMIN PANEL`).
- **Live Browser GPS (`src/hooks/useLiveGps.js`, `src/services/locationService.js`):** `navigator.geolocation.watchPosition()` with `maximumAge: 0`, `enableHighAccuracy: true`, insecure-origin warning, breadcrumb trail, directional heading pin, start/stop/recenter controls.
- **Universal Location-Based Discovery (`FindParking.jsx`, `geocodingService.js`, `parkingProviderService.js`, `parkingSearchService.js`, `recommendationService.js`):** Location-independent destination search + independent starting location (GPS or manual address/coordinates), global parking facility discovery via OpenStreetMap Overpass (with honest `"Availability unknown"` when live sensors are absent), 4-card intelligent recommendations, and two-leg Drive + Walk route guidance (`planTwoLegJourney`).
- **Corridor Traffic & Route Advisor (`TrafficPanel.jsx`, `trafficService.js`, `routingService.js`):** Green/Orange/Red/Dark Red road overlays, configurable demo scenarios, Fastest vs Least-Congested route comparison, Smart Congestion Distribution overflow alerts.
- **Bird's-Eye Smart Parking View (`SmartParkingView.jsx`, `ParkingLotCanvas.jsx`):** 24 numbered bays (`AVAILABLE`, `OCCUPIED`, `RESERVED`, `UNKNOWN`, `OUT_OF_SERVICE`), lane routing, simulated vehicle movement, ParkBack spot saving, SlotGuard reporting.
- **Reservations, QR Passes & Waitlist:** Unique booking ID (`PSF-YYYYMMDD-XXXXXX`), SVG QR pass, check-in/out & duplicate booking guards in local storage, FIFO waitlist promotion.
- **ParkBack, QueueSense, FestCast, CrowdFlow, SafeWalk + SafeExit + Assembly Points, VoicePark (English + Telugu), Emergency Assistance, Notifications, & Admin Operations.**

## 2. What Uses Simulated Data vs Real Browser APIs
| Capability | Current Source | Production Replacement Needed |
| --- | --- | --- |
| Browser GPS Coordinates | Real `navigator.geolocation.watchPosition()` (phone-in-vehicle only) | Optional IoT Core / OBD telemetry (`registerVehicleTelemetryProvider`) |
| Parking Facilities, Slots & Queues | Simulated Anakapalle demo data in `localStorage` | API Gateway + Lambda + DynamoDB (`VITE_DATA_MODE=api`) |
| Multi-device Booking Sync | Single-browser `localStorage` only (explicitly noted) | DynamoDB `TransactWriteCommand` (`dynamoRepository.js`) |
| Road Traffic & Delays | Configurable static scenarios (`demoTrafficData.js`) | Backend Traffic Proxy Lambda (`VITE_TRAFFIC_API_URL`) |
| Outdoor Road Polyline Routing | Illustrative straight line (or optional public OSRM via `VITE_ROUTING_API_URL`) | Private backend routing proxy / OSRM instance |
| Demand Forecasting (`FestCast`) | Mathematical time-of-day baseline heuristic | Lambda / Amazon SageMaker endpoint |
| CCTV & CV Occupancy | Honest disconnected state until URL + `VITE_CV_API_URL` supplied | Kinesis Video Streams + CV Lambda (`visionService.js`) |
| Admin Authentication | Insecure local demo session toggle | Amazon Cognito User Pool (`Admins` group) + JWT Authorizer |

## 3. Exact Files to Modify During AWS Connection
1. **`.env.local` (create from `.env.example`, never commit):**
   - Set `VITE_DATA_MODE=api`, `VITE_API_BASE_URL=<API Gateway Invoke URL>`, `VITE_COGNITO_*`, and optional `VITE_TRAFFIC_API_URL`, `VITE_CV_API_URL`.
2. **`src/services/apiClient.js`:**
   - Call `setAuthTokenProvider(() => cognitoIdToken)` after wiring Amazon Cognito Hosted UI or `amazon-cognito-identity-js` sign-in.
3. **`src/features/admin/AdminPanel.jsx`:**
   - Replace demo session block (`isApiMode()` path around line 765) with Cognito sign-in button / redirect.
4. **`backend/src/handlers/*` & `backend/src/repositories/dynamoRepository.js`:**
   - Wire remaining enhancement handlers (`waitlistService`, `gateService`, `notificationService`, `safetyService`, `parkBackService`, `queueService`, `slotGuardService`, `cameraService`, `visionService`) to DynamoDB table operations and add a traffic proxy Lambda endpoint (`GET /traffic`) keeping third-party traffic keys inside AWS Secrets Manager / Lambda env.

## 4. Integration Sequence & Cost/Security Warnings
Follow [AWS_SETUP_GUIDE.md](./AWS_SETUP_GUIDE.md) step by step:
1. Create the 9 on-demand DynamoDB tables (`DATA_MODELS.md`).
2. Create Cognito User Pool + `Admins` group.
3. Deploy Lambda handlers + HTTP API Gateway v2 routes (`API_CONTRACTS.md`).
4. Deploy frontend via AWS Amplify Hosting with SPA `/index.html` rewrite rule.
5. **Test locally first:** run `npm run lint`, `node tests/runUnitTests.mjs`, and `npm run build` before and after connecting `.env.local` to API Gateway.
6. **Security:** Never place `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, Cognito secrets, or maps/traffic API keys in any `VITE_*` variable.
7. **Cost:** Stay on DynamoDB `PAY_PER_REQUEST`, keep AWS Budgets alerts active, and do NOT enable Kinesis Video Streams or SageMaker always-on endpoints until physical cameras are deployed.
