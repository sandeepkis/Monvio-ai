#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_ENV_FILES = ['.env.dev', '.env'];

const PLANS = [
  {
    env: 'PAYPAL_PLAN_PRO_MONTHLY',
    name: 'MONIVO Pro Monthly',
    description: 'MONIVO Pro monthly subscription',
    amountEnv: 'PRICE_PRO_MONTHLY_CENTS',
    defaultAmount: 400,
    interval: 'MONTH',
  },
  {
    env: 'PAYPAL_PLAN_PRO_ANNUAL',
    name: 'MONIVO Pro Annual',
    description: 'MONIVO Pro annual subscription',
    amountEnv: 'PRICE_PRO_ANNUAL_CENTS',
    defaultAmount: 3600,
    interval: 'YEAR',
  },
  {
    env: 'PAYPAL_PLAN_PREMIUM_MONTHLY',
    name: 'MONIVO Premium Monthly',
    description: 'MONIVO Premium monthly subscription',
    amountEnv: 'PRICE_PREMIUM_MONTHLY_CENTS',
    defaultAmount: 800,
    interval: 'MONTH',
  },
  {
    env: 'PAYPAL_PLAN_PREMIUM_ANNUAL',
    name: 'MONIVO Premium Annual',
    description: 'MONIVO Premium annual subscription',
    amountEnv: 'PRICE_PREMIUM_ANNUAL_CENTS',
    defaultAmount: 7200,
    interval: 'YEAR',
  },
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
  console.log(`Usage: npm run paypal:setup:dev -- [options]

Creates/reuses one PayPal sandbox Product and four recurring Billing Plans, then writes:
  PAYPAL_PRODUCT_ID
  PAYPAL_PLAN_PRO_MONTHLY
  PAYPAL_PLAN_PRO_ANNUAL
  PAYPAL_PLAN_PREMIUM_MONTHLY
  PAYPAL_PLAN_PREMIUM_ANNUAL

Options:
  --env-file <path>  Env file to update. Can be passed more than once.
  --force            Replace existing PAYPAL_PRODUCT_ID and PAYPAL_PLAN_* values.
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

function paypalBaseUrl(env) {
  const paypalEnv = env.PAYPAL_ENV || 'sandbox';
  if (paypalEnv === 'live') {
    throw new Error('Refusing to create live PayPal products/plans from the dev setup script. Use PAYPAL_ENV=sandbox.');
  }
  return 'https://api-m.sandbox.paypal.com';
}

function requireCredentials(env) {
  if (!env.PAYPAL_CLIENT_ID || !env.PAYPAL_CLIENT_SECRET) {
    throw new Error('PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET are required in .env.dev or .env.');
  }
  return {
    clientId: env.PAYPAL_CLIENT_ID,
    clientSecret: env.PAYPAL_CLIENT_SECRET,
  };
}

function amountFor(env, plan) {
  const raw = env[plan.amountEnv];
  const cents = raw ? Number.parseInt(raw, 10) : plan.defaultAmount;
  if (!Number.isInteger(cents) || cents < 50) {
    throw new Error(`${plan.amountEnv} must be an integer number of cents and at least 50.`);
  }
  return (cents / 100).toFixed(2);
}

async function accessToken(baseUrl, credentials) {
  const response = await fetch(`${baseUrl}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${credentials.clientId}:${credentials.clientSecret}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'client_credentials' }),
  });
  const payload = await response.json();
  if (!response.ok || !payload.access_token) {
    throw new Error(`PayPal auth failed: ${payload.error_description || payload.message || response.statusText}`);
  }
  return payload.access_token;
}

async function paypalRequest(baseUrl, token, method, endpoint, body) {
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  const payload = text ? JSON.parse(text) : {};
  if (!response.ok) {
    const detail = payload.details ? ` ${JSON.stringify(payload.details)}` : '';
    throw new Error(`PayPal ${endpoint} failed: ${payload.message || payload.error_description || response.statusText}${detail}`);
  }
  return payload;
}

async function findProduct(baseUrl, token) {
  const payload = await paypalRequest(baseUrl, token, 'GET', '/v1/catalogs/products?page_size=20&page=1&total_required=false');
  return (payload.products || []).find((product) => product.name === 'MONIVO') || null;
}

