# MONIVO — Installation & Setup Guide

## Requirements

| Requirement | Version | Notes |
|---|---|---|
| Node.js | ≥ 18 | For building and running |
| PostgreSQL | ≥ 14 | Primary database |
| Redis | ≥ 6 | Background job queue |
| npm | ≥ 9 | Package manager |

---

## Option A: Docker (easiest — everything included)

```bash
# 1. Clone / unzip the project
cd monivo-final

# 2. Start everything (PostgreSQL + Redis + App)
docker-compose up

# 3. Open browser
open http://localhost:3000
```

First run takes ~45 seconds while NestJS compiles TypeScript.
A demo account with 6 months of sample data is seeded automatically.

To reset all data: `docker-compose down -v && docker-compose up`

---

## Option B: Manual server install (VPS / bare metal)

### 1. Install system dependencies

```bash
# Ubuntu / Debian
sudo apt update
sudo apt install -y nodejs npm postgresql redis-server

# Or use nvm for Node.js version management
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
nvm install 20 && nvm use 20
```

### 2. Set up PostgreSQL

```bash
sudo -u postgres psql << SQL
  CREATE USER monivo WITH PASSWORD 'your_strong_password';
  CREATE DATABASE monivo OWNER monivo;
  GRANT ALL PRIVILEGES ON DATABASE monivo TO monivo;
SQL
```

### 3. Set up Redis

```bash
# Redis runs out of the box — start and enable it
sudo systemctl enable redis-server
sudo systemctl start redis-server
```

### 4. Configure environment

```bash
cp .env.example .env
nano .env   # Fill in DB_PASSWORD, JWT_SECRET, JWT_REFRESH_SECRET at minimum
```

**Required fields to change:**
- `DB_PASSWORD` — match what you set in step 2
- `JWT_SECRET` — at least 32 random characters
- `JWT_REFRESH_SECRET` — at least 32 different random characters
- `FRONTEND_URL` — your domain, e.g. `https://monivo.yourdomain.com`

### 5. Install dependencies

```bash
npm ci --ignore-scripts
```

### 6. Build TypeScript

```bash
npm run build
```

### 7. Run database migrations

```bash
npm run migration:run
```

Keep `DB_SYNC=false` in every deployed environment. Schema changes must go
through reviewed migrations.

### 8. Start the server

```bash
node dist/main.js
```

### 9. Keep it running (systemd)

```bash
sudo tee /etc/systemd/system/monivo.service << SERVICE
[Unit]
Description=MONIVO App
After=network.target postgresql.service redis.service

[Service]
Type=simple
User=www-data
WorkingDirectory=/var/www/monivo
EnvironmentFile=/var/www/monivo/.env
ExecStart=/usr/bin/node /var/www/monivo/dist/main.js
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
SERVICE

sudo systemctl daemon-reload
sudo systemctl enable monivo
sudo systemctl start monivo
```

### 10. nginx reverse proxy (HTTPS)

```nginx
server {
    listen 80;
    server_name yourdomain.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name yourdomain.com;

    ssl_certificate     /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;

    location / {
        proxy_pass         http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header   Host              $host;
        proxy_set_header   X-Real-IP         $remote_addr;
        proxy_set_header   X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header   X-Forwarded-Proto $scheme;
        proxy_set_header   Upgrade           $http_upgrade;
        proxy_set_header   Connection        keep-alive;
    }
}
```

Get SSL certificate: `sudo certbot --nginx -d yourdomain.com`

---

## Optional features

### AI recommendations (Anthropic Claude)
Add to `.env`:
```
ANTHROPIC_API_KEY=sk-ant-your-key-here
```
Get a key at https://console.anthropic.com

If this key is missing or the provider is unavailable, MONIVO still works:
AI Ask and Recommendations return calculated fallback responses from the
user's budget, income, entries, goals, and streak data.

Required access:
- The user plan or admin override must include `ai_recommendations`.
- Admin can manage plan feature access from `/admin/`.

### Email notifications (AWS SES)
Add to `.env`:
```
AWS_ACCESS_KEY_ID=your-key
AWS_SECRET_ACCESS_KEY=your-secret
SES_FROM_EMAIL=noreply@yourdomain.com
```
Without this, email features are silently disabled — the app works fine.

### Bank sync (Plaid)
Add to `.env`:
```
PLAID_CLIENT_ID=your-id
PLAID_SECRET=your-secret
PLAID_ENV=production
PLAID_WEBHOOK_URL=https://yourdomain.com/api/v1/plaid/webhook
```
Without this, the manual entry app works fully.

---

## What the frontend does (no login needed)

- **Try demo** — fully working demo mode, no account required, 5-minute timer
- **Get started free** — creates a real account stored in your database

## Mobile

The app is fully responsive and works on all screen sizes.
It behaves as a Progressive Web App — users can "Add to Home Screen" for a native-like experience.

---

## API reference

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/auth/signup` | Public | Create account |
| POST | `/api/v1/auth/signin` | Public | Sign in |
| POST | `/api/v1/auth/signout` | JWT | Sign out |
| POST | `/api/v1/auth/refresh` | Cookie | Rotate tokens |
| GET | `/api/v1/auth/me` | JWT | Current user |
| GET | `/api/v1/income` | JWT | Get income config |
| PUT | `/api/v1/income` | JWT | Update income |
| GET | `/api/v1/budget` | JWT | All budget categories |
| PATCH | `/api/v1/budget/categories/:catId` | JWT | Update category |
| POST | `/api/v1/budget/categories` | JWT | Add custom category |
| DELETE | `/api/v1/budget/categories/:id` | JWT | Remove category |
| POST | `/api/v1/budget/autopilot` | JWT | Apply budget mode |
| GET | `/api/v1/entries` | JWT | List entries |
| POST | `/api/v1/entries` | JWT | Log a spend |
| DELETE | `/api/v1/entries/:id` | JWT | Delete entry |
| GET | `/api/v1/streak` | JWT | Current streak |
| GET | `/api/v1/goals` | JWT | All goals |
| POST | `/api/v1/goals` | JWT | Create goal |
| PATCH | `/api/v1/goals/:id` | JWT | Update goal |
| DELETE | `/api/v1/goals/:id` | JWT | Delete goal |
| GET | `/api/v1/reports/summary` | JWT | Month summary |
| GET | `/api/v1/reports/monthly` | JWT | Monthly history |
| GET | `/api/v1/reports/daily` | JWT | Daily totals |
| GET | `/api/v1/reports/benchmarks` | JWT | Peer comparison |
| POST | `/api/v1/ai/ask` | JWT | Ask AI a question |
| POST | `/api/v1/ai/recommendations` | JWT | Get AI recs |
| GET | `/health/live` | Public | Liveness probe |
| GET | `/health/ready` | Public | Readiness probe |
| GET | `/api/v1/docs` | Public (dev) | Swagger UI |
