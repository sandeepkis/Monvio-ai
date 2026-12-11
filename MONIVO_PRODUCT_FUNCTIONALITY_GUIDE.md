# MONIVO Product Functionality Guide

This document explains what MONIVO does, how each feature works, how financial calculations are made, and how the same backend supports web, Android, and iOS.

Related technical docs:

- `PROJECT_FLOW.md`: high-level product and route flow.
- `MOBILE_API_CONTRACT.md`: mobile API response contract.
- `TEST_ACCOUNTS.md`: seeded accounts for QA.

## Product Idea

MONIVO is a personal finance clarity app. The main promise is simple:

> Every day, the user should know one clear number: how much they can safely spend today.

The product does this by combining:

- Monthly income.
- Fixed expenses.
- Variable spending budget.
- Financial goals like savings and investments.
- Actual logged spending.
- Subscription/feature access.
- Optional premium modules like receipt logging, bill calendar, couples mode, and AI recommendations.

The app is designed so web and mobile can use the same backend routes, same JSON response format, same auth model, and same feature permissions.

## Main Users And Roles

MONIVO currently has these user types:

- Normal user: uses the main finance app, logs spending, sees dashboard, budget, reports, goals, and subscription.
- Paid user: has plan-based access to premium modules.
- Couples user: can create or join a shared household.
- Team admin: manages a company/team dashboard, seats, invites, employees, and adoption.
- Team member: accepts team invite and uses the app; streak data can feed team metrics.
- Platform admin: uses `/admin/` to manage users, subscriptions, teams, analytics, exports, and feature access.

## App Entry Points

- `/`: main MONIVO web app.
- `/checkout/`: subscription checkout.
- `/teams.html`: team marketing page and team dashboard.
- `/couples.html`: couples mode experience.
- `/ocr.html`: receipt logging.
- `/quiz.html`: personality quiz.
- `/bills.html`: bill calendar.
- `/true-cost.html`: true cost converter.
- `/afford-it.html`: can I afford it calculator.
- `/admin/`: platform admin dashboard.

## Standard Backend Response

All web and mobile clients should expect the same response wrapper.

Success:

```json
{
  "success": true,
  "data": {},
  "message": "Optional success message",
  "meta": {
    "timestamp": "2026-08-05T00:00:00.000Z",
    "requestId": "client-or-server-request-id"
  }
}
```

Error:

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

Client rule:

- Branch on `success`.
- Show `error.message` first for user-facing errors.
- Fallback to top-level `message`.
- Send `X-Request-Id` from web/mobile when possible for debugging.

## Auth Flow

Signup route:

```http
POST /api/v1/auth/signup
```

On signup, backend creates:

- User record.
- 7-day trial end date.
- Income row.
- Default budget categories.
- Empty streak row.
- Email verification code.
- Access token and refresh token.

In non-production, verification code is `12345`.

Signin route:

```http
POST /api/v1/auth/signin
```

Admin signin route:

```http
POST /api/v1/auth/admin/signin
```

Admin access is allowed only when the user's email is present in `ADMIN_EMAILS`.

Mobile token handling:

- Android should store tokens in Keystore.
- iOS should store tokens in Keychain.
- Send `Authorization: Bearer <accessToken>`.
- Refresh using refresh token when access token expires.

Web can continue using its existing browser storage/cookie/session behavior.

## App Bootstrap

The app should load this after login:

```http
GET /api/v1/app/bootstrap
```

It returns the current user's starting state:

- User.
- Income.
- Budget.
- Streak.
- Goals.
- Recent entries.
- Current subscription.
- Entitlements.

This is the best route for mobile apps to hydrate the home screen in one call.

## Subscription And Feature Access

Feature gates are handled by backend entitlements, not by only hiding buttons in UI.

Plans:

- `free`
- `trial`
- `pro`
- `premium`
- `enterprise`

Trial includes core app features:

- `core_app`
- `income`
- `budget`
- `entries`
- `streak`
- `goals`
- `reports`

Pro includes:

- Core trial features.
- `ai_recommendations`
- `subscription_detector`
- `bill_calendar`
- `receipt_ocr`
- `true_cost_full`

Premium includes:

- Pro features.
- `bank_sync`
- `couples_household`

