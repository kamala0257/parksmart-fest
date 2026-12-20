# ParkSmart Fest — Smart Parking Management System

An upgraded React + Vite smart parking management system built for **Amazon Winter Hacks**, prepared for future **AWS serverless integration** (API Gateway, Lambda, DynamoDB, Cognito, S3, CloudWatch, Amplify Hosting).

> **Important Transparency Notice:** Out of the box, the application runs in explicit **Demo Mode** (`VITE_DATA_MODE=demo`) using `localStorage` simulated data. No AWS resources have been created, nothing is deployed, and all simulated features (availability, congestion, demand heuristics, map coordinates, vehicle animation, camera feed) are clearly labeled inside the UI.

## Problem Statement

During large festivals and public events, visitors waste time circling congested zones, struggle to identify accessible or vehicle-compatible parking bays, face double-booking risks without atomic reservations, and experience exit bottlenecks. Operators lack a unified dashboard to track capacity, block unsafe zones/exits, and manage reservations cleanly.

## Key Features

1. **Smart Parking Dashboard (`/`)** — Welcome & quick reservation card, real-time-ready KPIs (Total Zones, Total Slots, Available, Occupied, Reserved, Occupancy %), Top Recommended & Nearby highlights, searchable/filterable zones, and interactive overview map inside a sticky single-line `AppShell` with mobile drawer navigation.
2. **Universal Destination Parking Discovery & Live GPS (`/explore` & `/find`)** — Works for **any city or destination worldwide** with two independent location inputs: **Current / Starting Location** (live browser `watchPosition` GPS with pulsing directional marker, accuracy circle, & trail — or editable manual place/coordinate entry) and **Destination Search** (airports, malls, hospitals, railway stations, or custom addresses via Nominatim/Overpass or configurable AWS API proxies). Displays Distance to Destination, Driving Distance, Two-Leg Journey routes (**Drive to Facility** + **Walk to Destination**), 4-way Recommendations (**Best Overall**, **Closest**, **Cheapest Known Price**, **Most Verified Availability**), and explicitly labels unverified slot data as `"Availability unknown"`, keeping Anakapalle zones cleanly separated in a dedicated Demo tab.
3. **Corridor Traffic & Smart Congestion Reduction (`/traffic`)** — Color-coded corridor congestion map (Green flowing, Orange moderate, Red heavy, Dark red severe), configurable demo scenarios (no random fake traffic), verified-only road incident display, Fastest vs Least-Congested approach selector, and overflow distribution recommendations (`trafficService.js` + `routingService.js`).
4. **Smart Navigation & Canonical Occupancy (`/smart-parking/:locationId`)** — Realistic dark-asphalt bird's-eye `ParkingLotCanvas` rendering numbered bays (`AVAILABLE`, `OCCUPIED`, `RESERVED`, `UNKNOWN`, `OUT_OF_SERVICE`), EV (`⚡`) & AccessPark badges, surrounding road boundaries, camera location pins, lane-by-lane animated vehicle navigation HUD, canonical occupancy metadata (`occupancyService.js`, never treating `UNKNOWN` as `AVAILABLE`), ParkBack spot saving, SlotGuard reporting, and `ParkingCameraSection` with CV inference polling (`visionPipeline.js`).
5. **ParkBack (`/parkback`), QueueSense (`/queuesense`) & Smart Reservations (`/reserve/:locationId` & `/reservations`)** — Saved bay locator with optional outdoor GPS reference & walk-back schematic, entrance queue wait-time sorting & filtering, unique `PSF-YYYYMMDD-XXXXXX` booking IDs, SVG **QR Check-In Pass**, and FIFO **Waitlist** queue.
6. **FestCast (`/festcast`), SafeWalk / SafeExit + Assembly Points (`/safe-exit`) & Emergency (`/emergency`)** — Explainable baseline demand heuristic (explicitly NOT trained AI/ML), separated SafeWalk pedestrian path + Emergency Assembly Points on SVG schematic, blocked-exit reporting, and configurable emergency contacts.
7. **Smart Notification Center (`/notifications`) & VoicePark** — Category filters (`Traffic & Queue`, `Parking & Slots`, `Reservations`, `GPS & System`), priority (`HIGH`/`MEDIUM`/`LOW`), explicit provenance badges (`Simulated` / `Provider-reported` / `Backend-reported`), dismiss & clear all, optional browser notification permission, AWS SNS adapter prep, and bilingual English/Telugu **VoicePark** assistant.
8. **Admin Dashboard (`/admin`)** — Cognito-ready Sign-In screen, fleet KPIs including **Unknown Bays**, Visual Slots controls (`available`, `occupied`, `reserved`, `blocked`, `unknown`), Gate & QR check-in/out + overdue reservation release, QueueSense adjustments, Cameras & CV configuration, real stored-data analytics, congestion overview, recent alerts, and activity log.

## Architecture

- **Frontend:** React `19.3`, Vite `8.4`, React Router `7.18`, Leaflet / React-Leaflet, custom CSS with green/mint design tokens.
- **Data & API Abstraction:**
  - `src/config/appConfig.js` — reads public `VITE_*` variables only.
  - `src/services/apiClient.js` — centralized REST client with timeout, bounded GET retries, and Cognito JWT hook.
  - `src/services/demoProvider.js` — `localStorage`-backed implementation of all 10+ backend contracts.
  - `src/services/parkingApi.js` — explicit switch between `demo` and `api` mode (never falls back silently).
- **AWS-Ready Backend (`backend/`):** Modular ES module handlers, business services, validation, CloudWatch structured logger, Cognito JWT claims guard, and DynamoDB `TransactWriteCommand` repository preventing double booking.

