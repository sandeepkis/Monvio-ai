# MONIVO API

NestJS + TypeScript REST API for MONIVO — a daily spending intelligence application.

## Stack

| Layer | Technology |
|-------|-----------|
| Framework | NestJS 11 + TypeScript |
| Database | PostgreSQL 16 via TypeORM |
| Cache / Queues | Redis 7 + Bull |
| Auth | JWT (httpOnly cookies) + bcrypt |
| Bank sync | Plaid Transactions API |
| Email | AWS SES via Bull queue |
| Encryption | AWS KMS (Plaid access tokens) |
| Observability | OpenTelemetry (traces + metrics) |
| Infrastructure | AWS ECS Fargate + Terraform |

## Quick start (local)

```bash
# 1. Clone and install
git clone https://github.com/your-org/monivo-api
cd monivo-api && npm install

# 2. Configure environment
cp .env.example .env
# Edit .env — at minimum set DB_PASSWORD, JWT_SECRET, JWT_REFRESH_SECRET

# 3. Start the stack (API + Postgres + Redis)
docker-compose up

# 4. (Optional) Seed the demo account
npm run seed:demo

# Swagger UI available at:
# http://localhost:3000/api/v1/docs
```

## Project structure

```
src/
├── config/                  # All env config namespaces + Joi validation schema
├── common/
│   ├── decorators/          # @Public(), @CurrentUser()
│   ├── filters/             # Global exception filter
│   ├── guards/              # JwtAuthGuard (applied globally)
│   ├── interceptors/        # Response transform { data, meta }
│   └── middleware/          # RequestIdMiddleware (X-Request-Id header)
├── database/
│   ├── migrations/          # TypeORM migration files
│   └── seeds/               # Demo account seed script
├── modules/
│   ├── auth/                # signup, signin, refresh, signout, /me
│   ├── users/               # User entity
│   ├── entries/             # Spending log CRUD
│   ├── budget/              # Budget category management + autopilot
│   ├── income/              # Income configuration
│   ├── streak/              # Daily logging streak
│   ├── goals/               # Life savings goals
│   ├── reports/             # SQL aggregation — monthly, daily, benchmarks
│   ├── plaid/               # Bank connection, token exchange, transaction sync
│   ├── notifications/       # SES email via Bull queue
│   └── health/              # /health/live + /health/ready for ECS probes
├── otel.ts                  # OpenTelemetry bootstrap (imported first in main.ts)
├── app.module.ts            # Root module
└── main.ts                  # Bootstrap
```

## API endpoints

All routes are prefixed with `/api/v1`. All routes except those marked `@Public()` require a valid access token cookie.

## Frontend routes

Static frontend pages are served from `public/`.

```
GET /                    Main MONIVO landing/app shell
GET /checkout/           Subscription checkout page
GET /admin/              Admin dashboard demo/login page
GET /teams.html          Teams marketing/admin portal preview
```

Payment checkout is wired for Stripe Elements. Set these environment variables before taking live payments:

```
STRIPE_PUBLISHABLE_KEY=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_WEBHOOK_ENDPOINT_ID=
STRIPE_PRICE_PRO_MONTHLY=
STRIPE_PRICE_PRO_ANNUAL=
STRIPE_PRICE_PREMIUM_MONTHLY=
STRIPE_PRICE_PREMIUM_ANNUAL=
```

For local Stripe test mode, add `pk_test_*` and `sk_test_*` keys to `.env.dev`,
then run:

```bash
npm run stripe:setup:dev
```

That creates/reuses individual and team test products and recurring prices in
Stripe, then fills the corresponding `STRIPE_PRICE_*` IDs in `.env.dev`.
For teams, annual prices charge twelve times the per-seat monthly equivalent.
Test card checkout on `http://localhost:3000/checkout/` with `4242 4242 4242 4242`,
any future expiry such as `12/34`, and any 3-digit CVC such as `123`.

Team purchase flow: submit a demo request on `/teams.html`, create and verify a
MONIVO user with the same admin email, then sign in to the Team Admin portal.
Choose a plan and seat count (minimum one) under Billing. Stripe Checkout uses
the logged-in admin email and selected quantity; a verified Stripe webhook marks
the team active. Local development has TypeORM schema sync enabled, so it adds
the billing columns when the dev server starts. Migration-managed databases
should apply the Team Stripe billing migration after their migration history
has been baselined.