Enterprise includes all configured paid features.

Important behavior:

- New signup gets trial access, but paid modules are not automatically unlocked.
- Paid feature APIs return access errors when the user's entitlement does not allow the feature.
- Admin can update plan/features and user subscription state.
- Frontend should show upgrade messaging when backend returns a feature access error.

Entitlement route:

```http
GET /api/v1/payments/entitlements
```

Payment routes:

- `GET /api/v1/payments/config`
- `GET /api/v1/payments/features`
- `POST /api/v1/payments/subscriptions`
- `POST /api/v1/payments/subscriptions/confirm`
- `POST /api/v1/payments/paypal/subscriptions/confirm`
- `GET /api/v1/payments/subscription`
- `POST /api/v1/payments/portal`
- `POST /api/v1/payments/cancel`

Billing portal UX:

- Manage billing opens in a new tab.
- Original MONIVO tab stays open so user can return after Stripe billing management.

## Financial Setup

### Income

Income stores:

- Salary.
- Side income.
- Passive income.
- Savings goal.
- Investment goal.

Total monthly income:

```text
totalIncome = salary + side + passive
```

On signup:

```text
savingsGoal = income * 10%
investGoal = income * 5%
```

### Default Budget

Default budget uses income. If income is missing, it uses `4000` as fallback.

Fixed categories:

- Rent / mortgage: 30% of income.
- Utilities: 5%.
- Insurance: 4%.
- Car payment: 0.
- Phone bill: 80.
- Subscriptions: 60.
- Bank fees / loans: 0.

Variable categories:

- Groceries: 12%.
- Dining and coffee: 7%.
- Gas / fuel: 4%.
- Transport: 3%.
- Health and medical: 3%.
- Shopping: 5%.
- Entertainment: 4%.
- Personal care: 2%.

Financial categories:

- Savings: 10%.
- Investments: 5%.
- Debt paydown: 0.

Budget groups:

- Fixed: regular monthly obligations.
- Variable: daily flexible spending.
- Financial: savings, investing, debt paydown.

Autopilot modes apply to variable budgets:

- Aggressive: variable budgets become 80% of base amount.
- Balanced: variable budgets remain 100%.
- Free: variable budgets become 115%.

## Safe-To-Spend Calculation

MONIVO uses safe-to-spend as the user's daily decision number.

On the web daily log and today screen:

```text
variableMonthly = sum(all variable budget categories)
variableDaily = variableMonthly / daysInCurrentMonth
todayVariableSpent = sum(today spending in variable categories)
safeToSpendToday = max(0, variableDaily - todayVariableSpent)
```

The label changes by status:

- If safe amount is positive: "safe to spend today".
- If today's variable spending reaches the limit: "over today's variable budget".
- If safe amount is under 20% of daily variable budget: warning color.
- If safe amount is zero: danger color.

AI recommendations use a monthly remaining version:

```text
variableSpentThisMonth = sum(current month variable entries)
remainingVariableBudget = max(variableMonthly - variableSpentThisMonth, 0)
remainingDays = daysInMonth - dayOfMonth + 1
safeToSpendDaily = remainingVariableBudget / remainingDays
```

This gives AI a more realistic month-end projection while the main daily log gives an immediate "today" number.

## Spending Entries

Manual spending log route:

```http
POST /api/v1/entries
```

Each entry stores:

- Amount.
- Category.
- Note.
- Entry date.
- Entry timestamp.
- User ID.

Entries are returned newest first with pagination cursor support.

When an entry is created:

- Backend saves it.
- Backend updates streak.
- If the user is an active team member, team member streak is also updated.
- Frontend recalculates safe-to-spend and shows a toast.

Toast behavior:

- Success and warning messages appear in the top-right.
- Spending close to the daily budget shows warning.
- Overspending shows danger.
- Save failure rolls back optimistic entry and shows an error.

## Streak Calculation

Streak tracks consistent daily logging.

Rules:

- First log: streak becomes 1.
- Same day log: no streak change.
- Logged yesterday and logs today: streak increments by 1.
- Missed one day and grace was not used: streak increments and `graceUsed = true`.
- Larger gap: streak resets to 1 and grace resets.

## Money Health Score

The frontend health score is a directional clarity score, not a credit score.

Base:

```text
score = 50
```

Savings rate adds up to 25 points:

```text
savingsRate = financialMonthlyBudget / totalIncome
points = min(savingsRate * 200, 25)
```

Budget adherence adds up to 20 points after day 3 when spending exists:

```text
expectedSpend = totalMonthlyBudget * (currentDay / daysInMonth)
ratio = monthToDateSpent / expectedSpend
```

Points:

- Ratio <= 1.0: +20.
- Ratio <= 1.1: +12.
- Ratio <= 1.2: +5.
- Above 1.2: +0.

Streak adds up to 5 points:

```text
points = min(streakDays, 5)
```

Final score is clamped from 0 to 100.

The UI only shows the numeric score after at least 3 entries, so new users are guided to log more data first.

## Reports

Reports summarize real user entries and budgets.

Backend report functions include:

- Monthly summary by category.
- Current month breakdown.
- Daily totals.
- Peer benchmarks.
- Weekly summary.

Current month breakdown:

```text
totalIncome = salary + side + passive
variableMonthly = sum(variable budget categories)
dailyAllowance = variableMonthly / daysInMonth
```

Weekly budget:

```text
weekBudget = (variableMonthly / 30) * 7
difference = totalSpentThisWeek - weekBudget
savingsOpportunity = max(0, difference) * 0.5
```

Benchmarks compare categories against static peer averages:

- Dining: 320.
- Groceries: 280.
- Transport: 180.
- Shopping: 240.
- Fun: 150.
- Health: 90.

Category is marked over benchmark when:

```text
userCategorySpend >= peerAverage * 1.1
```

## Goals

Goals allow users to track planned outcomes.

Supported goal types:

- Emergency.
- Vacation.
- House.
- Debt.
- Invest.
- Other.

Each goal stores:

- Name.
- Target amount.
- Saved amount.
- Type.

Progress:

```text
progressPercent = saved / target * 100
remaining = max(target - saved, 0)
```

## AI Recommendations

AI route requires `ai_recommendations` entitlement.

Backend builds context from:

- Income.
- Budget.
- Last 30 days of entries.
- Current month entries.
- Goals.
- Streak.
- Top spending categories.
- Highest spend day.
- Remaining variable budget.
- Safe-to-spend daily estimate.
- Savings rate.

If Anthropic is configured, AI returns personalized recommendations.

If `ANTHROPIC_API_KEY` is missing or AI output is malformed, backend returns calculated fallback recommendations. This keeps the product usable in dev, staging, and degraded production states.

AI rule:

- Use only provided user context.
- Do not invent balances, debts, or transactions.
- Keep responses specific and shame-free.

## True Cost Converter

Route:

```http
POST /api/v1/true-cost/calculate
```

Purpose:

Shows the real cost of a purchase in work time, daily budget percentage, future value, and habit cost.

Constants:

```text
monthlyWorkWeeks = 4.33
defaultWeeklyHours = 40
investmentReturn = 7%
```

Formulas:

```text
hourlyRate = monthlyIncome / (weeklyWorkHours * 4.33)
workMinutes = amount / hourlyRate * 60
incomeDays = amount / (monthlyIncome / 30.44)
percentOfDailyBudget = amount / dailyBudget * 100
investedTenYearValue = amount * (1.07 ^ 10)
habitMonthly = amount * 30
habitTenYearValue = future value of yearly habit spend for 10 years at 7%
todayBudgetPercent = todayVariableTotal / dailyBudget * 100
```

Status:

- `ok`: today budget percent <= 80%.
- `warn`: today budget percent > 80%.
- `bad`: today budget percent > 100%.

Insight examples:

- Small spend: keep logging to see pattern.
- Habit spend: show monthly and 10-year effect.
- Fixed cost: explain it affects monthly planning, not daily variable budget.
- Savings: show future value at 7%.

## Can I Afford It

Route:

```http
POST /api/v1/afford-it/calculate
```

Purpose:

Gives a yes/stretch/no verdict for a planned purchase.

Daily budget can be supplied by client. If missing:

```text
dailyBudget = max(1, (monthlyIncome - monthlyBills - monthlySavings) / daysLeft)
```

Other formulas:

