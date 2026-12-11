# MONIVO Launch Readiness Check

Date: August 5, 2026

## Current Verdict

MONIVO is now in a much stronger product-ready shape for local beta testing. The web app and backend are not just static/demo pages: auth, profile, budget, income, entries, streak, goals, reports, checkout, payments, teams, admin, tools, receipt logging, and mobile API handoff endpoints are wired through the NestJS backend.

Production launch is still blocked by live provider configuration and real end-to-end payment/email/OCR testing. These are external setup items, not missing route-shape problems.

## Verified In This Pass

- `npm run build` passes.
- `npm test` passes with 19 test suites and 147 tests.
- Fresh production server starts on `PORT=3001`.
- `GET /health/ready` returns Postgres and Redis OK.
- API responses use the mobile-friendly envelope: `success`, `data`, `meta.timestamp`, `meta.requestId`.
- API errors use the structured envelope: `success:false`, `statusCode`, `message`, `error.code`, `error.message`, `error.details`, `meta`.
- Payments config returns configured Stripe test mode and PayPal sandbox mode.
- Coming feature routes return live module routes.
- Receipt image upload endpoint accepts multipart files and deletes image bytes after parsing.

## Product Fixes Completed

- Login/auth toast position is top-right instead of top-center.
- Checkout success now clears pending checkout state and redirects to dashboard.
- Dashboard no longer bounces back to checkout after successful plan purchase.
- Auth endpoints return tokens in JSON `data` for mobile apps while keeping httpOnly cookies for web.
- Added `/api/v1/app/bootstrap` so mobile and web can load dashboard data in one request.
- Added consistent API success/error response contract.
- Updated web API clients/pages to read structured backend error messages.
- Added multipart receipt image upload support for web/mobile.
- Added profile edit flow in the web app using `PATCH /api/v1/users/me`.
- Email change now marks the account unverified and requires re-verification.
- Replaced native browser confirmation dialogs with product modals in main app and teams portal.
- Fixed receipt parsing so summary/payment lines like `Subtotal`, `Tax`, `Total`, and `Visa` are not counted as purchased items.
- Fixed default budget seeding so new users get `baseAmount` equal to the initial budget amount.
- Fixed paid-subscription detection so incomplete Stripe checkout records are not treated as active paid access in the web UI.
- Added subscription status inside nested subscription API data for cleaner web/mobile client handling.

## Flow QA Completed

- Signup with web payload: `fname`, `lname`, `email`, `password`, `income`.
- Email verification with dev code and cookie session rotation.
- Dashboard bootstrap after verification.
- Income update.
- Manual spending entry create and list.
- Streak update after logging an entry.
- Custom budget category create.
- Autopilot budget recalculation.
- Goal create with web payload: `name`, `target`, `saved`, `goalType`.
- Reports summary after entry/budget changes.
- Receipt commit creates entries only for checked receipt items.
- Stripe test subscription create returns `clientSecret`, `customerId`, and `subscriptionId`.
- Stripe confirm before card completion returns a clean structured error.
- Pro entitlement simulation allows Pro features and blocks Premium-only couples access with `402`.
- Premium entitlement simulation allows real household creation.
- Payment cancel endpoint reaches Stripe and returns provider state.

## Mobile App Handoff Status

Mobile apps can use the same backend routes as web:

- Base path: `/api/v1`
- Auth: cookies for web, JSON tokens for mobile
- Bootstrap: `GET /app/bootstrap`
- Main app data: income, budget, entries, streak, goals, reports, payments, receipt logging, AI
- Teams/admin routes documented in `MOBILE_API_CONTRACT.md`
- Receipt image upload contract: multipart `image` with optional `rawText`

## Remaining Production Blockers

- Configure production `FRONTEND_URL` and deployed domain.
- Replace dev JWT secrets with production secrets.
- Configure live Stripe keys, price IDs, webhook secret, and webhook URL.
- Configure live PayPal credentials/plans/webhook if PayPal will launch.
- Configure production AWS SES/email credentials for verification/reset emails.
- Configure production Plaid credentials and AWS KMS key before bank sync launch.
- Configure real server-side OCR provider if image-only receipt OCR must extract text without client-supplied OCR text.
- Configure AI provider key; currently AI works with calculated fallback if no provider key is set.
- Run production migrations against the real database.
- Do live browser QA for signup, email verify, plan buy, dashboard redirect, cancel, billing portal, admin, teams, and receipt logging.

## Known Product Scope Decisions

- Individual subscription billing is implemented through Stripe/PayPal.
- Team portal exists, but team billing is still admin/manual tracked unless separate automated team checkout is built.
- Receipt upload endpoint is ready for real files, but true image-to-text OCR requires an OCR provider or client-side OCR text.
- AI features are useful in fallback mode, but branded AI launch should use a configured provider.
