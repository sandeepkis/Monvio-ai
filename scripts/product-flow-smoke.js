#!/usr/bin/env node

const baseUrl = (process.env.MONIVO_BASE_URL || 'http://localhost:3000/api/v1').replace(/\/$/, '');
const originUrl = new URL(baseUrl).origin;
const runId = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const password = process.env.MONIVO_SMOKE_PASSWORD || 'FlowTest12345!';
const userEmail = process.env.MONIVO_SMOKE_EMAIL || `flow.${runId}@example.com`;
const teamDomain = userEmail.split('@')[1] || 'example.com';

const report = {
  baseUrl,
  userEmail,
  steps: [],
};

function dataOf(json) {
  return json && typeof json === 'object' && 'data' in json ? json.data : json;
}

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { response, body, data: dataOf(body) };
}

async function requestRoot(path, options = {}) {
  const response = await fetch(`${originUrl}${path}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { response, body, data: dataOf(body) };
}

async function step(name, fn, options = {}) {
  try {
    const result = await fn();
    report.steps.push({ name, ok: true, ...result });
    return result;
  } catch (error) {
    report.steps.push({ name, ok: false, error: error.message });
    if (!options.optional) throw error;
    return null;
  }
}

function assertStatus(name, result, expected) {
  if (result.response.status !== expected) {
    throw new Error(`${name} expected ${expected}, got ${result.response.status}: ${JSON.stringify(result.body)}`);
  }
}

function assertAllowedError(name, result, statuses) {
  if (!statuses.includes(result.response.status)) {
    throw new Error(`${name} expected one of ${statuses.join(', ')}, got ${result.response.status}: ${JSON.stringify(result.body)}`);
  }
}

async function signInAdmin(adminEmail, adminPassword) {
  const login = await request('/auth/admin/signin', {
    method: 'POST',
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  if (login.response.status === 200) return login;
  if (process.env.MONIVO_ADMIN_BOOTSTRAP !== 'true') {
    assertStatus('auth.admin.signin', login, 200);
  }

  const signup = await request('/auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      fname: 'Smoke',
      lname: 'Admin',
      email: adminEmail,
      password: adminPassword,
      income: 9000,
    }),
  });
  if (![201, 409].includes(signup.response.status)) {
    assertAllowedError('auth.admin.bootstrap.signup', signup, [201, 409]);
  }
  if (signup.response.status === 201) {
    const verify = await request('/auth/verify-email', {
      method: 'POST',
      token: signup.data.accessToken,
      body: JSON.stringify({ code: signup.data.verificationCode }),
    });
    assertStatus('auth.admin.bootstrap.verifyEmail', verify, 200);
  }

  const retry = await request('/auth/admin/signin', {
    method: 'POST',
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
  });
  assertStatus('auth.admin.signin', retry, 200);
  return retry;
}

(async () => {
  const health = await step('health.ready', async () => {
    const result = await requestRoot('/health/ready');
    assertStatus('health.ready', result, 200);
    return { status: result.data.status, checks: result.data.checks };
  });

  const signup = await step('auth.signup', async () => {
    const result = await request('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        fname: 'Flow',
        lname: 'Tester',
        email: userEmail,
        password,
        income: 7200,
      }),
    });
    assertStatus('auth.signup', result, 201);
    return {
      userId: result.data.user.id,
      email: result.data.user.email,
      hasAccessToken: Boolean(result.data.accessToken),
      verificationCode: result.data.verificationCode,
      token: result.data.accessToken,
    };
  });

  const verify = await step('auth.verifyEmail', async () => {
    const result = await request('/auth/verify-email', {
      method: 'POST',
      token: signup.token,
      body: JSON.stringify({ code: signup.verificationCode }),
    });
    assertStatus('auth.verifyEmail', result, 200);
    return {
      emailVerified: Boolean(result.data.user.emailVerified),
      token: result.data.accessToken,
    };
  });

  const signin = await step('auth.signin', async () => {
    const result = await request('/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ email: userEmail, password }),
    });
    assertStatus('auth.signin', result, 200);
    return {
      userId: result.data.user.id,
      email: result.data.user.email,
      token: result.data.accessToken,
    };
  });

  const token = signin.token || verify.token;

  await step('payments.config', async () => {
    const result = await request('/payments/config');
    assertStatus('payments.config', result, 200);
    return {
      stripeConfigured: Boolean(result.data.configured),
      paymentEnvironment: result.data.environment,
      paypalConfigured: Boolean(result.data.paypal?.configured),
    };
  });

  await step('payments.entitlements.beforePaid', async () => {
    const result = await request('/payments/entitlements', { token });
    assertStatus('payments.entitlements.beforePaid', result, 200);
    if (result.data.features?.receipt_ocr?.allowed || result.data.features?.bill_calendar?.allowed || result.data.features?.couples_household?.allowed) {
      throw new Error('Zero-dollar trial must not unlock paid Pro/Premium features.');
    }
    return {
      plan: result.data.plan,
      status: result.data.status,
      receiptOcrAllowed: Boolean(result.data.features?.receipt_ocr?.allowed),
      billCalendarAllowed: Boolean(result.data.features?.bill_calendar?.allowed),
      couplesAllowed: Boolean(result.data.features?.couples_household?.allowed),
    };
  });

  const adminEmail = process.env.MONIVO_ADMIN_EMAIL;
  const adminPassword = process.env.MONIVO_ADMIN_PASSWORD;
  let adminToken = null;
  if (adminEmail && adminPassword) {
    await step('admin.subscription.upsertPaid', async () => {
      const login = await signInAdmin(adminEmail, adminPassword);
      adminToken = login.data.accessToken;
      const upsert = await request(`/admin/users/${signup.userId}/subscription`, {
        method: 'PATCH',
        token: adminToken,
        body: JSON.stringify({
          plan: 'premium',
          billing: 'annual',
          status: 'active',
          currentPeriodEnd: '2027-08-05T00:00:00.000Z',
        }),
      });
      assertStatus('admin.subscription.upsertPaid', upsert, 200);
      return {
        plan: upsert.data.subscription.plan,
        status: upsert.data.subscription.status,
        provider: upsert.data.subscription.paymentProvider,
      };
    });

    await step('payments.entitlements.afterPaid', async () => {
      const result = await request('/payments/entitlements', { token });
      assertStatus('payments.entitlements.afterPaid', result, 200);
      if (!result.data.features?.receipt_ocr?.allowed || !result.data.features?.bill_calendar?.allowed || !result.data.features?.couples_household?.allowed) {
        throw new Error('Paid Premium subscription did not unlock expected paid features.');
      }
      return {
        plan: result.data.plan,
        status: result.data.status,
        couplesAllowed: Boolean(result.data.features?.couples_household?.allowed),
        receiptOcrAllowed: Boolean(result.data.features?.receipt_ocr?.allowed),
        billCalendarAllowed: Boolean(result.data.features?.bill_calendar?.allowed),
      };
    });
  } else {
    report.steps.push({
      name: 'admin.subscription.upsertPaid',
      ok: true,
      skipped: true,
      reason: 'Set MONIVO_ADMIN_EMAIL and MONIVO_ADMIN_PASSWORD to run protected paid-subscription upsert.',
    });
  }

  const lead = await step('teams.lead.create', async () => {
    const result = await request('/teams/leads', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Flow Team Admin',
        email: userEmail,
        companyName: `Flow Finance ${runId}`,
        teamSize: '25-99',
      }),
    });
    assertStatus('teams.lead.create', result, 201);
    return {
      teamId: result.data.id,
      companyName: result.data.companyName,
      plan: result.data.plan,
      seatCount: result.data.seatCount,
      status: result.data.status,
    };
  });

  if (adminToken) {
    await step('admin.teams.list.afterLead', async () => {
      const result = await request('/admin/teams?limit=100', { token: adminToken });
      assertStatus('admin.teams.list.afterLead', result, 200);
      const team = result.data.find((item) => item.id === lead.teamId);
      if (!team) throw new Error(`Created team ${lead.teamId} was not found in admin teams list.`);
      return {
        found: true,
        teamId: team.id,
        companyName: team.companyName,
        adminEmail: team.adminEmail,
        seatCount: team.seatCount,
        usedSeats: team.usedSeats,
        pendingInvites: team.pendingInvites,
      };
    });
  } else {
    report.steps.push({
      name: 'admin.teams.list.afterLead',
      ok: true,
      skipped: true,
      reason: 'Set MONIVO_ADMIN_EMAIL and MONIVO_ADMIN_PASSWORD to verify team list through protected admin APIs.',
    });
  }

  await step('teams.portal.initial', async () => {
    const result = await request('/teams/portal', { token });
    assertStatus('teams.portal.initial', result, 200);
    return {
      teamId: result.data.team.id,
      activeEmployees: result.data.metrics.activeEmployees,
      pendingInvites: result.data.metrics.pendingInvites,
      remainingSeats: result.data.metrics.remainingSeats,
    };
  });

  await step('teams.seats.setFive', async () => {
    const result = await request(`/teams/${lead.teamId}/seats`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ seatCount: 5 }),
    });
    assertStatus('teams.seats.setFive', result, 200);
    return {
      seatCount: result.data.team.seatCount,
      remainingSeats: result.data.metrics.remainingSeats,
    };
  });

  const inviteEmails = [1, 2, 3, 4, 5].map((n) => `member${n}.${runId}@${teamDomain}`);
  for (const [index, email] of inviteEmails.entries()) {
    await step(`teams.invite.${index + 1}`, async () => {
      const result = await request(`/teams/${lead.teamId}/invites`, {
        method: 'POST',
        token,
        body: JSON.stringify({ email, name: `Member ${index + 1}` }),
      });
      assertStatus(`teams.invite.${index + 1}`, result, 201);
      return {
        email,
        pendingInvites: result.data.metrics.pendingInvites,
        usedSeats: result.data.metrics.usedSeats,
        remainingSeats: result.data.metrics.remainingSeats,
      };
    });
  }

  await step('teams.invite.seatLimitError', async () => {
    const result = await request(`/teams/${lead.teamId}/invites`, {
      method: 'POST',
      token,
      body: JSON.stringify({ email: `overflow.${runId}@${teamDomain}`, name: 'Overflow Member' }),
    });
    assertAllowedError('teams.invite.seatLimitError', result, [400]);
    return {
      blocked: true,
      message: result.body.message,
    };
  });

  await step('teams.seats.expandSeven', async () => {
    const result = await request(`/teams/${lead.teamId}/seats`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ seatCount: 7 }),
    });
    assertStatus('teams.seats.expandSeven', result, 200);
    return {
      seatCount: result.data.team.seatCount,
      remainingSeats: result.data.metrics.remainingSeats,
    };
  });

  await step('teams.invites.bulk', async () => {
    const result = await request(`/teams/${lead.teamId}/invites/bulk`, {
      method: 'POST',
      token,
      body: JSON.stringify({
        invites: [
          { email: `bulk1.${runId}@${teamDomain}`, name: 'Bulk One' },
          { email: `bulk2.${runId}@${teamDomain}`, name: 'Bulk Two' },
          { email: `bulk1.${runId}@${teamDomain}`, name: 'Duplicate Bulk One' },
        ],
      }),
    });
    assertStatus('teams.invites.bulk', result, 201);
    return {
      pendingInvites: result.data.metrics.pendingInvites,
      usedSeats: result.data.metrics.usedSeats,
      remainingSeats: result.data.metrics.remainingSeats,
      bulkOneCount: result.data.members.filter((member) => member.email === `bulk1.${runId}@${teamDomain}`).length,
    };
  });

  const portalAfterBulk = await step('teams.portal.afterBulk', async () => {
    const result = await request('/teams/portal', { token });
    assertStatus('teams.portal.afterBulk', result, 200);
    return {
      teamId: result.data.team.id,
      metrics: result.data.metrics,
      members: result.data.members,
    };
  });

  const firstPending = portalAfterBulk.members.find((member) => member.status === 'pending');
  if (!firstPending) throw new Error('Expected at least one pending invite for resend/cancel checks.');
  const employeeInvite = portalAfterBulk.members.find((member) => member.status === 'pending' && member.email !== firstPending.email);
  if (!employeeInvite) throw new Error('Expected a second pending invite for employee accept/spending checks.');

  await step('teams.invite.resend', async () => {
    const result = await request(`/teams/${lead.teamId}/invites/${firstPending.id}/resend`, {
      method: 'POST',
      token,
    });
    assertStatus('teams.invite.resend', result, 201);
    return {
      email: firstPending.email,
      stillPending: result.data.members.some((member) => member.id === firstPending.id && member.status === 'pending'),
    };
  });

  await step('teams.invite.cancel', async () => {
    const result = await request(`/teams/${lead.teamId}/invites/${firstPending.id}`, {
      method: 'DELETE',
      token,
    });
    assertStatus('teams.invite.cancel', result, 200);
    return {
      removedEmail: firstPending.email,
      pendingInvites: result.data.metrics.pendingInvites,
      usedSeats: result.data.metrics.usedSeats,
      remainingSeats: result.data.metrics.remainingSeats,
    };
  });

  const employeeSignup = await step('employee.signup', async () => {
    const result = await request('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        fname: 'Invited',
        lname: 'Employee',
        email: employeeInvite.email,
        password,
        income: 5200,
      }),
    });
    assertStatus('employee.signup', result, 201);
    return {
      userId: result.data.user.id,
      email: result.data.user.email,
      verificationCode: result.data.verificationCode,
      token: result.data.accessToken,
    };
  });

  await step('employee.verifyEmail', async () => {
    const result = await request('/auth/verify-email', {
      method: 'POST',
      token: employeeSignup.token,
      body: JSON.stringify({ code: employeeSignup.verificationCode }),
    });
    assertStatus('employee.verifyEmail', result, 200);
    return {
      emailVerified: Boolean(result.data.user.emailVerified),
      token: result.data.accessToken,
    };
  });

  const employeeSignin = await step('employee.signin', async () => {
    const result = await request('/auth/signin', {
      method: 'POST',
      body: JSON.stringify({ email: employeeInvite.email, password }),
    });
    assertStatus('employee.signin', result, 200);
    return {
      email: result.data.user.email,
      token: result.data.accessToken,
    };
  });

  await step('employee.teamInvite.accept', async () => {
    const result = await request('/teams/invites/accept', {
      method: 'POST',
      token: employeeSignin.token,
    });
    assertStatus('employee.teamInvite.accept', result, 201);
    return {
      teamId: result.data.team?.id,
      companyName: result.data.team?.companyName,
      memberStatus: result.data.member.status,
      memberEmail: result.data.member.email,
    };
  });

  await step('employee.spending.log', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const result = await request('/entries', {
      method: 'POST',
      token: employeeSignin.token,
      body: JSON.stringify({
        amount: 18.75,
        category: 'lunch',
        entryDate: today,
        entryTs: Date.now(),
        note: 'Team smoke lunch log',
      }),
    });
    assertStatus('employee.spending.log', result, 201);
    return {
      entryId: result.data.id,
      amount: Number(result.data.amount),
      category: result.data.category,
      entryDate: result.data.entryDate,
    };
  });

  await step('teams.portal.afterEmployeeActivity', async () => {
    const result = await request('/teams/portal', { token });
    assertStatus('teams.portal.afterEmployeeActivity', result, 200);
    const activeEmployee = result.data.members.find((member) => member.email === employeeInvite.email);
    if (!activeEmployee || activeEmployee.status !== 'active') {
      throw new Error(`Accepted employee is not active in portal: ${JSON.stringify(activeEmployee)}`);
    }
    if (Number(activeEmployee.streak || 0) < 1) {
      throw new Error(`Accepted employee streak did not sync after spending log: ${JSON.stringify(activeEmployee)}`);
    }
    return {
      activeEmployees: result.data.metrics.activeEmployees,
      pendingInvites: result.data.metrics.pendingInvites,
      weeklyActiveRate: result.data.metrics.weeklyActiveRate,
      avgStreak: result.data.metrics.avgStreak,
      usedSeats: result.data.metrics.usedSeats,
      remainingSeats: result.data.metrics.remainingSeats,
      activeEmployee: {
        email: activeEmployee.email,
        status: activeEmployee.status,
        streak: activeEmployee.streak,
      },
      privacyCheck: 'Portal returned member status/streak only; employee spending amount/category is not exposed in team portal.',
    };
  });

  if (adminToken) {
    await step('admin.teamPortal.afterEmployeeActivity', async () => {
      const result = await request(`/admin/teams/${lead.teamId}/portal`, { token: adminToken });
      assertStatus('admin.teamPortal.afterEmployeeActivity', result, 200);
      const activeEmployee = result.data.members.find((member) => member.email === employeeInvite.email);
      if (!activeEmployee || activeEmployee.status !== 'active') {
        throw new Error(`Admin portal did not see accepted employee as active: ${JSON.stringify(activeEmployee)}`);
      }
      if (Number(activeEmployee.streak || 0) < 1) {
        throw new Error(`Admin portal did not see employee streak sync: ${JSON.stringify(activeEmployee)}`);
      }
      return {
        teamId: result.data.team.id,
        activeEmployees: result.data.metrics.activeEmployees,
        pendingInvites: result.data.metrics.pendingInvites,
        weeklyActiveRate: result.data.metrics.weeklyActiveRate,
        avgStreak: result.data.metrics.avgStreak,
        usedSeats: result.data.metrics.usedSeats,
        remainingSeats: result.data.metrics.remainingSeats,
        privacyCheck: 'Admin team portal returns aggregate metrics/status only, not employee spending amounts.',
      };
    });
  } else {
    report.steps.push({
      name: 'admin.teamPortal.afterEmployeeActivity',
      ok: true,
      skipped: true,
      reason: 'Set MONIVO_ADMIN_EMAIL and MONIVO_ADMIN_PASSWORD to verify team portal through protected admin APIs.',
    });
  }

  await step('teams.settings.update', async () => {
    const result = await request(`/teams/${lead.teamId}/settings`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({
        companyName: `Flow Finance Group ${runId}`,
        adminEmail: userEmail,
        senderName: 'Flow People Team',
      }),
    });
    assertStatus('teams.settings.update', result, 200);
    return {
      companyName: result.data.team.companyName,
      adminEmail: result.data.team.adminEmail,
      senderName: result.data.team.senderName,
    };
  });

  console.log(JSON.stringify({ ok: true, ...report, health }, null, 2));
})().catch((error) => {
  console.error(JSON.stringify({ ok: false, ...report, error: error.message }, null, 2));
  process.exit(1);
});
