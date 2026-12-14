# MONIVO deployment runbook

This runbook is for deploying MONIVO tomorrow to either **AWS ECS/Fargate** or a **GoDaddy Linux VPS**. Follow one track from top to bottom. A GoDaddy shared/cPanel hosting plan is not a VPS and cannot run this Docker Compose stack; it needs SSH/admin access and Docker.

## Before the deployment window

Have these ready:

- A domain you control and a subdomain such as `app.example.com`.
- A private Git remote containing the exact MONIVO commit you intend to deploy. Commit and push the code first; deploy from that commit.
- Stripe and PayPal credentials for the environment you intend to test. Use test/sandbox first; never test a live checkout by making a real charge.
- A designated inbox you own for signup, OTP, subscription, and invoice email checks.
- A backup destination and a maintenance window. The first AWS infrastructure apply creates ongoing billable resources; set an AWS budget alert before applying.

Generate separate secrets locally with `openssl rand -hex 32`. Generate a different value for each database password, Redis password, JWT secret, and JWT refresh secret. Do not paste secrets into chat, Git, screenshots, or shared shell history.

---

## Track A — AWS ECS/Fargate

### A1. Prepare your AWS account and domain

1. Sign in to the AWS account that will own production. Enable MFA and use an AWS CLI profile/role with the deployment permissions; avoid root credentials and do not save access keys in the app `.env` file.
2. Set a cost budget/alert. This Terraform stack provisions ECS/Fargate, an Application Load Balancer, NAT, Multi-AZ RDS, authenticated ElastiCache, KMS, ECR, Secrets Manager, and CloudWatch logs.
3. Choose a region. The repo defaults to `us-east-1`. The ACM certificate and Terraform stack must use the same region.
4. Request a public ACM certificate for `app.example.com` using DNS validation. Add the ACM validation CNAME record in GoDaddy DNS and wait until ACM reports **Issued**. See [ACM DNS validation](https://docs.aws.amazon.com/acm/latest/userguide/dns-validation.html).
5. In Amazon SES, create and verify the sending domain identity. Publish the exact SES DKIM CNAME records in GoDaddy DNS. Request SES production access if emails must go to unverified customer addresses; SES sandbox accounts can only send to verified recipients or the mailbox simulator. See [SES domain identities](https://docs.aws.amazon.com/ses/latest/dg/verify-addresses-and-domains.html) and [SES production access](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html).
6. In GoDaddy DNS, leave existing website/email records alone. You will add the app CNAME only after the first successful deployment.

### A2. Create the Terraform state backend

`infra/main.tf` expects an S3 bucket named `monivo-terraform-state` and a DynamoDB lock table named `monivo-terraform-locks`, both in `us-east-1`. These must exist before `terraform init`. If the bucket name is already taken, change the backend bucket name in `infra/main.tf` first and use that exact name in the commands below.

With AWS CLI credentials already configured:

```bash
aws sts get-caller-identity
aws s3api create-bucket --bucket monivo-terraform-state --region us-east-1
aws s3api put-public-access-block \
  --bucket monivo-terraform-state \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-versioning \
  --bucket monivo-terraform-state \
  --versioning-configuration Status=Enabled
aws s3api put-bucket-encryption \
  --bucket monivo-terraform-state \
  --server-side-encryption-configuration '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
aws dynamodb create-table \
  --table-name monivo-terraform-locks \
  --attribute-definitions AttributeName=LockID,AttributeType=S \
  --key-schema AttributeName=LockID,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region us-east-1
aws dynamodb wait table-exists --table-name monivo-terraform-locks --region us-east-1
```

Keep this state bucket private. Terraform state contains infrastructure secrets even when variables are marked sensitive.

### A3. Fill the AWS production variables

From the repository root:

```bash
cp infra/production.auto.tfvars.example infra/production.auto.tfvars
```

Edit `infra/production.auto.tfvars` locally:

1. Set `frontend_url` to `https://app.example.com`.
2. Set `acm_certificate_arn` to the certificate ARN from step A1 and `ses_from_email` to the verified sender address.
3. Generate and set unique `db_password`, `redis_password`, `jwt_secret`, and `jwt_refresh_secret` values. The AWS Redis AUTH token must be 16–128 characters; `openssl rand -hex 32` produces an acceptable 64-character token.
4. Set `payment_environment = "test"` for the first verification pass. Fill matching Stripe test keys/price IDs and PayPal sandbox credentials/plan IDs in `app_secrets` using the `TEST_*` names from `.env.example`. Do not put live secret keys in a test deployment.
5. Fill the matching live provider values separately for the later production cutover. Use `LIVE_*` keys or the ordinary provider keys as described in `.env.example`. The provider price IDs must belong to the selected provider environment.
6. Set `ADMIN_EMAILS` and `ADMIN_NOTIFICATION_EMAIL` to the intended admin address. Add `ANTHROPIC_API_KEY` and Plaid credentials only if those integrations are enabled for launch.

The populated `.tfvars` file is ignored by Git. Keep it only on the trusted deployment machine and restrict access to Terraform state. Do not commit it.

### A4. Initialize Terraform and build the first image

Install Terraform 1.6+, AWS CLI, Docker, and Git on your deployment machine. Then:

```bash
cd infra
terraform init
terraform validate
terraform plan
```

Review the plan before approving it. Confirm the region, domain certificate, private database/cache, and expected costs. Provision ECR first so ECS has an image to pull:

```bash
terraform apply -target=aws_ecr_repository.api
ECR_URL="$(terraform output -raw ecr_url)"
AWS_REGION="$(terraform output -raw aws_region)"
aws ecr get-login-password --region "$AWS_REGION" \
  | docker login --username AWS --password-stdin "$ECR_URL"
docker build --platform linux/amd64 --target production -t "$ECR_URL:latest" ..
docker push "$ECR_URL:latest"
```

The ECS task definition targets x86-64 Linux, so keep `--platform linux/amd64`, including when building from an ARM laptop.

### A5. Create the stack, migrate, and deploy

```bash
terraform apply
./deploy.sh
```

`./deploy.sh` builds and pushes the image with a release tag and `latest`, runs database migrations in a one-off ECS task, and then rolls out the service. If the migration task fails, the script stops before updating the running service. Save the printed ECR release tag with the deployment notes.

Do not direct customer traffic to the ALB until the deploy script finishes successfully. Then get the ALB hostname:

```bash
terraform output -raw alb_dns
```

In GoDaddy DNS, add a CNAME record with **Name** `app` and **Value** equal to that ALB hostname. For a root/apex domain, use a DNS provider that supports ALIAS/ANAME or Route 53 alias records; a CNAME cannot be used at the apex.

### A6. Configure callbacks and verify the AWS deployment

In Stripe, configure the webhook endpoint as:

```text
https://app.example.com/api/v1/payments/webhook
```

In PayPal, configure:

```text
https://app.example.com/api/v1/payments/paypal/webhook
```

Use the test/sandbox provider dashboards for the first pass and store each webhook secret/ID in the matching `app_secrets` field. Update Terraform and run `terraform apply` plus `./deploy.sh` if you change task secrets or settings.

Verify without creating customer charges:

```bash
curl -fsS https://app.example.com/health/live
curl -fsS https://app.example.com/health/ready
```

Then open the site in a browser, create/sign in with the designated test account, confirm OTP email delivery to your own inbox, and check the admin, billing page, and team screens. Test checkout only with test/sandbox credentials and provider test instruments. Confirm `PAYMENT_ENVIRONMENT` is `test` before any checkout test. Do not run the product smoke script against production; it creates multiple accounts, a team, and invitations.

For the live cutover, update the task settings/secrets to live credentials and `PAYMENT_ENVIRONMENT=live`, apply Terraform, run `./deploy.sh`, then verify the public payment configuration and webhook health. Do not submit a live charge just to check connectivity.

### A7. AWS rollback

Record the ECR release tag printed by every successful deployment. If a code release must be rolled back, retag the previously known-good ECR image as `latest` and force a new ECS deployment. Do not automatically roll back database migrations; take a database snapshot/backup first and verify the previous app version is compatible with the current schema.

```bash
ECR_URL="$(terraform output -raw ecr_url)"
AWS_REGION="$(terraform output -raw aws_region)"
GOOD_TAG="PUT_PREVIOUS_RELEASE_TAG_HERE"
docker pull "$ECR_URL:$GOOD_TAG"
docker tag "$ECR_URL:$GOOD_TAG" "$ECR_URL:latest"
docker push "$ECR_URL:latest"
aws ecs update-service \
  --region "$AWS_REGION" \
  --cluster "$(terraform output -raw ecs_cluster_name)" \
  --service "$(terraform output -raw ecs_service_name)" \
  --force-new-deployment
aws ecs wait services-stable \
  --region "$AWS_REGION" \
  --cluster "$(terraform output -raw ecs_cluster_name)" \
  --services "$(terraform output -raw ecs_service_name)"
```

---

## Track B — GoDaddy Linux VPS

This track requires a **Linux VPS** with SSH and sudo/admin access. GoDaddy says root/admin access may need to be enabled in the VPS settings; use its recovery console if a firewall change locks you out. See [GoDaddy SSH access](https://www.godaddy.com/help/connect-to-my-server-with-ssh-secure-shell-4943), [enable VPS admin access](https://www.godaddy.com/help/enable-root-or-admin-access-to-my-vps-hosting-24737), and [recovery console](https://www.godaddy.com/help/use-the-recovery-console-for-my-vps-hosting-32173). Shared/cPanel hosting is not sufficient for this Docker deployment.

### B1. Prepare GoDaddy DNS and VPS access

1. In GoDaddy, open the VPS product and confirm the server is running a supported Ubuntu Linux image and has a static public IPv4 address.
2. Enable SSH/admin access if the account requires it. Connect from your computer with the username and address shown in GoDaddy:

   ```bash
   ssh YOUR_VPS_USER@YOUR_VPS_IP
   ```

3. In GoDaddy Domain Portfolio → your domain → **DNS**, add an A record: **Name** `app`, **Value** the VPS static IPv4, and the default TTL. Do not change existing root website or MX/email records. GoDaddy’s [DNS record guide](https://www.godaddy.com/help/manage-dns-records-680) explains the record fields.
4. Add the firewall rules in step B3 before exposing the site. Keep the current SSH session open until you confirm a second SSH connection works.

### B2. Install Docker on Ubuntu

On the VPS, install Docker Engine and the Compose plugin using Docker’s official Ubuntu instructions: [Install Docker Engine on Ubuntu](https://docs.docker.com/engine/install/ubuntu/). Verify:

```bash
sudo docker version
sudo docker compose version
```

### B3. Restrict inbound ports

In the GoDaddy VPS firewall, allow only:

- TCP 22 from your own administration IP (if GoDaddy provides source filtering).
- TCP 80 and 443 from the public internet.

If using UFW on Ubuntu, substitute your actual administration IP before enabling it:

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow from YOUR_ADMIN_IP to any port 22 proto tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```

Never open 3000, 5432, or 6379 publicly. The Compose deployment does not publish those ports. If SSH uses a non-default port, allow that port instead of 22 before enabling UFW.

### B4. Get the committed app and create production secrets

Clone the private Git repository to a deployment directory (example `/opt/monivo`) using your Git provider’s recommended credential method. Do not put a personal access token in the clone URL. Deploy a committed release:

```bash
sudo mkdir -p /opt/monivo
sudo chown "$USER":"$USER" /opt/monivo
git clone YOUR_PRIVATE_REPOSITORY_URL /opt/monivo
cd /opt/monivo
```

Create the private environment file and lock its permissions:

```bash
cp deploy/vps.env.example .env.production
chmod 600 .env.production
```

Edit `.env.production` and replace **every** placeholder:

1. Set `DOMAIN=app.example.com`.
2. Set unique `DB_PASSWORD`, `REDIS_PASSWORD`, `JWT_SECRET`, and `JWT_REFRESH_SECRET` values. Generate separate values with `openssl rand -hex 32`.
3. Keep `DB_SYNC=false`, `REDIS_TLS=false` (Redis runs only on the private local Docker network), and do not change internal DB/Redis host names in `docker-compose.vps.yml`.
4. For the first checkout verification, use `PAYMENT_ENVIRONMENT=test`, Stripe test keys/price IDs, and PayPal sandbox credentials/plan IDs. For launch, switch to live credentials only after the test pass. Never send a live payment to verify the integration.
5. Configure email with a provider you control: SMTP credentials, or SendGrid with `EMAIL_PROVIDER=sendgrid` and its API key. Use a verified sender and your own designated inbox for signup/OTP tests.
6. Set `ADMIN_EMAILS` and `ADMIN_NOTIFICATION_EMAIL`. Add Plaid/AI credentials only if enabling those features.

Check that the private file is ignored by Git:

```bash
git check-ignore -v .env.production
```

If it is not ignored, stop and fix `.gitignore` before continuing. Never upload `.env.production` to a public repository or support ticket.

### B5. Start MONIVO and let Caddy issue HTTPS

From `/opt/monivo`:

```bash
sudo docker compose --env-file .env.production -f docker-compose.vps.yml up -d --build
sudo docker compose --env-file .env.production -f docker-compose.vps.yml ps
```

Caddy can obtain its certificate only after the `app` A record points to this VPS and inbound ports 80/443 are reachable. Give DNS and certificate validation time to complete.

Check readiness and logs:

```bash
curl -fsS https://app.example.com/health/live
curl -fsS https://app.example.com/health/ready
sudo docker compose --env-file .env.production -f docker-compose.vps.yml logs --tail=100 api
sudo docker compose --env-file .env.production -f docker-compose.vps.yml logs --tail=100 caddy
```

`/health/ready` must report PostgreSQL and Redis as `ok`. Open the site and perform the same designated-account email, login, and sandbox checkout checks as Track A6. Do not use live credentials until you are intentionally launching.

### B6. VPS backups and updates

Take an encrypted database backup before each release and copy it off the VPS to storage with restricted access:

```bash
BACKUP="$HOME/monivo-$(date -u +%Y%m%dT%H%M%SZ).sql"
sudo docker compose --env-file .env.production -f docker-compose.vps.yml \
  exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$BACKUP"
chmod 600 "$BACKUP"
```

To deploy a later committed release:

```bash
cd /opt/monivo
git pull --ff-only
sudo docker compose --env-file .env.production -f docker-compose.vps.yml up -d --build
sudo docker compose --env-file .env.production -f docker-compose.vps.yml ps
curl -fsS https://app.example.com/health/ready
```

The API container applies migrations before starting. If the new API fails, inspect its logs and restore the previous committed image/release only after checking schema compatibility. Do not run `docker compose down -v`; `-v` deletes the PostgreSQL and Redis volumes.

### B7. Quick troubleshooting

- **Caddy cannot issue HTTPS:** confirm the GoDaddy A record resolves to the VPS IP, ports 80/443 are open in both GoDaddy and host firewalls, and `DOMAIN` matches the DNS name.
- **API is unhealthy:** check API logs and `/health/ready`; verify PostgreSQL/Redis containers are healthy and the DB/Redis passwords in `.env.production` are set.
- **Redis reports `WRONGPASS`:** verify the same `REDIS_PASSWORD` is used by the API and Redis service; restart with `docker compose ... up -d` after correcting the file.
- **OTP or invoice email fails:** verify the selected provider, credentials, sender verification, and allowed outbound SMTP/API access. Check the API/worker logs without sharing secret values.
- **GoDaddy SSH access breaks:** use the VPS Recovery Console before changing or disabling additional firewall rules.

---

## Deployment day sign-off

- [ ] DNS points to the intended ALB/VPS and HTTPS certificate is valid.
- [ ] `/health/ready` reports healthy database and Redis.
- [ ] Signup, sign-in, OTP, and password reset work with your designated test inbox.
- [ ] Stripe test and PayPal sandbox mode show the expected plans; no live charge was submitted during verification.
- [ ] Admin login and team dashboard work for the intended account.
- [ ] Webhook endpoints and email sender are configured for the selected environment.
- [ ] Database backup exists off-host and is protected.
- [ ] No database, Redis, or raw API ports are publicly open.
- [ ] The actual deploy commit and release tag are recorded.