async function ensureProduct(baseUrl, token, env) {
  if (env.PAYPAL_PRODUCT_ID) {
    try {
      return await paypalRequest(baseUrl, token, 'GET', `/v1/catalogs/products/${encodeURIComponent(env.PAYPAL_PRODUCT_ID)}`);
    } catch {
      console.warn('Existing PAYPAL_PRODUCT_ID was not found in PayPal sandbox; creating a new product.');
    }
  }

  const existing = await findProduct(baseUrl, token);
  if (existing) return existing;

  return paypalRequest(baseUrl, token, 'POST', '/v1/catalogs/products', {
    name: 'MONIVO',
    description: 'MONIVO subscriptions for local sandbox testing',
    type: 'SERVICE',
    category: 'SOFTWARE',
  });
}

async function listPlans(baseUrl, token, productId) {
  const payload = await paypalRequest(
    baseUrl,
    token,
    'GET',
    `/v1/billing/plans?product_id=${encodeURIComponent(productId)}&page_size=20&page=1&total_required=false`,
  );
  return payload.plans || [];
}

async function ensurePlan(baseUrl, token, env, productId, plan) {
  const existingPlans = await listPlans(baseUrl, token, productId);
  const existing = existingPlans.find((candidate) => candidate.name === plan.name);
  if (existing) return existing;

  const created = await paypalRequest(baseUrl, token, 'POST', '/v1/billing/plans', {
    product_id: productId,
    name: plan.name,
    description: plan.description,
    billing_cycles: [
      {
        frequency: {
          interval_unit: plan.interval,
          interval_count: 1,
        },
        tenure_type: 'REGULAR',
        sequence: 1,
        total_cycles: 0,
        pricing_scheme: {
          fixed_price: {
            value: amountFor(env, plan),
            currency_code: 'USD',
          },
        },
      },
    ],
    payment_preferences: {
      auto_bill_outstanding: true,
      setup_fee: {
        value: '0.00',
        currency_code: 'USD',
      },
      setup_fee_failure_action: 'CONTINUE',
      payment_failure_threshold: 3,
    },
  });

  try {
    await paypalRequest(baseUrl, token, 'POST', `/v1/billing/plans/${encodeURIComponent(created.id)}/activate`);
  } catch (error) {
    if (!String(error.message).includes('PLAN_STATUS_INVALID')) throw error;
  }
  return { ...created, status: 'ACTIVE' };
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
      console.log(`${envFile}: already has PayPal product/plan IDs.`);
      continue;
    }

    if (dryRun) {
      console.log(`${envFile}: would update PayPal product/plan IDs.`);
    } else {
      fs.writeFileSync(fullPath, after);
      console.log(`${envFile}: updated PayPal product/plan IDs.`);
    }
  }
}

async function main() {
  const options = parseArgs();
  const env = mergedEnv(options.envFiles);
  const baseUrl = paypalBaseUrl(env);
  const token = await accessToken(baseUrl, requireCredentials(env));

  console.log('Creating/reusing PayPal sandbox Product and Billing Plans...');
  const product = await ensureProduct(baseUrl, token, env);
  const values = { PAYPAL_PRODUCT_ID: product.id };
  console.log(`PAYPAL_PRODUCT_ID: ${product.id}`);

  for (const plan of PLANS) {
    if (env[plan.env] && !options.force) {
      values[plan.env] = env[plan.env];
      console.log(`${plan.env}: keeping existing value.`);
      continue;
    }

    const paypalPlan = await ensurePlan(baseUrl, token, env, product.id, plan);
    values[plan.env] = paypalPlan.id;
    console.log(`${plan.env}: ${paypalPlan.id} (${paypalPlan.name})`);
  }

  writeEnvFiles(options.envFiles, values, options.force, options.dryRun);

  console.log('\nLocal PayPal checkout:');
  console.log('  URL: http://localhost:3000/checkout/ or your active dev port /checkout/');
  console.log('  Use a PayPal sandbox personal buyer account, not a real PayPal account.');
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
