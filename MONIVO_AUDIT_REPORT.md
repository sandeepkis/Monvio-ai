# MONIVO Site Audit Report

Date: August 4, 2026

## Scope Reviewed

This audit reviewed the local MONIVO codebase in `/home/krishna/Downloads/monivo`, including backend modules, public site pages, calculators, checkout/payment code, admin/teams areas, environment setup, documentation, build health, and automated tests.

Important note: this folder is not currently a git repository, so there is no git history available to compare old vs new work. The audit below is based on the current files present in the workspace.

## Executive Summary

MONIVO has a substantial working foundation. The project is not just a static landing page; it includes a NestJS API, PostgreSQL/TypeORM database models and migrations, Redis/Bull jobs, user authentication, subscription entitlements, Stripe and PayPal subscription flows, Plaid bank sync code, AI recommendation endpoints, admin dashboard logic, team portal logic, and several financial tools/calculators.

The backend currently builds successfully and the automated unit test suite passes:

- Build: `npm run build` passed
- Tests: `npm test -- --runInBand` passed
- Test result: 18 test suites passed, 144 tests passed

However, the site should not yet be represented as fully production-ready without final live configuration and end-to-end validation. The main remaining work is production setup, live payment verification, domain/hosting cleanup, full browser QA, legal/compliance content, app-readiness API documentation, and real-service testing.

## Domain Status

### www.Monivo.ai / monivo.ai

The main domain appears to resolve and redirect:

- `https://www.monivo.ai/` redirects to `https://monivo.ai/`

This should be verified after deployment so both `www` and non-`www` versions resolve correctly with HTTPS and the intended canonical domain.

### www.Monivoai.com

The marketing domain is a blocker. Browser check showed `www.monivoai.com` currently lands on an account-suspended style page, and local DNS/curl lookup did not resolve cleanly from the workspace.

This must be fixed before launch if `www.Monivoai.com` is expected to be the marketing landing page.

Required action:

- Confirm domain ownership and DNS records
- Fix hosting/account suspension
- Point domain to the correct production app or marketing deployment
- Add HTTPS certificate
- Decide whether `monivoai.com` is a separate landing page or redirects into `monivo.ai`

## What Is Already Implemented

### Backend/API Foundation

The project has a real NestJS backend with modules for:

- Authentication and user sessions
- Email verification and password reset
- User profiles
- Income setup
- Budget categories
- Spending entries
- Streaks
- Savings goals
- Reports and financial summaries
- Plaid bank connection/sync
- Notifications through Redis/Bull and AWS SES
- Scheduler/cron jobs
- AI ask/recommendations
- Payments and subscriptions
- Admin dashboard
- Teams portal
- Coming features navigation
- Calculators/tools: Afford It, True Cost, Personality Quiz, Bill Calendar, Receipt Logging, Couples Mode
- Health checks

### Static Frontend Pages

The `public/` folder includes user-facing pages:

- `index.html` main app/landing shell
- `checkout/index.html` checkout flow
- `admin/index.html` admin dashboard
- `teams.html` teams landing/admin portal
- `afford-it.html`
- `true-cost.html`
- `bills.html`
- `ocr.html`
- `quiz.html`
- `couples.html`
- `budget_tips.html`
- `coming-soon.html`

There are shared frontend files:

- `public/app.js`
- `public/styles.css`
- `public/navigation.js`
- `public/coming-soon.js`

### Payment System

The payment system has meaningful implementation for individual subscriptions.

Stripe:

- Public payment config endpoint exists
- Stripe subscription creation endpoint exists
- Stripe confirm endpoint exists
- Stripe webhook endpoint exists
- Billing portal endpoint exists
- Cancel endpoint exists
- Recurring monthly and annual price IDs are supported
- Idempotency key handling exists
- Subscription status is stored in database

PayPal:

- PayPal subscription confirmation endpoint exists
- PayPal webhook endpoint exists
- PayPal plan IDs are supported for monthly/annual Pro and Premium
- PayPal subscription status is stored in database

Entitlements:

- Feature access is gated by plan
- Trial/pro/premium/enterprise mappings exist
- Admin feature overrides exist
- Plan feature management exists

Important clarification for the client:

The code supports automatic monthly membership charges through Stripe/PayPal recurring subscriptions, but live automatic billing is only operational after production Stripe/PayPal accounts, recurring price IDs, webhook secrets, webhook URLs, and live checkout testing are completed.

### Calculators And Tools

Several tools have backend modules and frontend pages:

- Can I Afford It
- True Cost
- Personality Quiz
- Bill Calendar
- Receipt Logging/OCR preview
- Couples Mode