PayPal sandbox/live credentials can be configured with:

```
PAYPAL_ENV=sandbox
PAYPAL_CLIENT_ID=
PAYPAL_CLIENT_SECRET=
PAYPAL_WEBHOOK_ID=
PAYPAL_PRODUCT_ID=
PAYPAL_PLAN_PRO_MONTHLY=
PAYPAL_PLAN_PRO_ANNUAL=
PAYPAL_PLAN_PREMIUM_MONTHLY=
PAYPAL_PLAN_PREMIUM_ANNUAL=
```

For local PayPal sandbox mode, add `PAYPAL_CLIENT_ID` and
`PAYPAL_CLIENT_SECRET` from a PayPal sandbox REST app, keep
`PAYPAL_ENV=sandbox`, then run:

```bash
npm run paypal:setup:dev
```

That creates/reuses one sandbox Product and four recurring Billing Plans, then
fills `PAYPAL_PRODUCT_ID` plus the four `PAYPAL_PLAN_*` IDs in `.env.dev` and
`.env`. PayPal checkout must use a sandbox personal buyer account, not your
real PayPal login.

Never commit `.env` files. If a key has ever been committed or shared, rotate it in
Stripe or PayPal before using the application.

Admin API access is protected by normal user auth plus `ADMIN_EMAILS`, a comma-separated allowlist:

```
ADMIN_EMAILS=owner@monivo.ai,admin@monivo.ai
```

```
POST   /auth/signup              Create account
POST   /auth/signin              Sign in
POST   /auth/refresh             Rotate tokens (uses refresh cookie)
POST   /auth/signout             Invalidate session
GET    /auth/me                  Current user

GET    /income                   Get income config
PUT    /income                   Update income

GET    /budget                   All budget categories
PATCH  /budget/categories/:catId Update a category
PATCH  /budget/categories        Bulk update
POST   /budget/categories        Add custom category
DELETE /budget/categories/:id    Delete custom category
POST   /budget/autopilot         Apply aggressive/balanced/free mode

GET    /entries?from=&to=        All entries (filterable)
GET    /entries/today            Today's entries
POST   /entries                  Log a new entry
DELETE /entries/:id              Delete an entry

GET    /streak                   Current streak

GET    /goals                    All goals
POST   /goals                    Create goal
PATCH  /goals/:id                Update saved amount
DELETE /goals/:id                Delete goal

GET    /reports/summary          Current month breakdown
GET    /reports/monthly?months=6 Last N months totals
GET    /reports/daily?from=&to=  Daily totals for range
GET    /reports/benchmarks       Your spend vs peer averages

POST   /plaid/link-token         Create Plaid Link token
POST   /plaid/exchange-token     Exchange public token
POST   /plaid/sync/:itemId       Manual transaction sync
GET    /plaid/items              Connected banks
DELETE /plaid/items/:id          Disconnect bank

POST   /plaid/webhook            Plaid webhook (public)

GET    /payments/config          Public Stripe checkout config
POST   /payments/subscriptions   Create Stripe subscription payment intent
POST   /payments/paypal/subscriptions/confirm
                                 Verify approved PayPal subscription
POST   /payments/webhook         Stripe webhook (public, signature verified)

GET    /admin/summary            Admin dashboard metrics
GET    /admin/users              Recent users
GET    /admin/subscriptions      Recent subscriptions

GET    /health/live              ECS liveness probe
GET    /health/ready             ECS readiness probe (checks DB + Redis)
```

## Database migrations

```bash
# Run all pending migrations
npm run migration:run

# Revert last migration
npm run migration:revert

# Generate migration from entity changes
npm run migration:generate -- src/database/migrations/MyMigrationName
```

## Testing

```bash
# Unit tests (no DB required)
npm test

# All tests with coverage
npm run test:cov

# Watch mode
npm run test:watch
```

## Production deployment

Use the detailed [deployment runbook](DEPLOYMENT_RUNBOOK.md) for a start-to-finish AWS or GoDaddy VPS launch, including DNS, secrets, first deploy, health checks, backups, and rollback.

The repository supports AWS ECS/Fargate and a single VPS with Docker Compose. Neither path deploys automatically from a Git push. Review and supply production secrets before provisioning infrastructure. Do not use the demo `docker-compose.yml` for production; it contains local-only credentials and a demo seed service.

### AWS ECS/Fargate

