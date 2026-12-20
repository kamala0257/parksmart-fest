# ParkSmart Fest — AWS SAM Deployment Guide (Core API)

> **Status:** `template.yaml` is prepared for the **14 implemented core Lambda handlers** and API Gateway HTTP API v2. **Nothing has been deployed yet.** Unwired enhancement skeletons (`backend/src/handlers/enhancements.js`) and future proxy Lambdas are intentionally excluded.

## 1. Prerequisites

1. **Existing DynamoDB Tables in `ap-south-1`** (already created):
   - `ParkSmartLocations` (`PK: locationId (S)`) + GSI `StatusIndex`
   - `ParkSmartSlots` (`PK: locationId (S)`, `SK: slotId (S)`) + GSI `LocationStatusIndex`
   - `ParkSmartReservations` (`PK: bookingId (S)`) + GSIs `LocationDateIndex`, `VehicleDateIndex`, `StatusExpiryIndex`
   - `ParkSmartActivity` (`PK: pk (S)`, `SK: timestampId (S)`) + TTL on `ttlEpoch`
2. **Amazon Cognito User Pool (MUST be created before deploying):**
   - Create a User Pool in `ap-south-1`.
   - Add a **public SPA App Client** (**without** a client secret).
   - Create a User Pool Group named **`Admins`** and add your admin user(s).
   - Record `CognitoUserPoolId` (e.g., `ap-south-1_XXXXXXXXX`) and `CognitoAppClientId`.
3. **Local CLI Tools:**
   - AWS CLI v2 (`aws --version`) configured with `aws configure` (region `ap-south-1`).
   - AWS SAM CLI (`sam --version`).
4. **Backend Dependencies Installed:**
   - `backend/node_modules` already exists (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`, `@aws-sdk/client-sns`). If pulling onto a clean machine, run `npm install` inside `backend/`.

## 2. Validate & Build Locally (No AWS Charges)

Run from the project root (`parksmart-fest/`):

```powershell
sam validate --lint
sam build
```

> With `Runtime: nodejs22.x`, `CodeUri: backend/`, and `"type": "module"` in `backend/package.json`, SAM packages the ESM source and `backend/node_modules/` directly without needing a bundler.

## 3. Deploy to AWS Mumbai (`ap-south-1`)

### First-Time Guided Deploy (Interactive)
```powershell
sam deploy --guided --region ap-south-1
```

### Non-Interactive Deploy (Replace Placeholders)
```powershell
sam deploy `
  --stack-name parksmart-fest-core `
  --region ap-south-1 `
  --capabilities CAPABILITY_IAM `
  --resolve-s3 `
  --no-confirm-changeset `
  --parameter-overrides `
    LocationsTableName=ParkSmartLocations `
    SlotsTableName=ParkSmartSlots `
    ReservationsTableName=ParkSmartReservations `
    ActivityTableName=ParkSmartActivity `
    CognitoUserPoolId=ap-south-1_REPLACE_ME `
    CognitoAppClientId=REPLACE_WITH_SPA_CLIENT_ID `
    CognitoAdminGroup=Admins `
    ArrivalWindowMinutes=30 `
    LocalDevOrigin=http://localhost:5173 `
    LocalPreviewOrigin=http://localhost:4173 `
    AmplifyOrigin=https://main.REPLACE_WITH_AMPLIFY_APP_ID.amplifyapp.com
```

> **Amplify Origin Placeholder:** Replace `AmplifyOrigin` with your exact AWS Amplify Hosting domain (no trailing slash, no wildcard `*`) and re-run `sam deploy` once Amplify Hosting is created.

## 4. Required Environment Variables

### Automatically Configured on Every Core Lambda by `template.yaml`
| Variable | Source | Purpose |
| --- | --- | --- |
| `AWS_REGION` | Built-in Lambda runtime *(do NOT declare in template)* | DynamoDB client region (`ap-south-1`) |
| `LOCATIONS_TABLE` | `LocationsTableName` parameter | `ParkSmartLocations` |
| `SLOTS_TABLE` | `SlotsTableName` parameter | `ParkSmartSlots` |
| `RESERVATIONS_TABLE` | `ReservationsTableName` parameter | `ParkSmartReservations` |
| `ACTIVITY_TABLE` | `ActivityTableName` parameter | `ParkSmartActivity` |
| `ALLOWED_ORIGINS` | Comma-joined `LocalDevOrigin,LocalPreviewOrigin,AmplifyOrigin` | Strict Lambda CORS allowlist (no wildcard) |
| `COGNITO_ADMIN_GROUP` | `CognitoAdminGroup` parameter | Required group claim for admin endpoints (`Admins`) |
| `ARRIVAL_WINDOW_MINUTES` | `ArrivalWindowMinutes` parameter | Reservation arrival window (`30`) |

### Frontend `.env.local` / Amplify Hosting Environment Variables
| Variable | Value |
| --- | --- |
| `VITE_DATA_MODE` | `api` *(keep `demo` for offline demo mode)* |
| `VITE_API_BASE_URL` | `ApiBaseUrl` stack output (no trailing slash) |
| `VITE_COGNITO_REGION` | `ap-south-1` |
| `VITE_COGNITO_USER_POOL_ID` | Same as `CognitoUserPoolId` |
| `VITE_COGNITO_CLIENT_ID` | Same as `CognitoAppClientId` |

## 5. Route Authorization Summary

All reservation and administrative endpoints are strictly protected by `CognitoJwtAuthorizer` **and** Lambda-level JWT/group checks:
- `POST /reservations`, `GET /reservations`, and `POST /reservations/{bookingId}/cancel` require a valid Cognito JWT ID token. New bookings are bound to the verified Cognito `sub`, and non-admin callers can only view or cancel their own reservations.
- `PATCH /locations/{locationId}/exits/{exitId}`, `PATCH /locations/{locationId}/slots/{slotId}`, and all `/admin/*` routes additionally require membership in the Cognito `Admins` group.
- Read-only discovery/intelligence routes (`GET /locations`, `GET /locations/{locationId}`, `GET /locations/{locationId}/slots`, `POST /recommendations`, `GET /predictions/demand`) remain public.

## 6. Post-Deploy Smoke Checks

```powershell
# Public route check (expects JSON envelope { ok: true, data: [...] })
Invoke-RestMethod -Uri "<ApiBaseUrl>/locations"

# Protected route check (MUST return 401 Unauthorized without Bearer token)
Invoke-WebRequest -Uri "<ApiBaseUrl>/reservations" -SkipHttpErrorCheck | Select-Object StatusCode
Invoke-WebRequest -Uri "<ApiBaseUrl>/admin/activity" -SkipHttpErrorCheck | Select-Object StatusCode
```

## 7. Remaining Work Before Full Production API Mode

- Wire Amazon Cognito Hosted UI or `amazon-cognito-identity-js` into `setAuthTokenProvider(() => idToken)` in `src/services/apiClient.js` and replace the static API-mode message in `src/features/admin/AdminPanel.jsx`.
- Seed `ParkSmartLocations` and `ParkSmartSlots` in DynamoDB with valid initial items (`reservedSlots: 0`, lowercase slot `status`).
- Deploy frontend to AWS Amplify Hosting with the SPA `/index.html` `200` rewrite rule and update `AmplifyOrigin` in the SAM stack.
- Wire enhancement services (`enhancements.js`) and the remaining 5 DynamoDB tables if moving Waitlist, Gate QR, Notifications, Safety Reports, ParkBack, QueueSense, SlotGuard, or Cameras to AWS.
