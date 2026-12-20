# ParkSmart Fest Backend (AWS Lambda-Ready)

This folder contains modular, zero-framework ES module code prepared for deployment to **AWS Lambda + Amazon API Gateway (HTTP API) + Amazon DynamoDB + Amazon Cognito + Amazon CloudWatch**.

> **Status:** No AWS resources have been created and nothing has been deployed yet. Install `backend/` dependencies only when packaging Lambda functions:
> ```powershell
> cd backend
> npm install
> ```

## Structure
- `src/config/awsConfig.js` — Environment-based table names, region, CORS origins, arrival window, optional SageMaker endpoint.
- `src/models/dynamoSchemas.js` — DynamoDB key/GSI definitions for Users, ParkingLocations, ParkingSlots, Reservations, ParkingActivity.
- `src/middleware/` — HTTP response helpers, structured CloudWatch logger (with key redaction), Cognito JWT claims helper, input validators.
- `src/repositories/dynamoRepository.js` — DynamoDB DocumentClient repository with atomic `TransactWriteCommand` double-booking prevention.
- `src/services/` — Business logic separated from Lambda transport (`parkingService`, `reservationService`, `intelligenceService`, `adminService`).
- `src/handlers/` — Lambda entrypoints matching the routes documented in `../docs/API_CONTRACT.md`.