```text
hourlyRate = monthlyIncome / (weeklyWorkHours * 4.33)
workHours = amount / hourlyRate
incomeDays = amount / (monthlyIncome / 30.44)
percentOfDailyBudget = amount / dailyBudget * 100
investedTenYearValue = amount * (1.07 ^ 10)
saveDaysAtThirtyPercent = ceil(amount / max(1, dailyBudget * 0.3))
saveMonthsAtTenPercent = ceil(amount / max(1, monthlyIncome * 0.1))
```

Verdict:

- `yes`: percent <= 50 and work hours <= 2.
- `yes`: percent <= 100, but it uses the day's budget.
- `stretch`: percent <= 300.
- `no`: percent > 300.

## Bill Calendar

Routes:

- `POST /api/v1/bill-calendar/analyze`
- `GET /api/v1/bill-calendar/bills`
- `POST /api/v1/bill-calendar/bills`
- `PATCH /api/v1/bill-calendar/bills/:id`
- `DELETE /api/v1/bill-calendar/bills/:id`

Saved bill CRUD requires `bill_calendar` entitlement.

Analyze can calculate:

- Total bill amount.
- Unpaid bill amount.
- Bill count.
- Percentage of income used by fixed bills.
- Upcoming unpaid bills.
- Danger-day clusters.

Cluster logic:

- Backend scans day 1 to 31.
- A 3-day window is checked: `day` through `day + 2`.
- If 2 bills fall in the window, severity is `amber`.
- If 3 or more bills fall in the window, severity is `red`.
- Duplicate clusters are removed.

Income pressure:

```text
incomePercent = totalBills / monthlyIncome * 100
```

Insight:

- If bills use more than 60% of income, warn user to review subscriptions and due dates.
- If clusters exist, suggest moving one due date to smooth cash flow.
- If all bills are paid, show paid confirmation.
- Otherwise show unpaid total.

## Receipt Logging

Routes:

- `POST /api/v1/receipt-logging/preview`
- `POST /api/v1/receipt-logging/upload`
- `POST /api/v1/receipt-logging/commit`

Receipt OCR requires `receipt_ocr` entitlement for authenticated saved usage.

Supported upload image types:

- JPEG.
- PNG.
- WEBP.
- HEIC.
- HEIF.

Privacy behavior:

- Uploaded image is validated.
- Image bytes are not retained.
- Response includes `imageRetained: false` or `retained: false`.

If OCR provider is not configured:

- Upload still works.
- Backend returns demo/fallback parsed items.
- Message explains that OCR provider is not configured.

Text parsing:

- Raw receipt text is split by line.
- Lines ending in a price are parsed as items.
- Summary lines like subtotal, total, tax, tip, cash, card, payment are ignored.

Category detection:

- Coffee, latte, espresso, tea: `coffee`.
- Restaurant, burger, pizza, taco, dinner, lunch: `dining`.
- Vitamin, pharmacy, medicine, health: `health`.
- Shirt, shoe, jeans, bag: `shopping`.
- Soap, detergent, paper, cleaner: `household`.
- Default: `groceries`.

Commit behavior:

- Only checked items are logged.
- Each checked item becomes a normal spending entry.
- Notes include merchant, item name, and optional note.
- Streak and team member streak update through the normal entry flow.

## Personality Quiz

Route:

```http
POST /api/v1/personality-quiz/score
```

The quiz counts answers into four types:

- `planner`
- `splurger`
- `avoider`
- `balancer`

Highest count wins. Tie priority:

```text
planner > splurger > avoider > balancer
```

Each result returns:

- Type.
- Score counts.
- Name.
- Description.
- Traits.
- Suggested budget split.

Budget splits:

- Planner: fixed 35%, variable 30%, savings 25%, buffer 10%.
- Splurger: fixed 35%, variable 40%, savings 10%, buffer 15%.
- Avoider: fixed 35%, variable 40%, savings 15%, buffer 10%.
- Balancer: fixed 35%, variable 30%, savings 20%, buffer 15%.

## Couples Mode

Routes:

- `GET /api/v1/couples/demo`
- `POST /api/v1/couples/demo/invite`
- `POST /api/v1/couples/demo/entries`
- `POST /api/v1/couples/households`
- `GET /api/v1/couples/current`
- `POST /api/v1/couples/:id/invites`
- `POST /api/v1/couples/invites/accept`
- `POST /api/v1/couples/:id/merge`
- `GET /api/v1/couples/:id`
- `POST /api/v1/couples/:id/entries`
- `PATCH /api/v1/couples/:id/settings`
- `POST /api/v1/couples/:id/leave`
- `DELETE /api/v1/couples/:id/members/:memberId`

Authenticated household routes require `couples_household` entitlement.

Couples mode lets two users share one household daily budget while keeping private personal data separate.

Household stores:

- Name.
- Owner user ID.
- Daily budget.
- Merge strategy.
- Settings.
- Status.

Member stores:

- User ID when joined.
- Email.
- Name.
- Initials.
- Role: owner or partner.
- Status: active, invited, removed, or left.
- Spent today.

Invite flow:

- Owner creates invite by email.
- Backend creates a token valid for 7 days.
- Invited partner must sign in with the same email.
- Accept route rejects mismatched email.
- Accepted partner becomes an active household member.

Shared safe-to-spend:

```text
totalSpentToday = sum(today household entries)
safeToSpend = max(0, householdDailyBudget - totalSpentToday)
```

Household health score:

```text
usage = totalSpentToday / dailyBudget
score = 100 - max(0, usage - 0.55) * 70 + min(activeMemberCount, 2) * 3
finalScore = clamp(score, 40, 99)
```

Merge strategy currently sets daily budget:

- Owner: 210.
- Partner: 250.
- Combined: 230.

## Teams Dashboard

Routes include:

- `POST /api/v1/teams/leads`
- `GET /api/v1/teams/accounts`
- `GET /api/v1/teams/portal`
- `GET /api/v1/teams/admin/portal`
- Invite, bulk invite, resend invite, cancel invite, remove member, update seats, update settings.
- `POST /api/v1/teams/invites/accept`

Team marketing page is public. Team dashboard requires team admin access when the user actually signs in and opens the dashboard.

Team lead creation:

- Team size range determines seats.
- Plan is selected from seat count.
- Status starts as `lead`.
- Sender name and notes are created.

Seat ranges:

- Includes 500: 500 seats.
- Includes 100: 100 seats.
- Includes 25: 25 seats.
- Otherwise: 5 seats.

Plan selection:

- 100 or more seats: enterprise.
- 25 or more seats: growth.
- Otherwise: starter.

Price per seat:

- Enterprise annual: 700 cents.
- Enterprise monthly: 900 cents.
- Growth annual: 700 cents.
- Growth monthly: 1000 cents.
- Starter annual: 800 cents.
- Starter monthly: 1200 cents.

Team monthly amount:

```text
monthlyAmount = pricePerSeatCents * seatCount / 100
```

Team portal metrics:

```text
activeEmployees = count(active members)
pendingInvites = count(pending members)
usedSeats = count(all non-inactive members)
remainingSeats = max(seatCount - usedSeats, 0)
weeklyActiveRate = active members with streak > 0 / active members * 100
avgStreak = average active member streak days
adoptionRate = active members / seatCount * 100
```

Invite rules:

- Cannot invite if active plus pending seats reach seat count.
- Bulk invite removes duplicate emails.
- Pending invite expires after 7 days.
- Accepting a team invite requires a user account with the same email.
- When a team member logs spending in main app, team member streak updates.

## Admin Dashboard

Admin route:

```text
/admin/
```

Admin APIs include:

- Users.
- User entitlements.
- Subscriptions.
- Teams.
- Team portal.
- Team account update.
- Subscription update.
- User subscription create/update.
- Analytics.
- Events.
- CSV exports.

Admin summary includes:

- Total users.
- Active users.
- Trial users.
- Active subscriptions.
- Incomplete subscriptions.
- Team accounts.
- Active team accounts.
- Team seats sold.
- Team seats used.
- Team MRR.
- Subscription mix.

Team MRR:

```text
teamMrr = sum(active team monthlyAmount)
```

Admin can verify whether:

- User has correct plan.
- Feature entitlements are correct.
- Team has correct seats.
- Pending and active members are correct.
- Team admin email matches login email.

## Mobile App Guidance

Android and iOS should not build separate backend logic. They should call the same `/api/v1` routes.

Recommended mobile app startup:

1. Sign in or refresh token.
2. Call `/app/bootstrap`.
3. Cache user, income, budget, entries, subscription, and entitlements.
4. Render tabs based on entitlements.
5. For any action, trust backend errors over local UI assumptions.

Recommended mobile error handling:

- `401`: token expired or invalid, refresh or sign in again.
- `403`: user lacks role/access, show access required.
- `402` or feature access error: show upgrade prompt.
- `400`: show validation message.
- `404`: show not found or stale data state.
- `5xx`: show retry message and attach request ID in support/debug report.

Recommended mobile form handling:

- Send numbers as numbers, not formatted strings.
- Use ISO date string `YYYY-MM-DD` for entry dates.
- Use multipart only for receipt image upload.
- Use JSON for all other APIs.

## Production QA Checklist

Use this checklist before launch.

Auth:

- Signup creates user, income, budget, streak, trial, and verification code.
- Login works with correct password.
- Wrong password returns clean error.
- Verify email works.
- Refresh token works.
- Logout clears session.

Subscription:

- New user trial has core features only.
- Pro unlocks AI, bill calendar, receipt OCR, true cost full.
- Premium unlocks bank sync and couples mode.
- Manage billing opens new tab.
- Cancel subscription updates status.
- Admin can update user subscription.

Core finance:

- Income update recalculates displayed totals.
- Budget categories create/update correctly.
- Autopilot updates variable categories from base amount.
- Manual spending saves backend entry.
- Safe-to-spend changes immediately after logging.
- Streak increments correctly.
- Reports use real entries.
- Goals create/update/delete correctly.

Premium modules:

- Receipt text preview parses items.
- Receipt image upload validates file and does not retain image.
- Receipt commit creates entries.
- Bill calendar CRUD is blocked for trial and allowed for pro/premium.
- Bill calendar danger zones calculate correctly.
- True Cost returns work time, percent of daily budget, habit cost, future value.
- Can I Afford It returns yes/stretch/no correctly.
- Personality Quiz result navigates and saves cleanly.
- Couples create/invite/accept/entry/settings/leave/remove all work.

Teams:

- Team lead creates account.
- Admin can activate/update team.
- Team admin can sign in when email matches team admin email.
- Seats cannot go below used count.
- Invite is blocked when seats are full.
- Bulk invite deduplicates emails.
- Pending user can accept invite after signup with same email.
- Team member spending updates streak.
- Admin dashboard shows team data correctly.

UI:

- Toasts appear top-right and do not cover primary controls.
- Bottom navigation buttons are visible on mobile.
- Horizontal chips/buttons do not clip.
- Bill calendar content scrolls above bottom nav.
- Coming-soon modal only appears for unfinished features, not live feature routes.
- Back buttons and dashboard links navigate correctly.
- Mobile, tablet, desktop layouts do not overlap text or buttons.

## Test Accounts

Seed command:

```bash
npm run seed:product
```

Admin:

- URL: `/admin/`
- Email: `admin@monivo.test`
- Password: `MonivoAdmin123!`

Normal premium user:

- URL: `/`
- Email: `sam.user@monivo.test`
- Password: `MonivoUser123!`

Team admin:

- URL: `/teams.html`
- Email: `team.admin@monivo.test`
- Password: `TeamAdmin123!`
- Team: `Nimbus Finance Group`
- Seats: `7`

Active team members:

- `maya.member@monivo.test`
- `ravi.member@monivo.test`
- Password: `TeamMember123!`

Pending team invites:

- `pending.one@monivo.test`
- `pending.two@monivo.test`

## Current Product Summary

MONIVO is built around financial clarity:

- It turns monthly income and budgets into today's safe spending number.
- It turns spending logs into habits, streaks, reports, and recommendations.
- It turns purchases into true cost and affordability decisions.
- It turns bills into calendar pressure and danger-zone alerts.
- It turns receipts into categorized entries.
- It turns couples spending into shared household clarity.
- It turns teams into employee adoption, seats, and financial wellness metrics.
- It gives admin a single place to verify users, subscriptions, teams, and feature access.

The backend is already structured as a shared product API for web and mobile. The most important rule for future developers is: keep calculations and permissions in backend services, return consistent JSON envelopes, and let every client consume the same source of truth.
