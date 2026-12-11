# MONIVO Project Flow

This file explains how MONIVO works end to end: user app, admin dashboard, teams portal, payments, AI assistant, and the backend modules that power them.

## 1. App Overview

MONIVO is a daily spending intelligence app. The main product flow is:

1. User signs up or signs in.
2. User verifies email.
3. User enters income.
4. App creates/defaults budget categories.
5. User logs spending entries.
6. Backend calculates daily safe-to-spend, reports, streaks, goals, and recommendations.
7. Paid features are controlled by subscription/plan entitlements.

Frontend pages are served from `public/`:

- `/` - main landing page and app shell
- `/checkout/` - Stripe/PayPal checkout for individual plans
- `/admin/` - main admin dashboard
- `/teams.html` - teams marketing page and team admin portal

All API routes are under `/api/v1`.

## 2. Environment Setup

Minimum local env:

```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=monivo
DB_USER=monivo
DB_PASSWORD=your-password

REDIS_HOST=localhost
REDIS_PORT=6379

JWT_SECRET=replace-with-long-secret
JWT_REFRESH_SECRET=replace-with-another-long-secret

ADMIN_EMAILS=admin@example.com
ANTHROPIC_API_KEY=
```

Payments:

```env
STRIPE_PUBLISHABLE_KEY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_PRICE_PRO_MONTHLY=
STRIPE_PRICE_PRO_ANNUAL=
STRIPE_PRICE_PREMIUM_MONTHLY=
STRIPE_PRICE_PREMIUM_ANNUAL=

PAYPAL_ENV=sandbox
PAYPAL_CLIENT_ID=
PAYPAL_CLIENT_SECRET=
PAYPAL_WEBHOOK_ID=
PAYPAL_PLAN_PRO_MONTHLY=
PAYPAL_PLAN_PRO_ANNUAL=
PAYPAL_PLAN_PREMIUM_MONTHLY=
PAYPAL_PLAN_PREMIUM_ANNUAL=
```

AI:

```env
ANTHROPIC_API_KEY=your_anthropic_key
```

If `ANTHROPIC_API_KEY` is empty, AI still works with calculated fallback answers from real user data.

## 3. Auth Flow

Files:

- `src/modules/auth/auth.controller.ts`
- `src/modules/auth/auth.service.ts`
- `src/modules/auth/jwt.strategy.ts`
- `src/modules/auth/jwt-refresh.strategy.ts`
- `src/common/guards/jwt-auth.guard.ts`
- `src/common/guards/email-verified.guard.ts`

Signup:

1. `POST /api/v1/auth/signup`
2. `AuthService.signUp()` checks duplicate email.
3. Password is hashed with bcrypt.
4. User is created with `emailVerified=false`.
5. Income, streak, and default budget are seeded.
6. Verification code is issued.
7. Access and refresh cookies are set.

Signin:

1. `POST /api/v1/auth/signin`
2. Credentials are checked.
3. Access and refresh cookies are set.
4. Frontend calls `/auth/me` to restore session.

Email verification:

1. `POST /api/v1/auth/verify-email`
2. Code is checked.
3. `emailVerified=true`
4. New tokens are issued.

Global guards:

- `JwtAuthGuard` protects all non-public routes.
- `EmailVerifiedGuard` blocks most app routes until email is verified.
- `FeatureAccessGuard` checks plan entitlements for routes decorated with `@RequireFeature(...)`.

## 4. Normal User App Flow

Frontend:

- `public/index.html`
- `public/app.js`

Core backend modules:

- `income`
- `budget`
- `entries`
- `streak`
- `goals`
- `reports`
- `payments`
- `ai`

After login, `public/app.js` loads app data:

- `/auth/me`
- `/income`
- `/budget`
- `/streak`
- `/goals`
- `/payments/subscription`
- `/payments/entitlements`

User actions:

- update income: `PUT /income`
- update budget: `PATCH /budget/categories`
- add spending entry: `POST /entries`
- delete spending entry: `DELETE /entries/:id`
- create/update goals: `/goals`
- generate reports: `/reports/*`
- generate AI recommendations: `/ai/recommendations`

## 5. Feature Access Flow

Files:

- `src/modules/payments/feature-access.ts`
- `src/modules/payments/payments.service.ts`
- `src/common/guards/feature-access.guard.ts`
- `src/common/decorators/require-feature.decorator.ts`

Feature keys include:

- `core_app`
- `income`
- `budget`
- `entries`
- `streak`
- `goals`
- `reports`
- `ai_recommendations`
- `bank_sync`
- `subscription_detector`
- `bill_calendar`
- `receipt_ocr`
- `true_cost_full`
- `couples_household`

Routes use:

```ts
@RequireFeature('ai_recommendations')
```

