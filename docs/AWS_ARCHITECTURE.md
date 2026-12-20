# ParkSmart Fest — AWS Architecture

> **Status:** Architecture prepared for manual deployment. **No AWS resources have been created.**

## Target Architecture

```text
Visitor / Admin Browser
        │
        ▼
AWS Amplify Hosting (React + Vite SPA -> dist/)
        │
        ├── Public HTTPS ──► Amazon API Gateway (HTTP API v2)
        │                          │
        │                          ├── JWT Authorizer ──► Amazon Cognito User Pool
        │                          │                      (Admins group for /admin/*)
        │                          ▼
        │                   AWS Lambda Functions (Node.js 20/22 ESM)
        │                   backend/src/handlers/*
        │                          │
        │                          ├──► Amazon DynamoDB (9 tables, TransactWriteCommand)
        │                          ├──► Amazon CloudWatch Logs (structured JSON)
        │                          └──► [Optional] Amazon SageMaker (FestCast ML)
        │
        └── [Optional] Amazon S3 (static assets / exported reports / future camera snapshots)
        └── [Optional] Amazon EventBridge Schedule ──► Lambda (no-show arrival window release)
```

## Service Responsibilities

| Service | Purpose | Current State |
| --- | --- | --- |
| **AWS Amplify Hosting** | Serves compiled Vite bundle (`dist/`) with SPA rewrite | Ready (`amplify.yml`) |
| **Amazon API Gateway (HTTP API)** | REST endpoints, CORS, throttling, Cognito JWT Authorizer | Documented (`API_CONTRACT.md`) |
| **AWS Lambda** | Runs parking, reservation, intelligence, and admin handlers | Code prepared (`backend/src/handlers/`) |
| **Amazon DynamoDB** | Persistent storage + atomic transactions preventing double booking | Schema & repo prepared (`DYNAMODB_MODELS.md`) |
| **Amazon Cognito** | Secure admin/user authentication with `Admins` group | Frontend hook & JWT helper prepared |
| **Amazon CloudWatch** | Structured JSON logs with redacted sensitive fields | Logger prepared (`logger.js`) |
| **Amazon SNS** | Optional event/announcement fan-out (SMS/email/push) | Service prepared (`notificationService.js`) |
| **Amazon S3** | Optional asset/report storage or future camera snapshot archive | Future extension |
| **Amazon EventBridge** | Optional scheduled scan on `StatusExpiryIndex` for no-show release | Future extension |
| **Amazon SageMaker** | Optional trained demand-forecast model replacing FestCast heuristic | Modular swap point prepared |
| **Amazon Kinesis Video Streams** | Optional CCTV ingestion feeding Computer Vision bay occupancy | Prepared (`visionService.js`, unconnected) |
| **AWS IoT Core** | Optional physical bay ultrasonic/gate counters updating DynamoDB | Future hardware integration |

## Least-Privilege IAM Policy Guidance (Lambda Execution Role)

Attach only the specific DynamoDB actions and tables required (replace `<REGION>` and `<ACCOUNT_ID>`):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:UpdateItem",
        "dynamodb:DeleteItem",
        "dynamodb:Query",
        "dynamodb:Scan"
      ],
      "Resource": [
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartUsers",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartUsers/index/*",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartLocations",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartLocations/index/*",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartSlots",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartSlots/index/*",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartReservations",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartReservations/index/*",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartWaitlist",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartWaitlist/index/*",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartNotifications",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartSafetyReports",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartSafetyReports/index/*",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartParkedVehicles",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartParkedVehicles/index/*",
        "arn:aws:dynamodb:<REGION>:<ACCOUNT_ID>:table/ParkSmartActivity"
      ]
    },
    {
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents"
      ],
      "Resource": "arn:aws:logs:<REGION>:<ACCOUNT_ID>:*"
    }
  ]
}
```
