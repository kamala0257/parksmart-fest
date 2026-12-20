# ParkSmart Fest — AWS Setup Guide

> **Current State:** No AWS resources, IAM users, Cognito pools, APIs, or DynamoDB tables have been created or deployed yet. This guide is the complete step-by-step playbook for the next developer connecting AWS.

## 1. Prerequisites
- An AWS account with billing alerts configured (e.g., AWS Budgets threshold at \$5–\$10).
- AWS CLI v2 configured with deployment permissions (outside of application source files).
- Node.js 20+ installed locally.
- Public Vite domain URL from AWS Amplify Hosting (or your custom domain).

## 2. Services to Provision & Sequence

1. **Amazon DynamoDB (9 On-Demand Tables, `PAY_PER_REQUEST`)**
   Create the tables defined in [DATA_MODELS.md](./DATA_MODELS.md):
   - `ParkSmartUsers` (`PK: userId`) + GSI `EmailIndex`
   - `ParkSmartLocations` (`PK: locationId`) + GSI `StatusIndex`
   - `ParkSmartSlots` (`PK: locationId`, `SK: slotId`) + GSI `LocationStatusIndex`
   - `ParkSmartReservations` (`PK: bookingId`) + GSIs `LocationDateIndex`, `VehicleDateIndex`, `StatusExpiryIndex`
   - `ParkSmartWaitlist` (`PK: waitlistId`) + GSI `LocationCreatedIndex`
   - `ParkSmartNotifications` (`PK: recipientKey`, `SK: createdAtId`, enable TTL on `ttlEpoch`)
   - `ParkSmartSafetyReports` (`PK: reportId`) + GSI `StatusCreatedIndex`
   - `ParkSmartParkedVehicles` (`PK: parkedId`) + GSI `LocationStatusIndex`
   - `ParkSmartActivity` (`PK: pk`, `SK: timestampId`, enable TTL on `ttlEpoch`)

2. **Amazon Cognito User Pool (Auth & Admin RBAC)**
   - Create a User Pool + Public SPA App Client (**without** a client secret).
   - Create a User Pool Group named `Admins`.
   - Add authorized operations personnel to `Admins`.
   - Wire Cognito Hosted UI or `amazon-cognito-identity-js` into `setAuthTokenProvider(() => idToken)` in `src/services/apiClient.js`.

3. **IAM Execution Role for AWS Lambda**
   Create a least-privilege role scoped to the 9 DynamoDB tables, their GSIs, and CloudWatch Logs (`logs:CreateLogGroup`, `logs:CreateLogStream`, `logs:PutLogEvents`). If SNS announcements are enabled, add `sns:Publish` restricted to the single `ParkSmartNotifications` topic ARN.

4. **AWS Lambda Functions (`backend/src/handlers/*`)**
   ```powershell
   cd backend
   npm install
   ```
   Package and deploy ESM handlers using Node.js 20+ runtime (`parking.js`, `reservations.js`, `intelligence.js`, `admin.js`, `enhancements.js`). Configure environment variables:
   - `USERS_TABLE`, `LOCATIONS_TABLE`, `SLOTS_TABLE`, `RESERVATIONS_TABLE`, `WAITLIST_TABLE`, `NOTIFICATIONS_TABLE`, `SAFETY_REPORTS_TABLE`, `PARKED_VEHICLES_TABLE`, `ACTIVITY_TABLE`
   - `ALLOWED_ORIGINS` (exact Amplify Hosting origin)
   - `ARRIVAL_WINDOW_MINUTES=30`
   - `COGNITO_ADMIN_GROUP=Admins`
   - Optional: `SNS_NOTIFICATIONS_TOPIC_ARN`, `KVS_STREAM_ARN_PREFIX`, `IOT_TOPIC_PREFIX`, `CV_INFERENCE_ENDPOINT`, `TRAFFIC_PROVIDER_SECRET_ARN` (never expose external traffic/maps API keys in frontend variables).

5. **Amazon API Gateway (HTTP API v2)**
   - Map routes per [API_CONTRACTS.md](./API_CONTRACTS.md).
   - Attach a **Cognito JWT Authorizer** to `/admin/*` and `PATCH /locations/{locationId}/slots/{slotId}` routes.
   - Restrict CORS `AllowOrigins` to your Amplify domain.

6. **Amazon S3 (Optional Static & Export Bucket)**
   - Block all public access by default; use presigned URLs only for authorized facility maps/exports.

7. **Amazon SNS & EventBridge (Optional Automation)**
   - SNS Topic for `ADMIN_ANNOUNCEMENT` fan-out.
   - EventBridge rule (every 5–10 min) calling overdue reservation cleanup via `StatusExpiryIndex`.

8. **AWS IoT Core / Kinesis Video Streams (Optional Future Hardware)**
   - Attach ultrasonic bay sensors / gate counters to IoT Core rules updating `ParkSmartSlots` (`UNKNOWN` when sensor heartbeat stalls).
   - Route authorized CCTV via Kinesis Video Streams -> SageMaker CV Lambda calling `ingestVisionFrameHandler` (`POST /vision/frames`).

9. **AWS Amplify Hosting (Frontend)**
   - Connect repo using [amplify.yml](./amplify.yml) (`npm run build`, output directory `dist`).
   - Add SPA fallback rewrite rule: `</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|woff2|ttf|map|json)$)([^.]+$)/>` → `/index.html` (`200`).
   - Configure public `VITE_*` env vars from [.env.example](./.env.example).

## 3. Security Checklist
- Never commit `.env.local` or AWS keys (`AKIA...`).
- Enforce Cognito `Admins` group inside Lambda (`backend/src/middleware/auth.js`) AND API Gateway JWT Authorizer — never rely on the React admin gate alone.
- Keep third-party routing/traffic/maps keys strictly inside Lambda env/Secrets Manager and proxy via `/traffic` or `VITE_TRAFFIC_API_URL`.
- Never process face/person recognition in CV handlers (`visionService.js` enforces `PRIVACY_POLICY_VIOLATION`).

## 4. Cost Considerations
- Choose **DynamoDB On-Demand (`PAY_PER_REQUEST`)** and HTTP API v2 to keep idle development cost near \$0 within AWS Free Tier limits.
- **Avoid** provisioning continuously running Kinesis Video Streams or dedicated SageMaker endpoints until physical cameras are ready, as both bill per hour while active.