The guard checks:

1. current subscription
2. trial status
3. admin feature overrides
4. plan feature map from `plan_features`

Admin can change plan features from `/admin/` pricing section.

## 6. Payments Flow

Files:

- `src/modules/payments/payments.controller.ts`
- `src/modules/payments/payments.service.ts`
- `src/modules/payments/subscription.entity.ts`
- `public/checkout/index.html`

Individual user checkout:

1. User clicks Pro/Premium.
2. Frontend opens `/checkout/?plan=pro` or `/checkout/?plan=premium`.
3. Checkout reads `/payments/config`.
4. Stripe flow:
   - `POST /payments/subscriptions`
   - Stripe subscription is created as incomplete.
   - Client confirms payment.
   - `POST /payments/subscriptions/confirm`
5. PayPal flow:
   - PayPal SDK creates subscription.
   - `POST /payments/paypal/subscriptions/confirm`
6. Subscription row is saved in `subscriptions`.

Admin subscriptions:

- `/admin/subscriptions`
- `/admin/users/:id/subscription`
- `/admin/plans/:plan/features`

Teams billing note:

Teams billing is currently tracked on `team_accounts`, not in `subscriptions`. Main admin sets plan, billing, seats, status, and payment reference manually. Full team Stripe/PayPal checkout requires separate team plan IDs.

## 7. Main Admin Flow

Files:

- `src/modules/admin/admin.controller.ts`
- `src/modules/admin/admin.service.ts`
- `public/admin/index.html`

Admin login:

1. Admin must have a normal user account.
2. Email must be included in `ADMIN_EMAILS`.
3. Admin signs in from `/admin/`.
4. Backend uses separate admin cookies:
   - `admin_access_token`
   - `admin_refresh_token`

Admin dashboard supports:

- summary metrics
- users
- subscriptions
- plan feature access
- teams
- revenue
- events
- system status
- live section data for marketing/product/AI sections

Important routes:

```txt
POST /auth/admin/signin
GET  /auth/admin/me
GET  /admin/summary
GET  /admin/users
GET  /admin/subscriptions
GET  /admin/teams
PATCH /admin/teams/:id
PATCH /admin/plans/:plan/features
```

Admin teams flow:

1. Team demo request appears in `/admin/` -> Teams.
2. Admin edits team account.
3. Admin sets:
   - company name
   - team admin email
   - plan
   - billing
   - seats
   - status
   - payment note/reference
4. Set status to `active` after payment/manual approval.
5. Team admin can log in at `/teams.html`.

## 8. Teams Flow

Files:

- `src/modules/teams/teams.controller.ts`
- `src/modules/teams/teams.service.ts`
- `src/modules/teams/team-account.entity.ts`
- `src/modules/teams/team-member.entity.ts`
- `public/teams.html`

Team lead/demo request:

1. Visitor submits demo form on `/teams.html`.
2. `POST /teams/leads`
3. Backend creates `team_accounts` row with:
   - company name
   - admin name
   - admin email
   - selected plan based on team size
   - status `lead`
4. Main admin sees it in `/admin/` -> Teams.

Team admin login:

1. Team admin must have normal MONIVO user account.
2. That user email must match `team_accounts.admin_email`.
3. Team admin opens `/teams.html` -> Admin portal.
4. Frontend calls:
   - `/auth/me`
   - `/teams/portal`
5. If email matches a team account, portal opens.
6. If email does not match, access error is shown.

Team portal functions:

- load portal data: `GET /teams/portal`
- invite employee: `POST /teams/:id/invites`
- resend invite: `POST /teams/:id/invites/:memberId/resend`
- cancel invite: `DELETE /teams/:id/invites/:memberId`
- remove member: `DELETE /teams/:id/members/:memberId`
- update seats: `PATCH /teams/:id/seats`
- update settings: `PATCH /teams/:id/settings`

Team portal is dynamic:

- dashboard metrics use real `team_members`
- seat usage uses active + pending members
- members list uses API data
- pending invite list uses API data
- billing card uses `team_accounts` plan, billing, seats, price
- settings save to backend
- CSV export uses loaded portal members

## 9. AI Assistant And Recommendations Flow

Files:

- `src/modules/ai/ai.controller.ts`
- `src/modules/ai/ai.service.ts`
- `src/modules/ai/ai.module.ts`
- `public/app.js`

Routes:

```txt
POST /ai/ask
POST /ai/recommendations
```

Both routes require:

- authenticated user
- verified email
- `ai_recommendations` feature access

Ask flow:

1. Frontend sends:
   ```json
   { "question": "Can I afford $200?" }
   ```
2. Backend gathers user data:
   - income
   - budget categories
   - entries from last 30 days
   - current month entries
   - goals
   - streak
