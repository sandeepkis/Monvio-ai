# MONIVO Mobile API Contract

This backend is usable by web, Android, and iOS clients through the same REST API.

## Base URL

Local:

```text
http://localhost:3000/api/v1
```

Production:

```text
https://monivo.ai/api/v1
```

## Headers

JSON requests:

```http
Content-Type: application/json
Authorization: Bearer <accessToken>
```

Native apps should store tokens in Keychain/Keystore and send the access token in the `Authorization` header. Web can continue using the existing HTTP-only cookies.

## Response Format

Success responses are wrapped:

```json
{
  "success": true,
  "data": {},
  "message": "Optional user-facing success message",
  "meta": {
    "timestamp": "2026-08-05T00:00:00.000Z",
    "requestId": "client-or-server-request-id"
  }
}
```

Errors:

```json
{
  "success": false,
  "statusCode": 400,
  "path": "/api/v1/auth/signup",
  "message": "email must be an email",
  "error": {
    "code": "BAD_REQUEST",
    "message": "email must be an email",
    "details": {
      "messages": ["email must be an email"]
    }
  },
  "meta": {
    "timestamp": "2026-08-05T00:00:00.000Z",
    "requestId": "client-or-server-request-id"
  }
}
```

`204 No Content` routes return an empty body.

Clients should use `success` for high-level branching. For user-visible errors, show `error.message` first, then fallback to top-level `message`. Send an `X-Request-Id` header from mobile/web when possible so backend logs and client reports can be matched.

## Auth Flow

Sign up:

```http
POST /auth/signup
```

```json
{
  "fname": "Jane",
  "lname": "Doe",
  "email": "jane@example.com",
  "password": "password123",
  "income": 5000
}
```

Response `data` includes:

```json
{
  "user": {
    "id": "uuid",
    "email": "jane@example.com",
    "fname": "Jane",
    "lname": "Doe",
    "initials": "JD",
    "emailVerified": false,
    "trialEndsAt": "2026-08-12T00:00:00.000Z"
  },
  "accessToken": "jwt",
  "refreshToken": "jwt"
}
```

Sign in:

```http
POST /auth/signin
```

```json
{
  "email": "jane@example.com",
  "password": "password123"
}
```

Verify email:

```http
POST /auth/verify-email
Authorization: Bearer <accessToken>
```

```json
{
  "code": "123456"
}
```

Refresh tokens:

```http
POST /auth/refresh
```

```json
{
  "refreshToken": "jwt"
}
```

Current user:

```http
GET /auth/me
Authorization: Bearer <accessToken>
```

Sign out:

```http
POST /auth/signout
Authorization: Bearer <accessToken>
```

## Core App Routes

All routes below require `Authorization: Bearer <accessToken>` unless marked public.

## Full API Groups

These are the backend groups currently exposed for web and mobile clients:

```text
Auth/session         /auth/*
App bootstrap        /app/bootstrap
Profile/account      /auth/me, /users/me
Income               /income
Budget               /budget/*
Entries/logging      /entries/*
Streak               /streak
Goals                /goals/*
Reports              /reports/*
Payments/billing     /payments/*
Receipt OCR          /receipt-logging/*
AI tools             /ai/*
Public calculators   /true-cost, /afford-it, /personality-quiz, /bill-calendar
Couples/household    /couples/*
Teams/HR portal      /teams/*
Marketing/public     /coming-features, /teams/leads
Admin                /admin/*
Health checks        /health/live, /health/ready
```

### App Bootstrap

Use this when the web dashboard or mobile app opens.

```http
GET /app/bootstrap
GET /app/bootstrap?entriesFrom=2026-05-01&entriesTo=2026-08-05&entriesLimit=200
```

Response `data` includes:

```json
{
  "user": {},
  "income": {},
  "budget": [],
  "streak": {},
  "goals": [],
  "subscription": {},
  "entitlements": {},
  "entries": {
    "items": [],
    "nextCursor": null,
    "total": 0
  }
}
```

### Income

```http
GET /income
PUT /income
```

Body for `PUT /income`:

```json
{
  "salary": 5000,
  "side": 250,
  "passive": 0,
  "savingsGoal": 500,
  "investGoal": 250
}
```

### Profile And Account

```http
GET /auth/me
PATCH /users/me
DELETE /users/me
```

Update profile:

```json
{
  "fname": "Jane",
  "lname": "Doe",
  "email": "jane@example.com"
}
```

Use `GET /auth/me` for profile read. Use `PATCH /users/me` for profile update. If email changes, `emailVerified` becomes `false`; mobile/web should start the verify-email flow again. `DELETE /users/me` soft-deactivates the account and returns `204`.

### Budget

```http
GET /budget
PATCH /budget/categories/:catId
PATCH /budget/categories
POST /budget/categories
DELETE /budget/categories/:id
POST /budget/autopilot
```

Create category:

```json
{
  "name": "Dining",
  "groupType": "variable",
  "amount": 350,
  "icon": "🍽",
  "catKey": "dining"
}
```

Autopilot:

```json
{
  "mode": "balanced"
}
```

Allowed modes: `aggressive`, `balanced`, `free`.

### Entries

```http
GET /entries?from=2026-08-01&to=2026-08-31&limit=50&cursor=1720000000000
GET /entries/today
POST /entries
DELETE /entries/:id
```

Create entry:

```json
{
  "amount": 12.5,
  "category": "dining",
  "entryDate": "2026-08-05",
  "entryTs": 1785868800000,
  "note": "Lunch"
}
```

### Goals

```http
GET /goals
POST /goals
PATCH /goals/:id
DELETE /goals/:id
```

Create goal:

```json
{
  "name": "Emergency fund",
  "target": 5000,
  "saved": 300,
  "goalType": "emergency"
}
```

