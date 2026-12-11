# MONIVO Product Flow Smoke Run - 2026-08-05

This run verifies the web/mobile shared backend contract for the user, paid access, teams dashboard, invites, seats, and admin metrics flow.

## Payment Mode

Live card charging was not executed in this local sandbox. The smoke uses the admin subscription upsert path with `paymentProvider: admin`, which creates the same active paid entitlement state the app consumes after a successful checkout.

## User

- Email: `priya.shah@example.com`
- Name: `Priya Shah`
- Income: `$7,200`
- Signup creates:
  - hashed password
  - email verification code
  - income setup
  - default budget categories
  - empty streak record

## Paid Subscription

- Plan: `premium`
- Billing: `annual`
- Status: `active`
- Current period end: `2027-06-17T00:00:00.000Z`
- Entitlements verified:
  - `couples_household`
  - `receipt_ocr`
  - `bill_calendar`

## Team Account

- Lead name: `Alex Admin`
- Initial admin email: `alex.admin@nimbusfinance.com`
- Company: `Nimbus Finance`
- Team size range: `25-99`
- Backend selected plan: `growth`
- Initial seats: `25`
- Price per seat: `1000` cents/month
- Status starts as `lead`, then the smoke marks it `active` to verify paid/team portal behavior.

## Team Dashboard Actions Verified

- Active team portal loads for the admin.
- Individual invite creates a pending member:
  - `five@nimbusfinance.com`
- Seat limit blocks a sixth invite when all 5 seats are used.
- Settings update works:
  - Company: `Nimbus Finance Group`
  - Admin email: `ops@nimbusfinance.com`
  - Sender name: `Nimbus People Team`
- Seat expansion to `7` supports more pending invites.
- Bulk invite deduplicates repeated emails:
  - `bulk.one@nimbusfinance.com`
  - `bulk.two@nimbusfinance.com`
- Pending invite resend refreshes expiry.
- Pending invite cancel removes the pending member.
- Active member removal updates dashboard usage.

## Final Dashboard Metrics

- Company: `Nimbus Finance Group`
- Admin: `ops@nimbusfinance.com`
- Seats: `7`
- Active employees: `1`
- Pending invites: `4`
- Used seats: `5`
- Remaining seats: `2`
- Adoption rate: `14`
- Monthly amount: `$70`

## API Surfaces Covered

- `POST /api/v1/auth/signup`
- `POST /api/v1/admin/users/:userId/subscription`
- `POST /api/v1/teams/leads`
- `GET /api/v1/teams/portal`
- `POST /api/v1/teams/:id/invites`
- `POST /api/v1/teams/:id/invites/bulk`
- `PATCH /api/v1/teams/:id/seats`
- `PATCH /api/v1/teams/:id/settings`
- `POST /api/v1/teams/:id/invites/:memberId/resend`
- `DELETE /api/v1/teams/:id/invites/:memberId`
- `DELETE /api/v1/teams/:id/members/:memberId`

## Test Command

```bash
npm test -- real-data-system.smoke.spec.ts
```

Result: passed.

## Runnable Local API Smoke Command

```bash
npm run smoke:product-flow
```

Latest local API run result: passed.

- Base URL: `http://localhost:3000/api/v1`
- Health: Postgres `ok`, Redis `ok`
- Smoke user: `flow.20260805095512@example.com`
- Signup: passed
- Email verification: passed
- Sign in: passed
- Payment config: Stripe test configured, PayPal sandbox configured
- Entitlements before paid upsert: `trial` / `trialing`
- Admin paid upsert: skipped because no `MONIVO_ADMIN_EMAIL` and `MONIVO_ADMIN_PASSWORD` were provided to the smoke command
- Team lead: `Flow Finance 20260805095512`
- Team ID: `a7b2b887-3b8a-4d31-9b06-96fe9dd27622`
- Plan: `growth`
- Seats set to: `5`
- Five member invites: passed
- Seat-limit error after 5 seats used: passed
- Seats expanded to: `7`
- Bulk invite with duplicate email: passed, duplicate stored once
- Portal after bulk: `0` active employees, `7` pending invites, `7` used seats, `0` remaining seats
- Invite resend: passed
- Invite cancel: passed
- Portal after cancel: `6` pending invites, `6` used seats, `1` remaining seat
- Team settings update: passed

To run the protected paid-subscription upsert in the same smoke command, provide an allowlisted admin account:

```bash
MONIVO_ADMIN_EMAIL=admin@example.com MONIVO_ADMIN_PASSWORD='your-password' npm run smoke:product-flow
```