3. Backend calculates:
   - monthly income
   - fixed/variable/financial budget
   - current month spend
   - safe-to-spend daily number
   - remaining variable budget
   - projected monthly variable spend
   - top categories
   - highest spend day
4. If `ANTHROPIC_API_KEY` exists:
   - backend sends a structured prompt to Anthropic.
   - response is returned.
5. If key is missing/API fails:
   - backend returns calculated fallback answer.

Recommendations flow:

1. Frontend sends:
   ```json
   {}
   ```
2. Backend builds the same financial context.
3. If Anthropic is configured:
   - backend requests exactly 5 JSON recommendations.
   - response is parsed and sanitized.
4. If key is missing/API fails:
   - backend creates 5 fallback recommendations from real calculations.

Recommendation object:

```json
{
  "title": "Trim dining gently",
  "body": "Dining is your largest category this month...",
  "impact": "high",
  "saving": "$32/month",
  "action": "Set a category cap"
}
```

## 10. Reports And Calculations

Files:

- `src/modules/reports/reports.controller.ts`
- `src/modules/reports/reports.service.ts`

Reports use SQL aggregation for:

- current month breakdown
- monthly summaries
- daily totals
- category benchmarks
- weekly summary

Important calculations:

- total income = salary + side + passive
- variable budget = sum of variable budget categories
- daily allowance = variable budget / days in month
- current month spend = entries in current month
- projected spend = current pace projected to month end

AI also uses these same concepts but builds its own compact context from repositories.

## 11. Plaid Bank Sync Flow

Files:

- `src/modules/plaid/plaid.controller.ts`
- `src/modules/plaid/plaid.service.ts`
- `src/modules/plaid/plaid-item.entity.ts`

Flow:

1. Frontend requests Plaid link token.
2. User connects bank in Plaid Link.
3. Frontend sends public token to backend.
4. Backend exchanges public token for access token.
5. Access token is encrypted with AWS KMS.
6. Transactions sync into `entries`.
7. Webhooks can trigger future sync.

Requires `bank_sync` feature access.

## 12. Notifications Flow

Files:

- `src/modules/notifications/notifications.service.ts`
- `src/modules/notifications/notifications.processor.ts`
- `src/modules/scheduler/scheduler.service.ts`

Used for:

- email verification
- welcome email
- password reset
- weekly reports

Jobs are queued through Bull/Redis. AWS SES sends email.

## 13. Health And Runtime

Files:

- `src/modules/health/health.controller.ts`
- `src/modules/admin/admin.service.ts`

Health endpoints:

```txt
GET /health/live
GET /health/ready
```

Admin system endpoint:

```txt
GET /admin/system
```

Checks:

- database
- runtime environment
- payment config
- admin allowlist

## 14. Common Debug Checklist

User cannot access app:

- check access cookie exists
- check refresh cookie exists
- check email is verified
- check route feature requirement
- check subscription/trial entitlement

Admin cannot log in:

- user account must exist
- password must be correct
- email must be in `ADMIN_EMAILS`
- use `/auth/admin/signin`, not normal signin

Team admin cannot access portal:

- normal user account must exist
- user email must be verified
- user email must equal `team_accounts.admin_email`
- team account should exist
- main admin can update team admin email in `/admin/` -> Teams

AI not using real model:

- set `ANTHROPIC_API_KEY`
- restart server
- check server logs for Anthropic API errors
- without key, fallback recommendations are expected

Payments not working:

- set Stripe/PayPal env variables
- run setup scripts for local test IDs
- confirm webhooks are configured for production
- individual subscriptions use `subscriptions`
- team accounts currently use `team_accounts`

## 15. Coming Features / Tools Flow

The homepage Coming Features menu and each calculator have separate backend modules now.

Frontend:

- `public/index.html` contains the desktop and mobile menu containers.
- `public/app.js` calls `GET /api/v1/coming-features`.
- The backend response decides label, route, module, and live/preview status.

Backend:

- `src/modules/coming-features` owns the dynamic navigation list.
- `src/modules/afford-it` owns affordability calculations.
- `src/modules/true-cost` owns spend-to-time and opportunity-cost calculations.
- `src/modules/personality-quiz` owns quiz scoring and budget templates.
- `src/modules/bill-calendar` owns bill totals, clusters, and cash-flow analysis.
- `src/modules/receipt-logging` owns receipt preview parsing and receipt-to-entry commit.
- `src/modules/couples` owns household setup, invites, member access, shared entries, settings, leave/remove, and household summaries.

Routes:

- `GET /api/v1/coming-features`
- `POST /api/v1/afford-it/calculate`
- `POST /api/v1/true-cost/calculate`
- `POST /api/v1/personality-quiz/score`
- `POST /api/v1/bill-calendar/analyze`
- `POST /api/v1/receipt-logging/preview`
- `POST /api/v1/receipt-logging/demo/commit`
- `POST /api/v1/receipt-logging/commit`
- `GET /api/v1/couples/demo`
- `POST /api/v1/couples/demo/invite`
- `POST /api/v1/couples/demo/entry`
- `POST /api/v1/couples`
- `POST /api/v1/couples/:id/invites`
- `POST /api/v1/couples/invites/accept`
- `PATCH /api/v1/couples/:id/merge`
- `GET /api/v1/couples/:id/summary`
- `POST /api/v1/couples/:id/entries`
- `PATCH /api/v1/couples/:id/settings`
- `POST /api/v1/couples/:id/leave`
- `DELETE /api/v1/couples/:id/members/:memberId`

How each feature works:

- Can I Afford It sends purchase amount, income, daily budget, and work hours. Backend returns verdict, work time, daily budget percent, days of income, 10-year opportunity cost, and an insight sentence.
- True Cost sends spend amount, category, income, daily budget, work hours, and today variable spend. Backend returns status, work minutes, budget impact, income-day cost, opportunity cost, habit cost, and insight.
- Personality Quiz sends the selected answer types. Backend scores planner/splurger/avoider/balancer and returns the winning profile plus budget template.
- Bill Calendar sends all current bills. Backend returns total bills, unpaid amount, income percentage, danger days, clusters, upcoming bills, and cash-flow insight.
- Receipt Logging sends preview/raw receipt data. Backend returns merchant, line items, confidence, privacy steps, and can commit selected line items into real entries for logged-in users with `receipt_ocr`.
- Couples Mode has public demo endpoints for the marketing page and authenticated production endpoints gated by `couples_household`.

Production database:

- Run migration `1700000000009-Households.ts` before enabling Couples Mode in production.
- Receipt Logging stores committed receipt lines as normal `entries`; it does not store receipt photos.
- Couples Mode stores `households`, `household_members`, `household_invites`, and `household_entries`.

Admin:

- Admin feature status now reports dynamic modules from `/admin/section/ai-features`.
- Plan access is still managed through `/payments/features` and `/admin/plans/:plan/features`.
- Receipt Logging uses entitlement `receipt_ocr`.
- Couples Mode uses entitlement `couples_household`.

Frontend fallback:

- The pages still keep their local formulas as fallback.
- If a feature API fails, the UI continues working with local calculations.
- When the backend succeeds, the rendered result comes from the API.
- AI Ask and Recommendations return `source: anthropic` when `ANTHROPIC_API_KEY` succeeds.
- AI Ask and Recommendations return `source: fallback` when the key is missing or the provider call fails.
- The Insights UI disables Ask/Generate buttons while requests run, shows request-specific loader text, and escapes AI-rendered text before inserting it into the page.
- AI access is gated by entitlement `ai_recommendations`.

## 16. Useful Commands

```bash
npm run build
npm test -- --runInBand
npm run stripe:setup:dev
npm run paypal:setup:dev
npm run migration:run
```

## 17. Main Files To Edit By Feature

Auth:

- `src/modules/auth/auth.service.ts`
- `src/modules/auth/auth.controller.ts`

Admin:

- `src/modules/admin/admin.service.ts`
- `src/modules/admin/admin.controller.ts`
- `public/admin/index.html`

Teams:

- `src/modules/teams/teams.service.ts`
- `src/modules/teams/teams.controller.ts`
- `src/modules/teams/team-account.entity.ts`
- `src/modules/teams/team-member.entity.ts`
- `public/teams.html`

AI:

- `src/modules/ai/ai.service.ts`
- `src/modules/ai/ai.controller.ts`
- `public/app.js`

AI deploy notes:

- Set `ANTHROPIC_API_KEY` for live model responses.
- Leave it empty only if calculated fallback responses are acceptable.
- Make sure the user's plan or admin override includes `ai_recommendations`.
- The frontend shows whether the last response came from live AI or fallback.

Coming Features / Calculators:

- `src/modules/coming-features`
- `src/modules/afford-it`
- `src/modules/true-cost`
- `src/modules/personality-quiz`
- `src/modules/bill-calendar`
- `src/modules/receipt-logging`
- `src/modules/couples`
- `public/afford-it.html`
- `public/true-cost.html`
- `public/quiz.html`
- `public/bills.html`
- `public/ocr.html`
- `public/couples.html`
- `public/index.html`
- `public/app.js`

Payments:

- `src/modules/payments/payments.service.ts`
- `src/modules/payments/payments.controller.ts`
- `src/modules/payments/feature-access.ts`
- `public/checkout/index.html`

Main app UI:

- `public/index.html`
- `public/app.js`
