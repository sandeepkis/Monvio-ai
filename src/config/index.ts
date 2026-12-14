import { registerAs } from '@nestjs/config';

export const appConfig = registerAs('app', () => ({
  nodeEnv: process.env.NODE_ENV ?? 'production',
  port: parseInt(process.env.PORT ?? '3000', 10),
  apiPrefix: process.env.API_PREFIX ?? 'api/v1',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  isDev: process.env.NODE_ENV === 'development',
}));

export const dbConfig = registerAs('database', () => ({
  host: process.env.DB_HOST ?? 'localhost',
  port: parseInt(process.env.DB_PORT ?? '5432', 10),
  name: process.env.DB_NAME ?? 'monivo',
  user: process.env.DB_USER ?? 'monivo',
  password: process.env.DB_PASSWORD ?? 'changeme',
  ssl: process.env.DB_SSL === 'true',
  synchronize: process.env.DB_SYNC === 'true',
}));

export const redisConfig = registerAs('redis', () => ({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
  password: process.env.REDIS_PASSWORD ?? undefined,
  tls: process.env.REDIS_TLS === 'true',
}));

export const jwtConfig = registerAs('jwt', () => ({
  secret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  expiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
  refreshSecret: process.env.JWT_REFRESH_SECRET ?? 'dev-refresh-change-me',
  refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN ?? '30d',
  bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS ?? '12', 10),
}));

export const awsConfig = registerAs('aws', () => ({
  region: process.env.AWS_REGION ?? 'us-east-1',
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  kmsKeyId: process.env.AWS_KMS_KEY_ID,
  secretsPrefix: process.env.AWS_SECRETS_MANAGER_PREFIX ?? 'monivo/',
}));

export const plaidConfig = registerAs('plaid', () => ({
  clientId: process.env.PLAID_CLIENT_ID ?? '',
  secret: process.env.PLAID_SECRET ?? '',
  env: process.env.PLAID_ENV ?? 'sandbox',
  webhookUrl: process.env.PLAID_WEBHOOK_URL ?? '',
}));

export const notificationsConfig = registerAs('notifications', () => ({
  provider: process.env.EMAIL_PROVIDER ?? (process.env.NODE_ENV === 'development' ? 'smtp' : 'sendgrid'),
  sendgridApiKey: process.env.SENDGRID_API_KEY ?? '',
  sendgridFromEmail: process.env.SENDGRID_FROM_EMAIL ?? process.env.SES_FROM_EMAIL ?? 'noreply@monivo.ai',
  adminEmail: process.env.ADMIN_NOTIFICATION_EMAIL ?? process.env.ORDER_NOTIFICATION_EMAIL ?? process.env.ADMIN_EMAILS?.split(',')[0]?.trim() ?? '',
  fromName: process.env.SMTP_FROM_NAME ?? 'MONIVO',
  fromEmail: process.env.SES_FROM_EMAIL ?? 'noreply@monivo.ai',
  sesRegion: process.env.SES_REGION ?? 'us-east-1',
  smtpHost: process.env.SMTP_HOST ?? '',
  smtpPort: parseInt(process.env.SMTP_PORT ?? '587', 10),
  smtpSecure: process.env.SMTP_SECURE === 'true',
  smtpUser: process.env.SMTP_USER ?? '',
  smtpPassword: process.env.SMTP_PASSWORD ?? '',
  smtpFromEmail: process.env.SMTP_FROM_EMAIL ?? process.env.SES_FROM_EMAIL ?? 'noreply@monivo.ai',
}));

export const throttleConfig = registerAs('throttle', () => ({
  ttl: parseInt(process.env.THROTTLE_TTL ?? '60', 10),
  limit: parseInt(process.env.THROTTLE_LIMIT ?? '100', 10),
}));

export const otelConfig = registerAs('otel', () => ({
  serviceName: process.env.OTEL_SERVICE_NAME ?? 'monivo-api',
  endpoint: process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4318',
}));

export const aiConfig = registerAs('ai', () => ({
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
}));