## Project Structure

```text
parksmart-fest/
├── amplify.yml
├── .env.example
├── index.html
├── src/
│   ├── App.jsx / App.css / index.css / main.jsx
│   ├── config/appConfig.js
│   ├── data/
│   │   ├── demoTrafficData.js
│   │   └── parkingData.js
│   ├── utils/
│   │   ├── analytics.js
│   │   ├── parkingMetrics.js
│   │   └── qrCode.js
│   ├── services/
│   │   ├── apiClient.js
│   │   ├── demoProvider.js
│   │   ├── locationService.js
│   │   ├── notificationService.js
│   │   ├── occupancyService.js
│   │   ├── parkingApi.js
│   │   ├── routingService.js
│   │   ├── storageService.js
│   │   ├── trafficService.js
│   │   └── visionPipeline.js
│   ├── components/
│   │   ├── common/ (DataModeBadge, StatusBanner, ConfirmDialog, QrCodeCard)
│   │   ├── layout/ (AppShell.jsx, AppShell.css)
│   │   └── map/ParkingMap.jsx
│   └── features/
│       ├── admin/AdminPanel.jsx
│       ├── emergency/EmergencyPanel.jsx
│       ├── festcast/ (festcastEngine.js, FestCastPanel.jsx)
│       ├── notifications/NotificationCenter.jsx
│       ├── parkback/ (ParkBackPanel.jsx, ParkBackPanel.css)
│       ├── parking/ (SmartParkingView.jsx, ParkingLotCanvas.jsx, ParkingCameraSection.jsx)
│       ├── queuesense/ (QueueSensePanel.jsx, QueueSensePanel.css)
│       ├── recommendations/FindParking.jsx
│       ├── reservations/ (ReservationPanel.jsx, ReservationHistory.jsx)
│       ├── safeexit/ (SafeExitPanel.jsx, SafeExitPanel.css)
│       ├── traffic/ (TrafficPanel.jsx, TrafficPanel.css)
│       └── voicepark/ (voiceCommands.js, VoiceParkWidget.jsx)
├── backend/
│   ├── package.json / README.md
│   └── src/ (config, models, middleware, repositories, services, handlers)
├── docs/
│   ├── AWS_ARCHITECTURE.md
│   ├── API_CONTRACT.md
│   ├── DYNAMODB_MODELS.md
│   └── DEPLOYMENT_GUIDE.md
└── tests/
    └── runUnitTests.mjs
```

## Local Installation & Running

```powershell
cd C:\Users\kamal\OneDrive\Desktop\AWS-Winter-Hacks\parksmart-fest
npm install
npm run dev
```

Build for production:
```powershell
npm run lint
npm run build
npm run preview
```

## Running Tests

```powershell
node tests/runUnitTests.mjs
```

Covers domain metrics, booking validation, slot layout, double-booking conflict protection (simulated conditional DynamoDB transaction), cancellation, CrowdFlow ranking, FestCast baseline heuristic, SafeExit alternative routing, VoicePark English + Telugu intent parsing, and backend auth/validators.

## AWS Integration & Handover Documentation

See the prepared handover and architecture documents (no AWS resources were created):
- [HANDOVER_TO_AWS_DEVELOPER.md](HANDOVER_TO_AWS_DEVELOPER.md)
- [AWS_SETUP_GUIDE.md](AWS_SETUP_GUIDE.md)
- [API_CONTRACTS.md](API_CONTRACTS.md)
- [DATA_MODELS.md](DATA_MODELS.md)
- [docs/AWS_ARCHITECTURE.md](docs/AWS_ARCHITECTURE.md)
- [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md)

## Screenshots

Run `npm run dev` locally to capture live browser screenshots of Dashboard (`/`), Near-Me GPS Explorer (`/explore`), Corridor Traffic & Route Advisor (`/traffic`), Smart Navigation & Bird's-Eye Bays (`/smart-parking/1`), ParkBack (`/parkback`), SafeWalk & SafeExit (`/safe-exit`), and Admin Operations (`/admin`).

## Known Limitations & Simulated Functionality

- **Parking availability & congestion:** Simulated in `localStorage` until connected to API Gateway + DynamoDB + IoT/operator feeds.
- **Map coordinates:** Anakapalle coordinates are labeled as **simulated demo locations** (not verified physical parking lots).
- **Smart Parking bay movement:** Animated in-browser simulation; device GPS is shown separately as an outdoor reference only and is not mapped to indoor bays.
- **FestCast predictions:** Baseline mathematical heuristic (no historical dataset or trained AI/SageMaker model).
- **CCTV & Computer Vision monitoring:** Honest unavailable placeholder until real camera URLs (`VITE_CAMERA_STREAMS_JSON`) and `VITE_CV_API_URL` (e.g. Kinesis Video Streams + SageMaker CV) are connected; no fake vehicle detections or person-identity tracking.
- **QueueSense waiting times:** Simulated queue lengths and wait-time estimates unless updated manually by admins or connected to real entrance sensors.
- **Admin login:** Local demo session only (explicitly insecure). Production deployment must enable AWS Cognito JWT authorization on API Gateway.
- **Notifications & Emergency contacts:** In-app notifications run locally (no external AWS SNS SMS/push/email connected yet); emergency contacts are configurable placeholders (`VITE_EMERGENCY_*`), not verified official dispatch numbers.
- **AccessPark labels:** Illustrative demo metadata; not a legal accessibility compliance certification.
- **No-show auto-release:** Arrival window metadata is recorded, but automatic release requires an AWS EventBridge + Lambda schedule.