The Terraform stack creates a VPC, ALB, ECS service, encrypted RDS, an authenticated Redis replication group with TLS and at-rest encryption, KMS, ECR, Secrets Manager, and CloudWatch logs. Redis accepts connections only from the API task security group. First create the S3 state bucket and DynamoDB lock table named in `infra/main.tf`, request/validate an ACM certificate in the same AWS region, and create/verify an SES sender identity. Copy `infra/production.auto.tfvars.example` to `infra/production.auto.tfvars`, fill it with unique secrets and production endpoints, then run:

```bash
cd infra
terraform init
terraform validate

# Provision ECR first so the initial image exists before ECS starts.
terraform apply -target=aws_ecr_repository.api
ECR_URL=$(terraform output -raw ecr_url)
AWS_REGION=$(terraform output -raw aws_region)
aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$ECR_URL"
docker build --platform linux/amd64 --target production -t "$ECR_URL:latest" ..
docker push "$ECR_URL:latest"

# Provision the remaining services, then run the migration/deploy job.
terraform apply
./deploy.sh
```

The `app_secrets` map is written to Secrets Manager and injected into ECS. Add the Stripe and PayPal values under the exact environment variable names shown in `.env.example`; use the live values for `PAYMENT_ENVIRONMENT=live`. Keep test credentials only under `TEST_*` keys if the admin will switch environments. Terraform state contains secret values, so the S3 bucket must be private and encrypted and access limited to deployment operators.

`./deploy.sh` pushes the built image, runs a one-off ECS task for database migrations, and only then forces the service rollout. If migrations fail, the existing service is left running. Point the domain at the ALB DNS name from `terraform output alb_dns` only after the first deploy completes. AWS email uses SES; make sure the sender identity and production sending access are approved. No CI/CD workflow is included, so image builds and ECS updates are manual until a pipeline is added.

### VPS with Docker Compose

Use `docker-compose.vps.yml`; it runs the API, PostgreSQL, password-protected Redis, and Caddy for automatic HTTPS. The proxy and data services use separate Docker networks, and PostgreSQL/Redis have no host-published ports or demo seed. Create DNS A/AAAA records for the server, open inbound TCP 80/443, then:

```bash
cp deploy/vps.env.example .env.production
# Edit .env.production: domain, unique passwords, JWT secrets, payment and email credentials.
docker compose --env-file .env.production -f docker-compose.vps.yml up -d --build
```

The API container applies migrations before starting. Configure database and volume backups, OS security updates, and monitoring before using real customer data. Use Stripe/PayPal live credentials only for real production; use test credentials with `PAYMENT_ENVIRONMENT=test` during checkout verification. Do not commit `.env.production`.

For a public VPS, configure the host firewall to allow only SSH from your administration IP plus TCP 80/443 for web traffic. Do not open 3000, 5432, or 6379. Use unique generated DB, Redis, and JWT secrets; enable automatic security updates and review authentication logs. This reduces exposure but cannot guarantee a server is attack-proof.

### Pre-deploy checks

- Build with `npm ci && npm run build`; container installs must run dependency scripts because native modules such as bcrypt require them.
- Keep `DB_SYNC=false`; apply migrations and verify `/health/ready` returns healthy.
- Configure verified email delivery (SES on AWS, or SMTP/SendGrid on VPS), payment webhooks, public URLs, and backup/restore procedures.
- Run the unit suite with `npm test -- --runInBand`. Live payment and email flows need provider sandbox accounts and a designated recipient; never verify them by charging or mailing arbitrary addresses.

## Architecture decisions

**httpOnly cookies over localStorage** — access tokens cannot be read by JavaScript, protecting against XSS. The 15-minute access token + 30-day refresh token pattern gives security without forcing frequent logins.

**KMS-encrypted Plaid tokens** — Plaid access tokens are encrypted with AWS KMS before storage. Even if the database is compromised, access tokens cannot be used without the KMS key.

**Bull queue for email** — SES sends are queued and retried on failure. The API never blocks on email delivery. Weekly report jobs are dispatched by a separate scheduler (to be added).

**Server-side report aggregation** — all monthly totals, category breakdowns, and benchmark comparisons run as parameterised SQL queries. This keeps the frontend simple and fast regardless of how many years of data a user accumulates.

**Incremental Plaid sync via cursor** — each sync picks up exactly where the last one left off. Plaid webhooks trigger syncs automatically when new transactions arrive.
