# ParkSmart Fest — AWS Deployment & Local Testing Guide

> Follow these steps manually in your own AWS account when ready. Keep billing alerts enabled before creating resources.

## 1. Local Testing (No AWS Required)

```powershell
cd C:\Users\kamal\OneDrive\Desktop\AWS-Winter-Hacks\parksmart-fest
npm install
npm run lint
npm run build
node tests/runUnitTests.mjs
npm run dev
```

By default, `.env.local` is absent and `VITE_DATA_MODE` defaults to `demo` (localStorage simulated data).

## 2. Create DynamoDB Tables
Create on-demand (`PAY_PER_REQUEST`) tables matching [DYNAMODB_MODELS.md](./DYNAMODB_MODELS.md):
- `ParkSmartUsers`
- `ParkSmartLocations`
- `ParkSmartSlots`
- `ParkSmartReservations`
- `ParkSmartWaitlist`
- `ParkSmartNotifications` (enable TTL on `ttlEpoch`)
- `ParkSmartSafetyReports`
- `ParkSmartParkedVehicles`
- `ParkSmartActivity` (enable TTL on `ttlEpoch`)

Seed `ParkSmartLocations` and `ParkSmartSlots` using your verified venue coordinates.

## 3. Create Cognito User Pool (Admin Auth)
1. Create a User Pool and App Client (public SPA client, no client secret).
2. Create group `Admins`.
3. Add your administrator account to `Admins`.
4. Record `region`, `UserPoolId`, and `AppClientId` (public values only).

## 4. Package & Deploy Lambda Functions
1. Inside `backend/`, run `npm install` to install `@aws-sdk/client-dynamodb` and `@aws-sdk/lib-dynamodb`.
2. Deploy handlers from `backend/src/handlers/` with Node.js 20+ runtime and an IAM Execution Role using the least-privilege policy in [AWS_ARCHITECTURE.md](./AWS_ARCHITECTURE.md).
3. Configure Lambda environment variables:
   - `USERS_TABLE`, `LOCATIONS_TABLE`, `SLOTS_TABLE`, `RESERVATIONS_TABLE`, `WAITLIST_TABLE`, `NOTIFICATIONS_TABLE`, `SAFETY_REPORTS_TABLE`, `PARKED_VEHICLES_TABLE`, `ACTIVITY_TABLE`
   - `ALLOWED_ORIGINS` (your Amplify domain)
   - `ARRIVAL_WINDOW_MINUTES` (e.g., `30`)
   - `COGNITO_ADMIN_GROUP` (`Admins`)
   - Optional: `SNS_NOTIFICATIONS_TOPIC_ARN`, `KVS_STREAM_ARN_PREFIX`, `IOT_TOPIC_PREFIX`

## 5. Configure API Gateway (HTTP API v2)
1. Map routes listed in [API_CONTRACT.md](./API_CONTRACT.md).
2. Attach a **JWT Authorizer** pointing to your Cognito User Pool issuer URL and App Client ID on all `/admin/*` and `PATCH /locations/{locationId}/slots/{slotId}` routes.
3. Configure CORS for your Amplify domain.
4. Copy the invoke URL (e.g., `https://xxxx.execute-api.ap-south-1.amazonaws.com`).

## 6. Deploy Frontend to AWS Amplify Hosting
1. Connect your GitHub repository to AWS Amplify Hosting.
2. Amplify automatically reads [amplify.yml](../amplify.yml) (`npm run build`, output directory `dist`).
3. Add SPA rewrite rule in Amplify Console → Hosting → Rewrites and redirects so React Router routes (`/find`, `/reservations`, `/festcast`, `/safe-exit`, `/admin`) resolve to `/index.html` with status `200`.
4. Configure public Amplify environment variables (from `.env.example`):
   - `VITE_DATA_MODE=api`
   - `VITE_API_BASE_URL=<API Gateway invoke URL>`
   - `VITE_COGNITO_REGION`, `VITE_COGNITO_USER_POOL_ID`, `VITE_COGNITO_CLIENT_ID`
5. Wire your Cognito Hosted UI / SDK sign-in to call `setAuthTokenProvider(() => idToken)` in `src/services/apiClient.js`.

## 7. CloudWatch & Optional No-Show Release
- Monitor Lambda errors, throttles, and structured JSON logs in **CloudWatch Logs**.
- Optionally configure an **EventBridge Schedule** (every 5–10 minutes) invoking a cleanup Lambda that queries `ParkSmartReservations` (`StatusExpiryIndex`) where `status = 'Confirmed'` and `expiresAtEpoch < now`, calling `cancelReservationTransaction` with actor `'no-show-scheduler'`.
