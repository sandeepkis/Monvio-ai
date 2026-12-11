#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_ENV_FILES = ['.env.dev'];

const PLANS = [
  {
    env: 'STRIPE_PRICE_PRO_MONTHLY',
    lookupKey: 'monivo_pro_monthly_usd',
    productKey: 'monivo_pro',
    productName: 'MONIVO Pro',
    nickname: 'Pro Monthly',
    amountEnv: 'PRICE_PRO_MONTHLY_CENTS',
    defaultAmount: 400,
    interval: 'month',
  },
  {
    env: 'STRIPE_PRICE_PRO_ANNUAL',
    lookupKey: 'monivo_pro_annual_usd',
    productKey: 'monivo_pro',
    productName: 'MONIVO Pro',
    nickname: 'Pro Annual',
    amountEnv: 'PRICE_PRO_ANNUAL_CENTS',
    defaultAmount: 3600,
    interval: 'year',
  },
  {
    env: 'STRIPE_PRICE_PREMIUM_MONTHLY',
    lookupKey: 'monivo_premium_monthly_usd',
    productKey: 'monivo_premium',
    productName: 'MONIVO Premium',
    nickname: 'Premium Monthly',
    amountEnv: 'PRICE_PREMIUM_MONTHLY_CENTS',
    defaultAmount: 800,
    interval: 'month',
  },
  {
    env: 'STRIPE_PRICE_PREMIUM_ANNUAL',
    lookupKey: 'monivo_premium_annual_usd',
    productKey: 'monivo_premium',
    productName: 'MONIVO Premium',
    nickname: 'Premium Annual',
    amountEnv: 'PRICE_PREMIUM_ANNUAL_CENTS',
    defaultAmount: 7200,
    interval: 'year',
  },
  ...[
    { key: 'starter', name: 'MONIVO Team Starter', monthly: 1200, annual: 800 },
    { key: 'growth', name: 'MONIVO Team Growth', monthly: 1000, annual: 700 },
    { key: 'enterprise', name: 'MONIVO Team Enterprise', monthly: 1200, annual: 700 },
  ].flatMap((team) => ['monthly', 'annual'].map((interval) => ({
    env: `STRIPE_PRICE_TEAM_${team.key.toUpperCase()}_${interval.toUpperCase()}`,
    lookupKey: `monivo_team_${team.key}_${interval}_usd_per_seat${interval === 'annual' || (team.key === 'enterprise' && interval === 'monthly') ? '_v2' : ''}`,
    productKey: `monivo_team_${team.key}`,
    productName: team.name,
    nickname: `Team ${team.key[0].toUpperCase()}${team.key.slice(1)} ${interval[0].toUpperCase()}${interval.slice(1)} (per seat)`,
    amountEnv: `PRICE_TEAM_${team.key.toUpperCase()}_${interval.toUpperCase()}_CENTS`,
    defaultAmount: interval === 'annual' ? team.annual * 12 : team.monthly,
    interval: interval === 'annual' ? 'year' : 'month',
  }))),
];

function parseArgs() {
  const args = process.argv.slice(2);
  const envFiles = [];
  let force = false;
  let dryRun = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--env-file' || arg === '--env') {
      const value = args[i + 1];
      if (!value) throw new Error(`${arg} needs a file path.`);
      envFiles.push(value);
      i += 1;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      printHelp();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return {
    envFiles: envFiles.length ? envFiles : DEFAULT_ENV_FILES,
    force,
    dryRun,
  };
}

function printHelp() {
  console.log(`Usage: npm run stripe:setup:dev -- [options]

Creates/reuses Stripe test-mode individual and team Products and recurring Prices, then writes IDs to .env.dev:
  STRIPE_PRICE_PRO_MONTHLY
  STRIPE_PRICE_PRO_ANNUAL
  STRIPE_PRICE_PREMIUM_MONTHLY
  STRIPE_PRICE_PREMIUM_ANNUAL
  STRIPE_PRICE_TEAM_STARTER_MONTHLY / STRIPE_PRICE_TEAM_STARTER_ANNUAL
  STRIPE_PRICE_TEAM_GROWTH_MONTHLY / STRIPE_PRICE_TEAM_GROWTH_ANNUAL
  STRIPE_PRICE_TEAM_ENTERPRISE_MONTHLY / STRIPE_PRICE_TEAM_ENTERPRISE_ANNUAL
  STRIPE_PRICE_TEAM_STARTER_MONTHLY / STRIPE_PRICE_TEAM_STARTER_ANNUAL
  STRIPE_PRICE_TEAM_GROWTH_MONTHLY / STRIPE_PRICE_TEAM_GROWTH_ANNUAL
  STRIPE_PRICE_TEAM_ENTERPRISE_MONTHLY / STRIPE_PRICE_TEAM_ENTERPRISE_ANNUAL

Options:
  --env-file <path>  Env file to update. Can be passed more than once.
  --force            Replace existing STRIPE_PRICE_* values.
  --dry-run          Show what would change without writing env files.
`);
}

function readEnvFile(file) {
  const fullPath = path.resolve(ROOT, file);
  if (!fs.existsSync(fullPath)) return {};

  return fs.readFileSync(fullPath, 'utf8')
    .split(/\r?\n/)
    .reduce((env, line) => {
      if (!line || line.trim().startsWith('#')) return env;
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)\s*$/);
      if (!match) return env;
      env[match[1]] = unquote(match[2].trim());
      return env;
    }, {});
}