export const stripeConfig = registerAs('stripe', () => ({
  publishableKey: process.env.STRIPE_PUBLISHABLE_KEY ?? '',
  secretKey: process.env.STRIPE_SECRET_KEY ?? '',
  webhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? '',
  prices: {
    pro: {
      monthly: process.env.STRIPE_PRICE_PRO_MONTHLY ?? '',
      annual: process.env.STRIPE_PRICE_PRO_ANNUAL ?? '',
    },
    premium: {
      monthly: process.env.STRIPE_PRICE_PREMIUM_MONTHLY ?? '',
      annual: process.env.STRIPE_PRICE_PREMIUM_ANNUAL ?? '',
    },
    team: {
      starter: {
        monthly: process.env.STRIPE_PRICE_TEAM_STARTER_MONTHLY ?? '',
        annual: process.env.STRIPE_PRICE_TEAM_STARTER_ANNUAL ?? '',
      },
      growth: {
        monthly: process.env.STRIPE_PRICE_TEAM_GROWTH_MONTHLY ?? '',
        annual: process.env.STRIPE_PRICE_TEAM_GROWTH_ANNUAL ?? '',
      },
      enterprise: {
        monthly: process.env.STRIPE_PRICE_TEAM_ENTERPRISE_MONTHLY ?? '',
        annual: process.env.STRIPE_PRICE_TEAM_ENTERPRISE_ANNUAL ?? '',
      },
    },
  },
  amounts: {
    pro: {
      monthly: parseInt(process.env.PRICE_PRO_MONTHLY_CENTS ?? '400', 10),
      annual: parseInt(process.env.PRICE_PRO_ANNUAL_CENTS ?? '3600', 10),
    },
    premium: {
      monthly: parseInt(process.env.PRICE_PREMIUM_MONTHLY_CENTS ?? '800', 10),
      annual: parseInt(process.env.PRICE_PREMIUM_ANNUAL_CENTS ?? '7200', 10),
    },
    free: {
      monthly: parseInt(process.env.PRICE_FREE_MONTHLY_CENTS ?? '0', 10),
      annual: parseInt(process.env.PRICE_FREE_ANNUAL_CENTS ?? '0', 10),
    },
    team: {
      starter: {
        monthly: parseInt(process.env.PRICE_TEAM_STARTER_MONTHLY_CENTS ?? '1200', 10),
        annual: parseInt(process.env.PRICE_TEAM_STARTER_ANNUAL_CENTS ?? '9600', 10),
      },
      growth: {
        monthly: parseInt(process.env.PRICE_TEAM_GROWTH_MONTHLY_CENTS ?? '1000', 10),
        annual: parseInt(process.env.PRICE_TEAM_GROWTH_ANNUAL_CENTS ?? '8400', 10),
      },
      enterprise: {
        monthly: parseInt(process.env.PRICE_TEAM_ENTERPRISE_MONTHLY_CENTS ?? '1200', 10),
        annual: parseInt(process.env.PRICE_TEAM_ENTERPRISE_ANNUAL_CENTS ?? '8400', 10),
      },
    },
  },
}));

export const paypalConfig = registerAs('paypal', () => ({
  env: process.env.PAYPAL_ENV ?? 'sandbox',
  clientId: process.env.PAYPAL_CLIENT_ID ?? '',
  clientSecret: process.env.PAYPAL_CLIENT_SECRET ?? '',
  webhookId: process.env.PAYPAL_WEBHOOK_ID ?? '',
  productId: process.env.PAYPAL_PRODUCT_ID ?? '',
  plans: {
    pro: {
      monthly: process.env.PAYPAL_PLAN_PRO_MONTHLY ?? '',
      annual: process.env.PAYPAL_PLAN_PRO_ANNUAL ?? '',
    },
    premium: {
      monthly: process.env.PAYPAL_PLAN_PREMIUM_MONTHLY ?? '',
      annual: process.env.PAYPAL_PLAN_PREMIUM_ANNUAL ?? '',
    },
  },
}));

export const adminConfig = registerAs('admin', () => ({
  emails: process.env.ADMIN_EMAILS ?? '',
}));