The docs state frontend pages retain local formulas as fallback if API calls fail. That is useful for UX continuity, but production QA must verify each tool uses backend calculations when expected and does not silently hide API failures.

### Trial Timers And Demo Timers

Trial and demo timer logic exists in `public/app.js`.

Observed logic includes:

- Server-based `trialEndsAt` support
- Trial badge countdown
- Trial expired wall
- Demo session timer
- Local storage handling for demo/trial state

This still needs browser QA because timer behavior is easy to break across login/logout, refresh, time zones, demo sessions, and expired trials.

### Admin Dashboard

Admin functionality exists in code and public UI:

- Separate admin auth cookies
- Admin email allowlist through `ADMIN_EMAILS`
- Dashboard summary
- Users
- Subscriptions
- Teams
- Plan features
- System status

However, the admin UI still contains a visible demo mode and many seeded/demo-style metrics. Live mode must be verified carefully so the client does not see mock numbers in production.

### Teams Portal

Teams functionality exists:

- Demo/contact lead form
- Team account records
- Team portal auth through normal MONIVO account email
- Team invites
- Seat updates
- Team settings
- CSV export

Known limitation from project docs:

Team billing is currently tracked manually in `team_accounts`. Full automated team checkout is not implemented yet and would require separate Stripe/PayPal team plans and billing logic.

### AI Features

AI endpoints exist:

- `POST /api/v1/ai/ask`
- `POST /api/v1/ai/recommendations`

If `ANTHROPIC_API_KEY` is set, the service can call Anthropic. If not, it falls back to calculated recommendations from real user data.

Production question:

Confirm whether the client wants Anthropic, OpenAI, or another provider for production AI. Current code is built around `ANTHROPIC_API_KEY`.

## Current Verification Results

### Passed

- Backend build passes
- Unit tests pass
- 18 test suites pass
- 144 tests pass
- Environment validation exists
- Database migrations exist
- Dockerfile and docker-compose exist
- Static frontend serving is configured
- API route prefix is configured as `/api/v1`
- Health checks exist

### Warnings

- Test output shows AWS SDK v2 end-of-support warnings. AWS SDK v2 should be upgraded to AWS SDK v3 before long-term production use.
- Some test logs intentionally show simulated SES throttling and DB timeout errors. Tests still pass, but production monitoring should confirm these paths are handled cleanly.
- There is no git repository in this folder, so file change history and exact “new work” cannot be audited from git.

## Major Launch Blockers

1. `www.Monivoai.com` is not ready.

The marketing landing page domain appears broken/suspended. This must be fixed before launch.

2. Live payment credentials are not confirmed.

Stripe and PayPal code exists, but production billing requires real configured values:

- Live publishable/secret keys
- Live webhook secrets
- Live recurring price IDs
- PayPal live client ID/secret
- PayPal live webhook ID
- PayPal live billing plan IDs

3. Webhooks must be verified in production.

Automatic monthly membership charges depend on provider webhooks. Without verified webhooks, the app may not reliably update subscription status after renewals, failed payments, cancellations, disputes, or plan changes.

4. Production database migrations must be run.

The database has multiple migrations, including subscriptions, billing hardening, plan features, teams, and households. Production must run migrations before launch.

5. Admin live mode must be audited.

The admin UI includes demo mode and demo values. Live mode must be checked so mock metrics are not mixed into real production analytics.

6. Legal pages/content are incomplete or unclear.

Some links point to anchors or placeholder-style behavior. Terms, Privacy Policy, refund/cancellation policy, subscription terms, contact/support, and data/security language should be finalized before payments go live.

7. End-to-end browser QA is still needed.

Unit tests pass, but full user flows must be tested in a browser:

- Signup
- Email verification
- Login/logout/refresh
- Trial countdown
- Trial expiry wall
- Checkout
- Stripe subscription renewal simulation
- PayPal subscription approval
- Cancellation
- Billing portal
- Feature gates
- Calculators
- Admin login
- Team portal
- Mobile responsive views

## Feature-Specific Readiness

| Area | Current Status | Remaining Work |
|---|---|---|
| Main site/app | Implemented foundation | Full browser QA, content polish, production deploy |
| Marketing landing page | Pages exist locally | `monivoai.com` domain broken/suspended; decide final routing |
| Auth | Implemented | Production email delivery and verification testing |
| Trial | Implemented | Cross-browser/time-zone QA |
| Payments | Implemented in code | Live Stripe/PayPal setup, webhook validation, test renewals |
| Monthly membership charges | Supported through recurring subscriptions | Not complete until live provider setup is verified |
| Calculators | Implemented | Validate formulas, UX, backend fallback behavior |
| Plaid/bank sync | Implemented in code | Live Plaid credentials, webhook URL, institution testing |
| AI | Implemented with fallback | Decide provider and set production key |
| Admin | Implemented | Remove/limit demo mode in production, verify real metrics |
| Teams | Implemented partially | Automated team billing is not complete |
| iOS/Android base | API foundation exists | Need API spec, auth flow docs, mobile token/session plan |
| Infrastructure | Docker/Terraform present | Production environment review/deploy checklist |