Allowed goal types: `emergency`, `vacation`, `house`, `debt`, `invest`, `other`.

### Reports

```http
GET /reports/summary
GET /reports/monthly?month=2026-08
GET /reports/daily?from=2026-08-01&to=2026-08-31
GET /reports/benchmarks
```

### Payments

```http
GET /payments/config
GET /payments/features
POST /payments/subscriptions
POST /payments/subscriptions/confirm
POST /payments/paypal/subscriptions/confirm
GET /payments/subscription
GET /payments/entitlements
POST /payments/portal
POST /payments/cancel
```

Create Stripe subscription:

```json
{
  "plan": "pro",
  "billing": "monthly",
  "email": "jane@example.com",
  "name": "Jane Doe"
}
```

Confirm Stripe subscription:

```json
{
  "subscriptionId": "sub_123"
}
```

Confirm PayPal subscription:

```json
{
  "subscriptionId": "I-123",
  "plan": "premium",
  "billing": "annual",
  "email": "jane@example.com",
  "name": "Jane Doe"
}
```

### AI And Calculators

```http
POST /ai/ask
POST /ai/recommendations
POST /true-cost/calculate
POST /afford-it/calculate
POST /personality-quiz/score
POST /bill-calendar/analyze
GET /bill-calendar/bills
POST /bill-calendar/bills
PATCH /bill-calendar/bills/:id
DELETE /bill-calendar/bills/:id
POST /receipt-logging/preview
POST /receipt-logging/preview/upload
POST /receipt-logging/upload
POST /receipt-logging/commit
```

Receipt image upload uses `multipart/form-data` and never stores the image.

Public/demo preview upload:

```http
POST /receipt-logging/preview/upload
Content-Type: multipart/form-data
```

Form fields:

```text
image: JPEG, PNG, WEBP, HEIC, or HEIF file, max 5MB
merchant: optional string
rawText: optional OCR text if the mobile/web client already extracted text locally
```

Authenticated paid preview upload:

```http
POST /receipt-logging/upload
Authorization: Bearer <accessToken>
Content-Type: multipart/form-data
```

The current backend accepts real image uploads and deletes them from memory after the request. If `rawText` is supplied, it parses real line items from that text. If no OCR text/provider is available, it returns demo line items with `ocrEngine: "fallback-parser"` so web/mobile flows do not break. For production-grade server-side OCR, plug an OCR provider into this endpoint later without changing the mobile API contract.

### Couples And Teams

```http
POST /couples
POST /couples/:id/invites
POST /couples/invites/accept
PATCH /couples/:id/merge
GET /couples/:id/summary
POST /couples/:id/entries
PATCH /couples/:id/settings
POST /couples/:id/leave
DELETE /couples/:id/members/:memberId
```

```http
POST /teams/leads
GET /teams/portal
POST /teams/:id/invites
POST /teams/:id/invites/bulk
PATCH /teams/:id/seats
PATCH /teams/:id/settings
POST /teams/:id/invites/:memberId/resend
DELETE /teams/:id/invites/:memberId
DELETE /teams/:id/members/:memberId
```

## Marketing And Public APIs

These routes are public and can be used by landing pages, marketing tools, and mobile pre-login screens.

```http
GET /coming-features
POST /teams/leads
POST /true-cost/calculate
POST /afford-it/calculate
POST /personality-quiz/score
POST /bill-calendar/analyze
POST /receipt-logging/preview
POST /receipt-logging/preview/upload
POST /receipt-logging/demo/commit
GET /couples/demo
POST /couples/demo/invite
POST /couples/demo/entry
```

Saved Bill Calendar routes require auth and `bill_calendar` access. Public `POST /bill-calendar/analyze` can still be used for marketing previews or pre-login calculators.

Create/update saved bill:

```json
{
  "name": "Internet",
  "amount": 65,
  "day": 5,
  "cat": "utilities",
  "icon": "📡",
  "recur": "monthly",
  "paid": false
}
```

True Cost and Receipt Logging can also create real spending entries:

- True Cost web logs call `POST /entries` after public `POST /true-cost/calculate` when a user is authenticated.
- Receipt commit uses `POST /receipt-logging/commit` and returns created `entries`.

Team lead request:

```json
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "companyName": "Acme",
  "teamSize": "25"
}
```

## Admin APIs

Admin routes use the same response and error format. Web admin can use cookies; an admin mobile/internal app can use:

```http
Authorization: Bearer <adminAccessToken>
```

Admin auth:

```http
POST /auth/admin/signin
POST /auth/admin/refresh
POST /auth/admin/signout
GET /auth/admin/me
```

Admin dashboard/data:

```http
GET /admin/summary
GET /admin/users?limit=50
GET /admin/users/:id/entitlements
PATCH /admin/users/:id/features
PATCH /admin/users/:id/subscription
GET /admin/subscriptions?limit=50
PATCH /admin/subscriptions/:id
GET /admin/teams?limit=50
GET /admin/teams/:id/portal
PATCH /admin/teams/:id
GET /admin/revenue
GET /admin/events?limit=50
GET /admin/system
PATCH /admin/payment-environment
GET /admin/sections/:section
GET /admin/exports/:section
PATCH /admin/plans/:plan/features
```

CSV export responses are `text/csv` files, not JSON.

## Mobile Notes

- Use JSON bodies for normal app requests.
- Use Bearer tokens for Android/iOS.
- On `401`, call `POST /auth/refresh` with `refreshToken`, save the new tokens, then retry once.
- On `403`, show plan/verification/access messaging from `message`.
- `GET /health/live` and `GET /health/ready` are outside `/api/v1`.
- Admin routes under `/admin/*` are not for the customer mobile app.