function unquote(value) {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}

function mergedEnv(files) {
  return files.reduce((env, file) => ({ ...env, ...readEnvFile(file) }), { ...process.env });
}

function requireStripeSecret(env) {
  const key = env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is missing. Add your Stripe test secret key to .env.dev or .env.');
  if (!key.startsWith('sk_test_')) {
    throw new Error('Refusing to run with a non-test Stripe secret key. Use sk_test_* for local dev.');
  }
  return key;
}

function amountFor(env, plan) {
  const raw = env[plan.amountEnv];
  const amount = raw ? Number.parseInt(raw, 10) : plan.defaultAmount;
  if (!Number.isInteger(amount) || amount < 50) {
    throw new Error(`${plan.amountEnv} must be an integer number of cents and at least 50.`);
  }
  return amount;
}

async function stripeRequest(secretKey, method, endpoint, body) {
  const response = await fetch(`https://api.stripe.com${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body ? new URLSearchParams(body) : undefined,
  });
  const payload = await response.json();
  if (!response.ok) {
    const message = payload.error && payload.error.message ? payload.error.message : response.statusText;
    throw new Error(`Stripe ${endpoint} failed: ${message}`);
  }
  return payload;
}

async function findPrice(secretKey, lookupKey) {
  const params = new URLSearchParams({ active: 'true' });
  params.append('lookup_keys[]', lookupKey);
  const payload = await stripeRequest(secretKey, 'GET', `/v1/prices?${params.toString()}`);
  return payload.data && payload.data[0] ? payload.data[0] : null;
}

async function findProduct(secretKey, productKey) {
  const params = new URLSearchParams({ active: 'true', limit: '100' });
  const payload = await stripeRequest(secretKey, 'GET', `/v1/products?${params.toString()}`);
  return (payload.data || []).find((product) => product.metadata && product.metadata.monivo_key === productKey) || null;
}

async function ensureProduct(secretKey, plan) {
  const existing = await findProduct(secretKey, plan.productKey);
  if (existing) return existing;

  return stripeRequest(secretKey, 'POST', '/v1/products', {
    name: plan.productName,
    'metadata[monivo_key]': plan.productKey,
    'metadata[created_for]': 'monivo_local_dev',
  });
}

async function ensurePrice(secretKey, env, plan) {
  const existing = await findPrice(secretKey, plan.lookupKey);
  if (existing) return existing;

  const product = await ensureProduct(secretKey, plan);
  return stripeRequest(secretKey, 'POST', '/v1/prices', {
    currency: 'usd',
    unit_amount: String(amountFor(env, plan)),
    product: product.id,
    nickname: plan.nickname,
    lookup_key: plan.lookupKey,
    'recurring[interval]': plan.interval,
    'metadata[monivo_env]': plan.env,
    'metadata[created_for]': 'monivo_local_dev',
  });
}

function updateEnvContent(content, values, force) {
  const seen = new Set();
  const lines = content.split(/\r?\n/).map((line) => {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match || !Object.prototype.hasOwnProperty.call(values, match[1])) return line;

    seen.add(match[1]);
    const current = unquote(match[2].trim());
    if (current && !force) return line;
    return `${match[1]}=${values[match[1]]}`;
  });

  Object.entries(values).forEach(([key, value]) => {
    if (!seen.has(key)) lines.push(`${key}=${value}`);
  });

  return lines.join('\n').replace(/\n*$/, '\n');
}

function writeEnvFiles(envFiles, values, force, dryRun) {
  for (const envFile of envFiles) {
    const fullPath = path.resolve(ROOT, envFile);
    if (!fs.existsSync(fullPath)) {
      console.log(`Skipped ${envFile} (file does not exist).`);
      continue;
    }

    const before = fs.readFileSync(fullPath, 'utf8');
    const after = updateEnvContent(before, values, force);
    if (before === after) {
      console.log(`${envFile}: already has Stripe price IDs.`);
      continue;
    }

    if (dryRun) {
      console.log(`${envFile}: would update Stripe price IDs.`);
    } else {
      fs.writeFileSync(fullPath, after);
      console.log(`${envFile}: updated Stripe price IDs.`);
    }
  }
}

async function main() {
  const options = parseArgs();
  const env = mergedEnv(options.envFiles);
  const secretKey = requireStripeSecret(env);

  console.log('Creating/reusing Stripe test Products and Prices...');
  const values = {};
  for (const plan of PLANS) {
    if (env[plan.env] && !options.force) {
      values[plan.env] = env[plan.env];
      console.log(`${plan.env}: keeping existing value.`);
      continue;
    }

    const price = await ensurePrice(secretKey, env, plan);
    values[plan.env] = price.id;
    console.log(`${plan.env}: ${price.id} (${price.lookup_key})`);
  }

  writeEnvFiles(options.envFiles, values, options.force, options.dryRun);

  console.log('\nLocal test checkout:');
  console.log('  URL:  http://localhost:3000/checkout/');
  console.log('  Card: 4242 4242 4242 4242');
  console.log('  Exp:  any future date, for example 12/34');
  console.log('  CVC:  any 3 digits, for example 123');
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