## Questions To Ask The Client Before Final Quote/Timeline

1. Should `Monivo.ai` be the full app and `Monivoai.com` a separate marketing page, or should `Monivoai.com` redirect to `Monivo.ai`?

2. Who controls DNS and hosting for `monivoai.com`, and can they fix the suspended/broken hosting account immediately?

3. Which payment provider is primary for launch: Stripe only, PayPal only, or both?

4. Are the final subscription prices confirmed?

Current code supports:

- Pro monthly
- Pro annual
- Premium monthly
- Premium annual

5. Should Premium be live at launch, or shown as coming soon?

There is mixed messaging in the site/docs around Premium being available vs coming soon.

6. Do users need a credit card for the 7-day trial, or is the trial no-credit-card?

The site copy says no credit card, while checkout also mentions trial/subscription paths. This must be finalized.

7. Should team plans have automated checkout now, or manual admin-managed billing for launch?

Current code supports manual team billing/admin tracking, not full automated team checkout.

8. Which AI provider should be used in production?

Current code uses Anthropic when `ANTHROPIC_API_KEY` is configured.

9. Is Plaid required for launch, or can bank sync launch later?

Plaid code exists, but production Plaid requires credentials, webhook setup, security review, and live testing.

10. Are Terms, Privacy Policy, Refund Policy, Cancellation Policy, and Support pages finalized?

These are required before accepting payments.

11. What exact features are required for the first iOS/Android version?

The web app has many modules. Mobile app scope should be narrowed into V1 features before development begins.

12. What is the required launch environment?

Options:

- Existing hosting/cPanel
- AWS ECS/Terraform setup included in repo
- Vercel/Render/Fly/Railway style deployment
- Separate frontend/backend hosting

## Recommended Client Message

Hi, we reviewed the current MONIVO codebase and there is already a strong working foundation in place. The backend builds successfully, the automated test suite passes, and the current implementation includes authentication, budgeting, spending logs, reports, calculators, trial/timer logic, admin tools, team portal features, AI endpoints, Plaid integration code, and Stripe/PayPal subscription flows.

Before we call it fully launch-ready, the remaining work is mainly production readiness: fixing the `Monivoai.com` domain/hosting issue, configuring live Stripe/PayPal recurring subscriptions and webhooks, running production database migrations, validating all user flows in the browser, confirming legal/subscription content, and deciding which features are included in the first mobile app version.

The most important clarification is that automatic monthly membership billing is supported in the code through recurring Stripe/PayPal subscriptions, but it becomes truly operational only after live payment credentials, live price IDs, webhook URLs, and renewal/cancellation tests are completed.

We should confirm the final scope this week, especially the domain setup, payment provider, pricing, trial rules, Premium availability, team billing approach, AI provider, Plaid launch timing, and mobile V1 feature list. Once these are confirmed, we can provide a more accurate final quote and delivery timeline.

## Recommended Next Steps

1. Fix `www.monivoai.com` hosting/DNS immediately.
2. Confirm final production hosting plan for `monivo.ai`.
3. Configure production environment variables.
4. Run migrations on staging/production database.
5. Configure Stripe live products/prices/webhooks.
6. Configure PayPal live products/plans/webhooks if PayPal is included.
7. Complete browser QA for all core flows.
8. Remove or lock down demo-only admin behavior in production.
9. Finalize legal/support/subscription content.
10. Produce API/mobile handoff docs for iOS and Android teams.
11. Perform final launch smoke test.

## Estimated Remaining Work Categories

This is not a final quote, but the likely remaining categories are:

- Production deployment and environment setup
- Domain and SSL cleanup
- Payment live setup and verification
- Full frontend QA and bug fixing
- Admin live-data cleanup
- Legal/content finalization
- Mobile API documentation
- Security review and monitoring setup

## Final Audit Opinion

The codebase is significantly developed and has many major product features already present. It is not an empty or purely mock site. But it is not safe to promise a “full complete operating site with no bugs” until production configuration, live third-party integrations, domain repair, and end-to-end QA are completed.

Best positioning to the client:

MONIVO is in an advanced build stage with a working backend and many implemented features. The next phase should be treated as production hardening, live integration, QA, and launch preparation.
