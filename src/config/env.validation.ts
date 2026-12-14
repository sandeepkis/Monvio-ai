import * as Joi from '@hapi/joi';

/**
 * Validated at startup — the app refuses to boot if any required
 * env var is missing or the wrong type. Prevents silent misconfigs.
 */
export const envValidationSchema = Joi.object({
  // App
  NODE_ENV:     Joi.string().valid('development', 'production', 'test').default('production'),
  PORT:         Joi.number().integer().min(1024).max(65535).default(3000),
  API_PREFIX:   Joi.string().default('api/v1'),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:3000'),

  // Database
  DB_HOST:     Joi.string().default('localhost'),
  DB_PORT:     Joi.number().integer().default(5432),
  DB_NAME:     Joi.string().default('monivo'),
  DB_USER:     Joi.string().default('monivo'),
  DB_PASSWORD: Joi.string().default('changeme'),
  DB_SSL:      Joi.boolean().default(false),
  DB_SYNC:     Joi.boolean().default(false),

  // Redis
  REDIS_HOST:     Joi.string().default('localhost'),
  REDIS_PORT:     Joi.number().integer().default(6379),
  REDIS_PASSWORD: Joi.string().optional().allow(''),
  REDIS_TLS:      Joi.boolean().default(false),

  // Auth
  JWT_SECRET:          Joi.string().min(32).required(),
  JWT_EXPIRES_IN:      Joi.string().default('15m'),
  JWT_REFRESH_SECRET:  Joi.string().min(32).required(),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('30d'),
  BCRYPT_ROUNDS:       Joi.number().integer().min(10).max(14).default(12),

  // AWS (optional in dev, required in prod)
  AWS_REGION:              Joi.string().default('us-east-1'),
  AWS_ACCESS_KEY_ID:       Joi.string().optional().allow(''),
  AWS_SECRET_ACCESS_KEY:   Joi.string().optional().allow(''),
  AWS_KMS_KEY_ID:          Joi.string().optional().allow(''),
  AWS_SECRETS_MANAGER_PREFIX: Joi.string().default('monivo/'),

  // Plaid
  PLAID_CLIENT_ID:  Joi.string().optional().allow(''),
  PLAID_SECRET:     Joi.string().optional().allow(''),
  PLAID_ENV:        Joi.string().valid('sandbox', 'development', 'production').default('sandbox'),
  PLAID_WEBHOOK_URL:Joi.string().optional().allow(''),

  // Notifications
  SES_FROM_EMAIL: Joi.string().email().default('noreply@monivo.ai'),
  SES_REGION:     Joi.string().default('us-east-1'),
  SMTP_HOST: Joi.string().optional().allow(''),
  SMTP_PORT: Joi.number().integer().min(1).max(65535).default(587),
  SMTP_SECURE: Joi.boolean().default(false),
  SMTP_USER: Joi.string().optional().allow(''),
  SMTP_PASSWORD: Joi.string().optional().allow(''),
  SMTP_FROM_EMAIL: Joi.string().email().optional(),
  EMAIL_PROVIDER: Joi.string().valid('smtp', 'sendgrid', 'ses').optional(),
  SENDGRID_API_KEY: Joi.string().optional().allow(''),
  SENDGRID_FROM_EMAIL: Joi.string().email().optional(),
  ADMIN_NOTIFICATION_EMAIL: Joi.string().email().optional(),

  // Rate limiting
  THROTTLE_TTL:   Joi.number().integer().default(60),
  THROTTLE_LIMIT: Joi.number().integer().default(100),

  // OTel
  OTEL_ENABLED:                    Joi.boolean().default(false),
  OTEL_SERVICE_NAME:               Joi.string().default('monivo-api'),
  OTEL_EXPORTER_OTLP_ENDPOINT:     Joi.string().uri().default('http://localhost:4318'),

  // AI
  ANTHROPIC_API_KEY:               Joi.string().optional().allow(''),

  // Stripe payments
  PAYMENT_ENVIRONMENT:              Joi.string().valid('test', 'live').default('test'),
  STRIPE_PUBLISHABLE_KEY:          Joi.string().optional().allow(''),
  STRIPE_SECRET_KEY:               Joi.string().optional().allow(''),
  STRIPE_WEBHOOK_SECRET:           Joi.string().optional().allow(''),
  STRIPE_WEBHOOK_ENDPOINT_ID:      Joi.string().optional().allow(''),
  STRIPE_PRICE_PRO_MONTHLY:        Joi.string().optional().allow(''),
  STRIPE_PRICE_PRO_ANNUAL:         Joi.string().optional().allow(''),
  STRIPE_PRICE_PREMIUM_MONTHLY:    Joi.string().optional().allow(''),
  STRIPE_PRICE_PREMIUM_ANNUAL:     Joi.string().optional().allow(''),
  STRIPE_PRICE_TEAM_STARTER_MONTHLY: Joi.string().optional().allow(''),
  STRIPE_PRICE_TEAM_STARTER_ANNUAL: Joi.string().optional().allow(''),
  STRIPE_PRICE_TEAM_GROWTH_MONTHLY: Joi.string().optional().allow(''),
  STRIPE_PRICE_TEAM_GROWTH_ANNUAL: Joi.string().optional().allow(''),
  STRIPE_PRICE_TEAM_ENTERPRISE_MONTHLY: Joi.string().optional().allow(''),
  STRIPE_PRICE_TEAM_ENTERPRISE_ANNUAL: Joi.string().optional().allow(''),
  TEST_STRIPE_PUBLISHABLE_KEY:      Joi.string().optional().allow(''),
  TEST_STRIPE_SECRET_KEY:           Joi.string().optional().allow(''),
  TEST_STRIPE_WEBHOOK_SECRET:       Joi.string().optional().allow(''),
  TEST_STRIPE_PRICE_PRO_MONTHLY:    Joi.string().optional().allow(''),
  TEST_STRIPE_PRICE_PRO_ANNUAL:     Joi.string().optional().allow(''),
  TEST_STRIPE_PRICE_PREMIUM_MONTHLY:Joi.string().optional().allow(''),
  TEST_STRIPE_PRICE_PREMIUM_ANNUAL: Joi.string().optional().allow(''),
  TEST_STRIPE_PRICE_TEAM_STARTER_MONTHLY: Joi.string().optional().allow(''),
  TEST_STRIPE_PRICE_TEAM_STARTER_ANNUAL: Joi.string().optional().allow(''),
  TEST_STRIPE_PRICE_TEAM_GROWTH_MONTHLY: Joi.string().optional().allow(''),
  TEST_STRIPE_PRICE_TEAM_GROWTH_ANNUAL: Joi.string().optional().allow(''),
  TEST_STRIPE_PRICE_TEAM_ENTERPRISE_MONTHLY: Joi.string().optional().allow(''),
  TEST_STRIPE_PRICE_TEAM_ENTERPRISE_ANNUAL: Joi.string().optional().allow(''),
  LIVE_STRIPE_PUBLISHABLE_KEY:      Joi.string().optional().allow(''),
  LIVE_STRIPE_SECRET_KEY:           Joi.string().optional().allow(''),
  LIVE_STRIPE_WEBHOOK_SECRET:       Joi.string().optional().allow(''),
  LIVE_STRIPE_PRICE_PRO_MONTHLY:    Joi.string().optional().allow(''),
  LIVE_STRIPE_PRICE_PRO_ANNUAL:     Joi.string().optional().allow(''),
  LIVE_STRIPE_PRICE_PREMIUM_MONTHLY:Joi.string().optional().allow(''),
  LIVE_STRIPE_PRICE_PREMIUM_ANNUAL: Joi.string().optional().allow(''),
  LIVE_STRIPE_PRICE_TEAM_STARTER_MONTHLY: Joi.string().optional().allow(''),
  LIVE_STRIPE_PRICE_TEAM_STARTER_ANNUAL: Joi.string().optional().allow(''),
  LIVE_STRIPE_PRICE_TEAM_GROWTH_MONTHLY: Joi.string().optional().allow(''),
  LIVE_STRIPE_PRICE_TEAM_GROWTH_ANNUAL: Joi.string().optional().allow(''),
  LIVE_STRIPE_PRICE_TEAM_ENTERPRISE_MONTHLY: Joi.string().optional().allow(''),
  LIVE_STRIPE_PRICE_TEAM_ENTERPRISE_ANNUAL: Joi.string().optional().allow(''),
  PRICE_PRO_MONTHLY_CENTS:          Joi.number().integer().min(50).default(400),
  PRICE_PRO_ANNUAL_CENTS:           Joi.number().integer().min(50).default(3600),
  PRICE_PREMIUM_MONTHLY_CENTS:      Joi.number().integer().min(50).default(800),
  PRICE_PREMIUM_ANNUAL_CENTS:       Joi.number().integer().min(50).default(7200),
  PRICE_FREE_MONTHLY_CENTS: Joi.number().integer().min(0).default(0),
  PRICE_FREE_ANNUAL_CENTS: Joi.number().integer().min(0).default(0),
  PRICE_TEAM_STARTER_MONTHLY_CENTS: Joi.number().integer().min(50).default(1200),
  PRICE_TEAM_STARTER_ANNUAL_CENTS: Joi.number().integer().min(50).default(9600),
  PRICE_TEAM_GROWTH_MONTHLY_CENTS: Joi.number().integer().min(50).default(1000),
  PRICE_TEAM_GROWTH_ANNUAL_CENTS: Joi.number().integer().min(50).default(8400),
  PRICE_TEAM_ENTERPRISE_MONTHLY_CENTS: Joi.number().integer().min(50).default(1200),
  PRICE_TEAM_ENTERPRISE_ANNUAL_CENTS: Joi.number().integer().min(50).default(8400),

  // PayPal payments
  PAYPAL_ENV:                      Joi.string().valid('sandbox', 'live').default('sandbox'),
  PAYPAL_CLIENT_ID:                Joi.string().optional().allow(''),
  PAYPAL_CLIENT_SECRET:            Joi.string().optional().allow(''),
  PAYPAL_WEBHOOK_ID:                Joi.string().optional().allow(''),
  PAYPAL_PRODUCT_ID:               Joi.string().optional().allow(''),
  PAYPAL_PLAN_PRO_MONTHLY:         Joi.string().optional().allow(''),
  PAYPAL_PLAN_PRO_ANNUAL:          Joi.string().optional().allow(''),
  PAYPAL_PLAN_PREMIUM_MONTHLY:     Joi.string().optional().allow(''),
  PAYPAL_PLAN_PREMIUM_ANNUAL:      Joi.string().optional().allow(''),
  TEST_PAYPAL_CLIENT_ID:            Joi.string().optional().allow(''),
  TEST_PAYPAL_CLIENT_SECRET:        Joi.string().optional().allow(''),
  TEST_PAYPAL_WEBHOOK_ID:           Joi.string().optional().allow(''),
  TEST_PAYPAL_PLAN_PRO_MONTHLY:     Joi.string().optional().allow(''),
  TEST_PAYPAL_PLAN_PRO_ANNUAL:      Joi.string().optional().allow(''),
  TEST_PAYPAL_PLAN_PREMIUM_MONTHLY: Joi.string().optional().allow(''),
  TEST_PAYPAL_PLAN_PREMIUM_ANNUAL:  Joi.string().optional().allow(''),
  LIVE_PAYPAL_CLIENT_ID:            Joi.string().optional().allow(''),
  LIVE_PAYPAL_CLIENT_SECRET:        Joi.string().optional().allow(''),
  LIVE_PAYPAL_WEBHOOK_ID:           Joi.string().optional().allow(''),
  LIVE_PAYPAL_PLAN_PRO_MONTHLY:     Joi.string().optional().allow(''),
  LIVE_PAYPAL_PLAN_PRO_ANNUAL:      Joi.string().optional().allow(''),
  LIVE_PAYPAL_PLAN_PREMIUM_MONTHLY: Joi.string().optional().allow(''),
  LIVE_PAYPAL_PLAN_PREMIUM_ANNUAL:  Joi.string().optional().allow(''),

  // Admin
  ADMIN_EMAILS:                    Joi.string().optional().allow(''),
});
