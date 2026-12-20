# ParkSmart Fest — Smart Parking Management System

An upgraded React + Vite smart parking management system built for **Amazon Winter Hacks**, prepared for future **AWS serverless integration** (API Gateway, Lambda, DynamoDB, Cognito, S3, CloudWatch, Amplify Hosting).

> **Important Transparency Notice:** Out of the box, the application runs in explicit **Demo Mode** (`VITE_DATA_MODE=demo`) using `localStorage` simulated data. No AWS resources have been created, nothing is deployed, and all simulated features (availability, congestion, demand heuristics, map coordinates, vehicle animation, camera feed) are clearly labeled inside the UI.

## Problem Statement

During large festivals and public events, visitors waste time circling congested zones, struggle to identify accessible or vehicle-compatible parking bays, face double-booking risks without atomic reservations, and experience exit bottlenecks. Operators lack a unified dashboard to track capacity, block unsafe zones/exits, and manage reservations cleanly.

## Key Features

1. **Smart Parking Dashboard (`/`)** — Welcome & quick reservation card, real-time-ready KPIs (Total Zones, Total Slots, Available, Occupied, Reserved, Occupancy %), Top Recommended & Nearby highlights, searchable/filterable zones, and interactive overview map inside a sticky single-line `AppShell` with mobile drawer navigation.
2. **Explore Parking (`/explore` & `/find`)** — Interactive OpenStreetMap + Leaflet visual facility explorer displaying lot boundaries, entrance/exit markers, nearby landmarks, surrounding roads, route-to-entrance (OSRM API when `VITE_ROUTING_API_URL` is configured, or illustrative straight-line fallback), CrowdFlow rankings with explanations, and AccessPark filters.
3. **Smart Navigation & Live Camera (`/smart-parking/:locationId`)** — Realistic dark-asphalt bird's-eye `ParkingLotCanvas` with Green/Red/Blue/Yellow/Grey bay indicators, EV (`⚡`) & AccessPark badges, surrounding road boundaries, camera location pins, lane-by-lane animated vehicle navigation HUD, outdoor-only browser GPS distance-to-gate, **ParkBack** spot saving, **SlotGuard** unauthorized-occupation/blocked-lane reporting, and `ParkingCameraSection` with Computer Vision pipeline contract (`visionPipeline.js`).
4. **ParkBack (`/parkback`) & Smart Reservations (`/reserve/:locationId` & `/reservations`)** — Live zone & slot selector, Two-Wheeler / Four-Wheeler / EV / Special filters, scannable pure-JS SVG **QR Check-In Pass**, **Smart Parking Waitlist** with live queue position, and **ParkBack** saved bay viewer with walk-back schematic & vehicle retrieval tracking.
5. **CrowdFlow + EV Finder + AccessPark (`/find`)** — Explainable rule-based recommendations ranked by open capacity, dynamic simulated congestion, walking distance, entrance proximity, vehicle compatibility, EV charging bays, accessible bays, family drop-off, and special vehicle bays.
6. **FestCast (`/festcast`), QueueSense (`/queuesense`) & SafeWalk / SafeExit (`/safe-exit`)** — Baseline demand estimation heuristic (explicitly NOT trained AI/ML), entrance queue & estimated wait monitor with alternative entrance recommendations, separated **SafeWalk** pedestrian path to the venue, exit congestion/blocked-exit reporting, and configurable emergency desk contacts (`/emergency`).
8. **Smart Notification Center (`/notifications`)** — Read/unread in-app notifications for reservation confirmations, cancellations, waitlist openings, arrival reminders, zone status changes, safety updates, and admin announcements (prepared for future **AWS SNS** integration).
9. **VoicePark (floating widget)** — Bilingual **English (`en-IN`) & Telugu (`te-IN`)** assistant using browser `SpeechRecognition` / `speechSynthesis` with graceful quick-command chips and text input fallback for unsupported browsers.
10. **Admin Dashboard (`/admin`)** — Cognito-ready Sign-In screen (local demo session explicitly marked insecure for production), 9 tabs: Zones & Congestion, **Gate & QR Check-In** (booking verification, duplicate/expired/cancelled block, walk-in entry, currently parked check-out, overdue release), **Festival Parking Analytics** (strictly from actual stored records), Individual Slots, Reservations, **Waitlist**, **Safety & Announcements**, Add/Edit Zone, and Activity Log.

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
│   ├── data/parkingData.js
│   ├── utils/
│   │   ├── analytics.js
│   │   ├── parkingMetrics.js
│   │   └── qrCode.js
│   ├── services/
│   │   ├── apiClient.js
│   │   ├── demoProvider.js
│   │   ├── parkingApi.js
│   │   ├── storageService.js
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

## AWS Integration & Deployment

See the prepared documentation (no AWS resources were created):
- [docs/AWS_ARCHITECTURE.md](docs/AWS_ARCHITECTURE.md)
- [docs/API_CONTRACT.md](docs/API_CONTRACT.md)
- [docs/DYNAMODB_MODELS.md](docs/DYNAMODB_MODELS.md)
- [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md)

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
