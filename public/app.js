/* ════════ DATA LAYER ════════ */

/* ════════ LANDING PREVIEW CALCULATOR ════════ */

// Memory-only store — no localStorage, every visit starts fresh
// ── API-backed cache — single source of truth ──────────────────
const _cache = { user:null, income:null, budget:null, streak:null, goals:[], entries:[], subscription:null, entitlements:null };
const _M = {};
const S = { g: (k, d) => d, s: () => {} };

const API_BASE = '/api/v1';
const CHECKOUT_RETURN_KEY = 'monivo_pending_checkout';
const BILLING_RETURN_KEY = 'monivo_pending_billing_return';

function apiMessageFromPayload(payload, fallback) {
  const data = payload?.data ?? payload ?? {};
  const message = data.message ?? payload?.error?.message ?? payload?.message ?? fallback;
  if (Array.isArray(message)) return message.join(', ');
  if (typeof message === 'string' && message.trim()) return message;
  return fallback;
}

function errorMessage(error, fallback) {
  return error && typeof error.message === 'string' && error.message.trim()
    ? error.message
    : fallback;
}

async function apiFetch(path, options = {}, _retried = false) {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...options.headers },
    ...options,
  });
  if (res.status === 401) {
    if (path === '/auth/signin' || path === '/auth/signup' || path === '/auth/forgot-password') {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(apiMessageFromPayload(err, `API error ${res.status}`));
    }
    if (path.startsWith('/auth/verify-email')) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(apiMessageFromPayload(err, `API error ${res.status}`));
    }
    if (!_retried) {
      const refreshed = await tryRefreshToken();
      if (refreshed) return apiFetch(path, options, true);
    }
    clearLocalCache(); gp('landing'); return null;
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    const apiError = new Error(apiMessageFromPayload(err, `API error ${res.status}`));
    apiError.status = res.status;
    apiError.code = err?.error?.code || err?.code || '';
    apiError.details = err?.error?.details || err?.details || null;
    if (res.status === 402 || apiError.code === 'PAYMENT_REQUIRED') {
      apiError.featureAccess = true;
      apiError.feature = apiError.details?.feature || featureForApiPath(path);
      apiError.requiredPlans = apiError.details?.requiredPlans || [];
      apiError.currentPlan = apiError.details?.plan || _cache.subscription?.plan || '';
      apiError.message = apiError.feature
        ? (featureInfo(apiError.feature)?.label || 'This feature') + ' needs a plan upgrade.'
        : 'This feature needs a plan upgrade.';
      showFeatureUpgradePrompt(apiError.feature, apiError.requiredPlans, apiError.currentPlan);
    }
    throw apiError;
  }
  if (res.status === 204) return null;
  const json = await res.json();
  return json.data ?? json;
}

async function tryRefreshToken() {
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: 'include' });
    return res.ok;
  } catch { return false; }
}

function clearLocalCache() {
  ['user','income','budget','streak','goals','entries','subscription','entitlements'].forEach(k => {
    _cache[k] = Array.isArray(_cache[k]) ? [] : null;
  });
  Object.keys(_M).forEach(k => delete _M[k]);
}

// ── Compatibility shims ──────────────────────────────────────────
function getUser()    { return _cache.user; }
function getIncome()  {
  if (!_cache.income) return { salary:0, side:0, passive:0, savings:0, invest:0 };
  return {
    salary:  Number(_cache.income.salary),
    side:    Number(_cache.income.side),
    passive: Number(_cache.income.passive),
    savings: Number(_cache.income.savingsGoal || 0),
    invest:  Number(_cache.income.investGoal  || 0),
  };
}
function getBudget()  {
  return {
    income: getTotalIncome(),
    categories: (_cache.budget ?? []).map(c => ({
      id: c.catId, name: c.name, group: c.groupType,
      key: c.catKey, amt: Number(c.amount), icon: c.icon,
      isDefault: c.isDefault,
      baseAmount: Number(c.baseAmount || c.amount || 0),
    })),
  };
}
function getEntries() {
  return (_cache.entries ?? []).map(e => ({
    id: e.id, amount: Number(e.amount), category: e.category,
    date: e.entryDate, ts: e.entryTs, note: e.note ?? '',
  }));
}
function getStreak()  { return _cache.streak ?? { days:0, lastLog:null, graceUsed:false }; }
function getTotalIncome() { const i=getIncome(); return (i.salary||0)+(i.side||0)+(i.passive||0); }
function totalIncome() { return getTotalIncome(); }



async function loadAndEnterApp() {
  const user = _cache.user || await apiFetch('/auth/me');
  if (!user) {
    clearLocalCache();
    gp('landing');
    return;
  }
  _cache.user = user;
  if (!user.emailVerified) {
    sendOtpAndVerify(function() { loadAndEnterApp(); });
    return;
  }
  const inviteParams = new URLSearchParams(window.location.search);
  if (inviteParams.get('teamInvite') === '1') {
    const invitedEmail = (inviteParams.get('email') || '').trim().toLowerCase();
    if (!invitedEmail || invitedEmail === String(user.email || '').trim().toLowerCase()) {
      window.location.assign('/teams.html?portal=1&teamInvite=1&teamEmail=' + encodeURIComponent(user.email));
      return;
    }
    showAuthToast('This team invitation was sent to a different email. Sign in using the invited email address.', 'error');
  }

  if (inviteParams.get('billing') === 'return') {
    try { await apiFetch('/payments/subscription/refresh', { method: 'POST' }); }
    catch (e) { console.warn('Could not refresh billing status from Stripe:', e); }
  }

  const bootstrap = await apiFetch('/app/bootstrap');
  if (bootstrap) {
    _cache.user = bootstrap.user ?? _cache.user;
    _cache.income = bootstrap.income;
    _cache.budget = bootstrap.budget ?? [];
    _cache.streak = bootstrap.streak;
    _cache.goals = bootstrap.goals ?? [];
    _cache.subscription = bootstrap.subscription;
    _cache.entitlements = bootstrap.entitlements;
    _cache.entries = bootstrap.entries?.items ?? [];
  }
  if (!_cache.user) {
    var btn = document.querySelector('.auth-btn[disabled]');
    if (btn) { btn.disabled = false; btn.textContent = btn.textContent.replace('…','') || 'Sign in →'; }
    clearLocalCache(); gp('landing'); return;
  }
  if (redirectToPendingCheckout()) return;
  const shouldRestoreBilling = consumeBillingReturn();
  await enterApp();
  if (shouldRestoreBilling) {
    tab('profile');
    openSubscriptionModal();
    showSubscriptionMessage('Billing portal closed. Your subscription details are refreshed here.');
    return;
  }
  const returnTo = new URLSearchParams(window.location.search).get('returnTo');
  if (returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')) {
    try {
      const target = new URL(returnTo, window.location.origin);
      const feature = FEATURE_PATHS[target.pathname];
      if (feature) {
        if (hasFeature(feature)) {
          window.location.assign(target.pathname + target.search + target.hash);
        } else {
          canOpenFeaturePath(target.pathname);
        }
        return;
      }
    } catch { /* Keep the normal dashboard destination for an invalid return path. */ }
  }
}

async function refreshSubscription() {
  var subscription = await apiFetch('/payments/subscription');
  _cache.subscription = subscription;
  renderSubscriptionUI();
  return subscription;
}

function subscriptionPlanLabel(subscription) {
  if (!subscription) return 'Free trial';
  var detail = subscription.subscription || {};
  var plan = (detail.plan || subscription.plan || 'free').toString().toLowerCase();
  if (plan === 'premium') return 'Premium';
  if (plan === 'pro') return 'Pro';
  if (plan === 'free') return 'Free trial';
  return plan.charAt(0).toUpperCase() + plan.slice(1);
}

function subscriptionStatusLabel(subscription) {
  if (!subscription) return 'Trial';
  var detail = subscription.subscription || {};
  var status = (subscription.status || 'trial').toString().replace(/_/g, ' ');
  if (['canceled', 'cancelled', 'expired'].includes(status.toLowerCase())) {
    return status.charAt(0).toUpperCase() + status.slice(1);
  }
  if (detail.cancelAtPeriodEnd || subscription.cancelAtPeriodEnd) return 'Cancels at period end';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function subscriptionBillingLabel(subscription) {
  if (!subscription) return 'Not set';
  var detail = subscription.subscription || {};
  var billing = detail.billing || subscription.billing;
  if (!billing) return 'Not set';
  return billing === 'annual' ? 'Annual' : 'Monthly';
}

function formatSubscriptionDate(value) {
  var ts = Date.parse(value || '');
  if (!Number.isFinite(ts)) return '';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function isPaidSubscription(subscription) {
  var detail = subscription && subscription.subscription ? subscription.subscription : {};
  var detailStatus = String(detail.status || subscription?.status || '').toLowerCase();
  var plan = String(detail.plan || subscription?.plan || '').toLowerCase();
  return !!detail.provider && !['trial', 'free'].includes(plan) && ['active', 'trialing'].includes(detailStatus);
}

const FEATURE_PATHS = {
  '/true-cost.html': 'true_cost_full',
  '/ocr.html': 'receipt_ocr',
  '/bills.html': 'bill_calendar',
  '/couples.html': 'couples_household',
};

function featureInfo(feature) {
  return _cache.entitlements?.features?.[feature] || null;
}

function hasFeature(feature) {
  return Boolean(featureInfo(feature)?.allowed);
}

function upgradePlanForFeature(feature) {
  var required = Array.isArray(arguments[1]) ? arguments[1] : (featureInfo(feature)?.requiredPlans || []);
  var current = arguments[2] || _cache.subscription?.plan || '';
  var teamPlans = ['starter', 'growth', 'enterprise'];
  if (teamPlans.indexOf(current) !== -1) {
    var currentIndex = teamPlans.indexOf(current);
    return teamPlans.find(function(plan) { return teamPlans.indexOf(plan) > currentIndex && required.indexOf(plan) !== -1; }) || null;
  }
  if (required.indexOf('pro') !== -1) return 'pro';
  if (required.indexOf('premium') !== -1) return 'premium';
  return required[0] || (['couples_household', 'bank_sync'].indexOf(feature) !== -1 ? 'premium' : 'pro');
}

function featureForApiPath(path) {
  var value = String(path || '').split('?')[0];
  if (value.indexOf('/ai/') !== -1) return 'ai_recommendations';
  if (value.indexOf('/receipt-logging/') !== -1) return 'receipt_ocr';
  if (value.indexOf('/bill-calendar') !== -1) return 'bill_calendar';
  if (value.indexOf('/couples') !== -1) return 'couples_household';
  if (value.indexOf('/plaid') !== -1) return 'bank_sync';
  return null;
}

function featureUpgradeCopy(feature) {
  var info = featureInfo(feature);
  var defaults = {
    ai_recommendations: ['AI recommendations', 'Get personalized insights and ask questions about your spending.'],
    bank_sync: ['Bank sync', 'Connect your accounts to keep transactions and balances in sync.'],
    bill_calendar: ['Bill calendar', 'Plan upcoming bills and see payment reminders in one place.'],
    receipt_ocr: ['Receipt photo logging', 'Capture a receipt and add the expense without typing it in.'],
    true_cost_full: ['True Cost insights', 'See the full long-term impact behind a purchase.'],
    couples_household: ['Couples and household mode', 'Build a shared household budget with separate personal privacy.'],
  };
  var fallback = defaults[feature] || ['Unlock this feature', 'Choose a MONIVO plan that includes this feature.'];
  return { title: info?.label || fallback[0], description: info?.description || fallback[1] };
}

function showFeatureUpgradePrompt(feature, requiredPlans, currentPlan) {
  var modal = document.getElementById('feature-upgrade-modal');
  if (!modal) return;
  var copy = featureUpgradeCopy(feature);
  var plan = upgradePlanForFeature(feature, requiredPlans, currentPlan);
  var current = String(currentPlan || _cache.subscription?.plan || 'trial');
  var activeTeamPlan = ['starter', 'growth', 'enterprise'].indexOf(current) !== -1;
  var planLabel = plan ? plan.charAt(0).toUpperCase() + plan.slice(1) : null;
  var title = document.getElementById('upgrade-modal-title');
  var description = document.getElementById('upgrade-modal-description');
  var badge = document.getElementById('upgrade-modal-badge');
  var currentLabel = document.getElementById('upgrade-modal-current');
  var button = document.getElementById('upgrade-modal-cta');
  var secondary = document.getElementById('upgrade-modal-secondary');
  if (title) title.textContent = 'Unlock ' + copy.title;
  if (description) description.textContent = copy.description;
  if (badge) badge.textContent = planLabel ? 'Included with ' + planLabel : 'Plan availability';
  if (currentLabel) currentLabel.textContent = activeTeamPlan
    ? 'Your team is currently on ' + current + '. Ask the team administrator about changing plans.'
    : 'Your current access: ' + current + '. Compare plans and choose the billing option that works for you.';
  if (button) {
    button.textContent = !getUser() ? 'Create an account' : activeTeamPlan ? 'View team plan options' : isPaidSubscription(_cache.subscription) ? 'Manage my plan' : plan ? 'Explore ' + planLabel : 'Contact MONIVO';
    button.dataset.plan = plan || '';
    button.dataset.feature = feature || '';
    button.dataset.team = activeTeamPlan ? 'true' : 'false';
    button.dataset.contact = plan ? 'false' : 'true';
  }
  if (secondary) secondary.textContent = getUser() ? 'Compare all plans' : 'Sign in instead';
  modal.classList.add('on');
}

function continueFeatureUpgrade() {
  var button = document.getElementById('upgrade-modal-cta');
  if (!button) return;
  var plan = button.dataset.plan || 'pro';
  if (!getUser()) {
    rememberCheckout(checkoutUrlFor(plan));
    mclose('feature-upgrade-modal');
    gp('signup');
    return;
  }
  if (button.dataset.team === 'true') {
    window.location.assign('/teams.html?portal=1');
    return;
  }
  if (button.dataset.contact === 'true') {
    window.location.assign('mailto:info@monivo.ai?subject=Feature%20access%20question');
    return;
  }
  mclose('feature-upgrade-modal');
  if (isPaidSubscription(_cache.subscription)) {
    manageSubscription();
    return;
  }
  gotoPayment(plan);
}

function secondaryFeatureUpgradeAction() {
  mclose('feature-upgrade-modal');
  if (!getUser()) {
    gp('signin');
    return;
  }
  gp('landing');
  setTimeout(function() {
    document.getElementById('pricing')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 120);
}

function requireFeature(feature) {
  if (!feature) return true;
  if (!getUser()) {
    showFeatureUpgradePrompt(feature);
    return false;
  }
  if (hasFeature(feature)) return true;
  showFeatureUpgradePrompt(feature);
  return false;
}

function canOpenFeaturePath(pathname) {
  return requireFeature(FEATURE_PATHS[pathname]);
}

function openFeaturePage(pathname) {
  if (!getUser()) {
    const target = new URL(pathname, window.location.origin);
    if (target.origin !== window.location.origin) return;
    window.location.assign('/?signin=1&returnTo=' + encodeURIComponent(target.pathname + target.search + target.hash));
    return;
  }
  if (canOpenFeaturePath(pathname)) location.href = pathname;
}

function renderSubscriptionUI() {
  var subscription = _cache.subscription;
  var detail = subscription && subscription.subscription ? subscription.subscription : {};
  var paid = isPaidSubscription(subscription);
  var plan = subscriptionPlanLabel(subscription);
  var status = subscriptionStatusLabel(subscription);
  var billing = subscriptionBillingLabel(subscription);
  var provider = detail.provider ? detail.provider.toString().toUpperCase() : 'MONIVO';
  var period = formatSubscriptionDate(subscription && (detail.currentPeriodEnd || subscription.currentPeriodEnd || subscription.trialEndsAt));
  var title = paid ? plan + ' plan' : plan;
  var cancelAtPeriodEnd = Boolean(detail.cancelAtPeriodEnd || (subscription && subscription.cancelAtPeriodEnd));
  var meta = paid
    ? status + ' - ' + billing + (period ? ' - ' + (cancelAtPeriodEnd ? 'ends ' : 'renews ') + period : '')
    : (period ? 'Trial ends ' + period : 'Choose a plan to unlock Pro features');

  var pill = document.getElementById('subscription-pill');
  if (pill) {
    pill.textContent = paid ? plan : 'Plan';
    pill.classList.toggle('active', paid);
  }
  var card = document.getElementById('subscription-card');
  if (card) card.classList.toggle('active', paid);
  var titleEl = document.getElementById('subscription-title');
  if (titleEl) titleEl.textContent = title;
  var metaEl = document.getElementById('subscription-meta');
  if (metaEl) metaEl.textContent = meta;
  setText('sub-detail-plan', plan);
  setText('sub-detail-status', status);
  setText('sub-detail-billing', billing);
  setText('sub-detail-provider', provider);
  setText('sub-detail-period', period || 'Not available');
  var manageBtn = document.getElementById('sub-manage-btn');
  if (manageBtn) manageBtn.textContent = paid ? 'Manage billing' : 'Choose a plan';
  var cancelBtn = document.getElementById('sub-cancel-btn');
  if (cancelBtn) cancelBtn.style.display = paid ? 'block' : 'none';
  renderProfile();
}

function setText(id, value) {
  var el = document.getElementById(id);
  if (el) el.textContent = value;
}

function formatProfileDate(value) {
  var ts = Date.parse(value || '');
  if (!Number.isFinite(ts)) return '-';
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function renderProfile() {
  var u = getUser();
  var subscription = _cache.subscription;
  var detail = subscription && subscription.subscription ? subscription.subscription : {};
  var paid = isPaidSubscription(subscription);
  var fullName = u ? [u.fname, u.lname].filter(Boolean).join(' ').trim() : '';
  var initials = u ? (u.initials || ((u.fname || 'U')[0] + (u.lname ? u.lname[0] : '')).toUpperCase()) : 'U';
  var plan = subscriptionPlanLabel(subscription);
  var status = subscriptionStatusLabel(subscription);
  var billing = subscriptionBillingLabel(subscription);
  var provider = detail.provider ? detail.provider.toString().toUpperCase() : 'MONIVO';
  var period = formatSubscriptionDate(subscription && (detail.currentPeriodEnd || subscription.currentPeriodEnd || subscription.trialEndsAt));

  setText('profile-avatar', initials || 'U');
  setText('profile-name', fullName || 'User');
  setText('profile-email', u && u.email ? u.email : '-');
  setText('profile-fname', u && u.fname ? u.fname : '-');
  setText('profile-lname', u && u.lname ? u.lname : '-');
  setText('profile-email-detail', u && u.email ? u.email : '-');
  setText('profile-email-status', u && u.emailVerified ? 'Verified' : 'Not verified');
  setText('profile-created', u && u.createdAt ? formatProfileDate(u.createdAt) : '-');
  setText('profile-sub-plan', paid ? plan : plan);
  setText('profile-sub-status', status);
  setText('profile-sub-billing', billing);
  setText('profile-sub-provider', provider);
  setText('profile-sub-period', period || '-');
  setText('profile-entry-count', String((_cache.entries || []).length));
  setText('profile-budget-count', String((_cache.budget || []).length));
  setText('profile-goal-count', String((_cache.goals || []).length));

  var verifiedBadge = document.getElementById('profile-verified-badge');
  if (verifiedBadge) {
    verifiedBadge.textContent = u && u.emailVerified ? 'Verified email' : 'Email not verified';
    verifiedBadge.classList.toggle('ok', !!(u && u.emailVerified));
  }
  var planBadge = document.getElementById('profile-plan-badge');
  if (planBadge) {
    planBadge.textContent = paid ? plan + ' active' : plan;
    planBadge.classList.toggle('ok', paid);
  }
}

function openProfileModal() {
  var u = getUser() || {};
  var msg = document.getElementById('profile-modal-msg');
  if (msg) {
    msg.style.display = 'none';
    msg.classList.remove('danger');
    msg.textContent = '';
  }
  var fname = document.getElementById('pm-fname');
  var lname = document.getElementById('pm-lname');
  var email = document.getElementById('pm-email');
  if (fname) fname.value = u.fname || '';
  if (lname) lname.value = u.lname || '';
  if (email) email.value = u.email || '';
  document.getElementById('profile-modal').classList.add('on');
}

async function saveProfile() {
  var fname = (document.getElementById('pm-fname')?.value || '').trim();
  var lname = (document.getElementById('pm-lname')?.value || '').trim();
  var email = (document.getElementById('pm-email')?.value || '').trim();
  var msg = document.getElementById('profile-modal-msg');
  if (!fname) {
    if (msg) {
      msg.textContent = 'First name is required.';
      msg.classList.add('danger');
      msg.style.display = 'block';
    }
    return;
  }
  if (!email || !email.includes('@')) {
    if (msg) {
      msg.textContent = 'Please enter a valid email.';
      msg.classList.add('danger');
      msg.style.display = 'block';
    }
    return;
  }

  try {
    var oldEmail = getUser()?.email || '';
    var updated = await apiFetch('/users/me', {
      method: 'PATCH',
      body: JSON.stringify({ fname, lname, email }),
    });
    _cache.user = updated;
    refreshUserChrome();
    renderProfile();
    mclose('profile-modal');
    showAuthToast(email !== oldEmail
      ? 'Profile saved. Please verify your new email.'
      : 'Profile saved.', 'success');
    if (email !== oldEmail) sendOtpAndVerify(function() { loadAndEnterApp(); });
  } catch (e) {
    if (msg) {
      msg.textContent = errorMessage(e, 'Could not save profile.');
      msg.classList.add('danger');
      msg.style.display = 'block';
    }
  }
}

function openSubscriptionModal() {
  renderSubscriptionUI();
  loadSubscriptionInvoices();
  var err = document.getElementById('sub-modal-error');
  if (err) {
    err.style.display = 'none';
    err.textContent = '';
  }
  var modal = document.getElementById('subscription-modal');
  if (modal) modal.classList.add('on');
}

async function loadSubscriptionInvoices() {
  var list = document.getElementById('subscription-invoice-list');
  if (!list) return;
  list.textContent = 'Loading invoices…';
  try {
    var invoices = await apiFetch('/billing/invoices');
    if (!Array.isArray(invoices) || !invoices.length) {
      list.innerHTML = '<span class="invoice-muted">No MONIVO invoices yet.</span>';
      return;
    }
    list.innerHTML = invoices.map(function(invoice) {
      var amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: invoice.currency || 'USD' }).format(Number(invoice.totalCents || 0) / 100);
      var date = invoice.issuedAt ? new Date(invoice.issuedAt).toLocaleDateString() : '—';
      return '<div class="subscription-invoice-row"><span>' + htmlEscape(invoice.invoiceNumber) + ' · ' + htmlEscape(date) + '</span><span>' + htmlEscape(amount) + '</span><a href="' + htmlEscape(invoice.invoiceUrl) + '" target="_blank" rel="noopener">View</a></div>';
    }).join('');
  } catch (error) {
    list.innerHTML = '<span class="invoice-muted">' + htmlEscape(error.message || 'Invoice history is unavailable.') + '</span>';
  }
}

function showSubscriptionMessage(message, danger) {
  var err = document.getElementById('sub-modal-error');
  if (!err) return;
  err.textContent = message;
  err.classList.toggle('danger', !!danger);
  err.style.display = 'block';
}

async function manageSubscription() {
  var subscription = _cache.subscription;
  var detail = subscription && subscription.subscription ? subscription.subscription : {};
  if (!isPaidSubscription(subscription)) {
    rememberCheckout(checkoutUrlFor('pro'));
    gotoPayment('pro');
    return;
  }
  var provider = (detail.provider || subscription.provider || '').toLowerCase();
  var currentReturnUrl = new URL(window.location.href);
  currentReturnUrl.searchParams.set('billing', 'return');
  if (provider === 'stripe_team') {
    rememberBillingReturn();
    var teamBillingWindow = window.open('about:blank', '_blank');
    if (teamBillingWindow) { try { teamBillingWindow.opener = null; } catch (e) {} }
    try {
      var teamPortal = await apiFetch('/teams/portal');
      var team = teamPortal && teamPortal.team ? teamPortal.team : {};
      if (!team.id) throw new Error('Could not identify the subscribed team.');
      var teamBilling = await apiFetch('/teams/' + encodeURIComponent(team.id) + '/billing-portal', {
        method: 'POST', body: JSON.stringify({ returnUrl: currentReturnUrl.toString() }),
      });
      if (!teamBilling || !teamBilling.url) throw new Error('Stripe billing portal is unavailable.');
      if (teamBillingWindow) teamBillingWindow.location = teamBilling.url;
      else {
        clearBillingReturn();
        showSubscriptionMessage('Your browser blocked the billing tab. Allow pop-ups for MONIVO and try again.', true);
      }
    } catch (e) {
      clearBillingReturn();
      if (teamBillingWindow) teamBillingWindow.close();
      showSubscriptionMessage(e.message || 'Only the team subscription owner can manage team billing.', true);
    }
    return;
  }
  if (provider === 'stripe') {
    rememberBillingReturn();
    var billingWindow = window.open('about:blank', '_blank');
    if (billingWindow) { try { billingWindow.opener = null; } catch (e) {} }
    try {
      var portal = await apiFetch('/payments/portal', {
        method: 'POST', body: JSON.stringify({ returnUrl: currentReturnUrl.toString() }),
      });
      if (portal && portal.url) {
        if (!billingWindow) throw new Error('Your browser blocked the billing tab. Allow pop-ups for MONIVO and try again.');
        billingWindow.location = portal.url;
        showSubscriptionMessage('Billing portal opened in a new tab. Finish changes there, then come back to this MONIVO tab.');
      } else showSubscriptionMessage('Billing portal is not configured yet.', true);
    } catch (e) {
      clearBillingReturn();
      if (billingWindow) billingWindow.close();
      showSubscriptionMessage(e.message || 'Could not open billing portal.', true);
    }
    return;
  }
  showSubscriptionMessage('PayPal billing can be managed from your PayPal subscriptions page.');
}

async function cancelSubscription() {
  var subscription = _cache.subscription;
  if (!isPaidSubscription(subscription)) return;
  var detail = subscription && subscription.subscription ? subscription.subscription : {};
  if ((detail.provider || subscription.provider || '').toLowerCase() === 'stripe_team') {
    await manageSubscription();
    return;
  }
  showConfirmModal({
    title: 'Cancel subscription?',
    message: 'Stripe plans stay active until the paid period ends.',
    confirmText: 'Cancel subscription',
    confirmClass: 'modal-danger',
    onConfirm: submitSubscriptionCancellation,
  });
}

async function submitSubscriptionCancellation() {
  var btn = document.getElementById('sub-cancel-btn');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Cancelling...';
  }
  try {
    await apiFetch('/payments/cancel', { method: 'POST' });
    await refreshSubscription();
    showSubscriptionMessage('Subscription cancellation request saved.');
  } catch (e) {
    showSubscriptionMessage(e.message || 'Could not cancel subscription.', true);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Cancel subscription';
    }
  }
}

async function fetchAllEntries(from, to) {
  var all = [];
  var cursor = null;
  do {
    var params = new URLSearchParams({ from: from, to: to, limit: '200' });
    if (cursor !== null) params.set('cursor', String(cursor));
    var page = await apiFetch('/entries?' + params.toString());
    var items = Array.isArray(page) ? page : (page && page.items) || [];
    all = all.concat(items);
    cursor = Array.isArray(page) ? null : page && page.nextCursor;
  } while (cursor !== null && cursor !== undefined);
  return all;
}

function getDefaultBudget(income=0) {
  const i = income || 4000;
  return [
    // FIXED
    {id:'rent',   name:'Rent / Mortgage', group:'fixed',    key:'rent',        amt: Math.round(i*.30), icon:'🏠'},
    {id:'util',   name:'Utilities',       group:'fixed',    key:'utilities',   amt: Math.round(i*.05), icon:'💡'},
    {id:'insure', name:'Insurance',       group:'fixed',    key:'insurance',   amt: Math.round(i*.04), icon:'🛡️'},
    {id:'car',    name:'Car payment',     group:'fixed',    key:'car',         amt: 0,                  icon:'🚗'},
    {id:'phone',  name:'Phone bill',      group:'fixed',    key:'other',       amt: 80,                 icon:'📱'},
    {id:'subs',   name:'Subscriptions',   group:'fixed',    key:'subscriptions',amt:60,                icon:'🔁'},
    {id:'bank',   name:'Bank fees / loans',group:'fixed',   key:'bank',        amt: 0,                  icon:'🏦'},
    // VARIABLE
    {id:'groc',   name:'Groceries',       group:'variable', key:'groceries',   amt: Math.round(i*.12), icon:'🛒'},
    {id:'dining', name:'Dining & coffee', group:'variable', key:'dining',      amt: Math.round(i*.07), icon:'☕'},
    {id:'gas',    name:'Gas / fuel',      group:'variable', key:'gas',         amt: Math.round(i*.04), icon:'⛽'},
    {id:'trans',  name:'Transport',       group:'variable', key:'transport',   amt: Math.round(i*.03), icon:'🚌'},
    {id:'health', name:'Health & medical',group:'variable', key:'health',      amt: Math.round(i*.03), icon:'💊'},
    {id:'shop',   name:'Shopping',        group:'variable', key:'shopping',    amt: Math.round(i*.05), icon:'🛍'},
    {id:'fun',    name:'Entertainment',   group:'variable', key:'fun',         amt: Math.round(i*.04), icon:'🎉'},
    {id:'personal',name:'Personal care',  group:'variable', key:'other',       amt: Math.round(i*.02), icon:'✂️'},
    // FINANCIAL
    {id:'savings', name:'Savings',         group:'financial',key:'savings',     amt: Math.round(i*.10), icon:'💰'},
    {id:'invest',  name:'Investments',     group:'financial',key:'investments', amt: Math.round(i*.05), icon:'📈'},
    {id:'debt',    name:'Debt paydown',    group:'financial',key:'debt',        amt: 0,                  icon:'📉'},
  ];
}

/* Cat key → budget category mapping */
const CAT_TO_KEY = {
  coffee:'dining', lunch:'dining', groceries:'groceries', transport:'trans',
  shopping:'shop', health:'health', fun:'fun', utilities:'util',
  rent:'rent', savings:'savings', investments:'invest',
  gas:'gas', other:'personal', debt:'debt', subscriptions:'subs',
  insurance:'insure', car:'car', bank:'bank'
};
const CAT_LABELS = {
  coffee:'Coffee', lunch:'Lunch', groceries:'Groceries', transport:'Transport',
  shopping:'Shopping', health:'Health', fun:'Fun', utilities:'Utilities',
  rent:'Rent', savings:'Savings', investments:'Investments', gas:'Gas',
  other:'Other', debt:'Debt', subscriptions:'Subscriptions',
  insurance:'Insurance', car:'Car', bank:'Bank fees', dining:'Dining'
};

/* ════════ DATE HELPERS ════════ */
const ds = (d=new Date()) => d.toISOString().slice(0,10);
const today = () => ds();
const daysInMonth = (y=new Date().getFullYear(), m=new Date().getMonth()) => new Date(y,m+1,0).getDate();
const daysRemainingInMonth = () => { const n=new Date(); return daysInMonth(n.getFullYear(),n.getMonth()) - n.getDate() + 1; };
const dayOfMonth = () => new Date().getDate();

function dailyAllowance() {
  const bgt = getBudget();
  const totalMonthly = bgt.categories.reduce((s,c)=>s+c.amt,0);
  const days = daysInMonth();
  return totalMonthly / days;
}

function variableDailyAllowance() {
  /* Variable + financial categories divided by days, minus spent today */
  const bgt = getBudget();
  const variableMonthly = bgt.categories.filter(c=>c.group==='variable').reduce((s,c)=>s+c.amt,0);
  const days = daysInMonth();
  return variableMonthly / days;
}

function monthEntries() {
  const n = new Date();
  const prefix = `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}`;
  return getEntries().filter(e => e.date.startsWith(prefix));
}

/* ════════ AUTH ════════ */
var FLEX_PAGES = ['signup','signin','scan','payment','verify','forgot'];
function gp(name) {
  var el = document.getElementById('page-'+name);
  if (!el) {
    if (typeof showComingSoon === 'function') {
      showComingSoon(name.charAt(0).toUpperCase() + name.slice(1));
    } else {
      console.warn('Page not found and ComingSoonModal not loaded:', name);
    }
    return;
  }

  document.querySelectorAll('.page').forEach(function(p) {
    p.classList.remove('active');
    p.style.display = '';
  });

  el.classList.add('active');
  if (FLEX_PAGES.indexOf(name) !== -1) el.style.display = 'flex';
  refreshUserChrome();
  window.scrollTo(0,0);
}

function normalizeInternalNavigation() {
  document.querySelectorAll('a[target="_blank"]').forEach(function(link) {
    try {
      var url = new URL(link.getAttribute('href') || '', location.href);
      if (url.origin === location.origin) link.removeAttribute('target');
    } catch(e) {}
  });
}

document.addEventListener('click', function(e) {
  var link = e.target.closest && e.target.closest('a[href]');
  if (!link) return;
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;

  var rawHref = link.getAttribute('href') || '';
  if (!rawHref || rawHref.charAt(0) === '#') return;

  var url;
  try { url = new URL(rawHref, location.href); } catch(err) { return; }
  if (url.origin !== location.origin) return;

  e.preventDefault();
  if (url.pathname === location.pathname && url.search === location.search && url.hash) {
    location.hash = url.hash;
    return;
  }
  if (!canOpenFeaturePath(url.pathname)) return;
  location.assign(url.pathname + url.search + url.hash);
});

function refreshUserChrome() {
  var u = getUser();
  var signinBtn = document.getElementById('landing-signin-btn');
  var signupBtn = document.getElementById('landing-signup-btn');
  var dashBtn = document.getElementById('landing-dashboard-btn');
  var mobileSigninBtn = document.getElementById('mobile-signin-btn');
  var mobileSignupBtn = document.getElementById('mobile-signup-btn');
  var topUser = document.getElementById('top-user');
  var av = document.getElementById('av');

  if (signinBtn) signinBtn.style.display = u ? 'none' : '';
  if (signupBtn) signupBtn.style.display = u ? 'none' : '';
  if (dashBtn) dashBtn.style.display = u ? '' : 'none';
  if (mobileSigninBtn) mobileSigninBtn.style.display = u ? 'none' : '';
  if (mobileSignupBtn) mobileSignupBtn.style.display = u ? '' : '';

  if (av && u) av.textContent = u.initials || (u.fname ? u.fname[0] : 'U');
  if (topUser) {
    topUser.textContent = u ? ((u.fname || 'User') + (u.email ? ' · ' + u.email : '')) : '';
    topUser.title = u?.email || '';
  }
  refreshLandingCtas();
  updateLandingHealthScore();
}

function handleLandingCta(el) {
  var u = getUser();
  if (u) {
    loadAndEnterApp();
    return;
  }
  gp('signup');
}

function refreshLandingCtas() {
  var u = getUser();
  document.querySelectorAll('.auth-cta,.auth-cta-secondary,.auth-cta-link').forEach(function(el) {
    if (!el.dataset.defaultText) el.dataset.defaultText = el.textContent.trim();
    if (u) {
      if (el.classList.contains('auth-cta-link')) {
        el.textContent = 'Open your dashboard →';
      } else if (el.classList.contains('auth-cta-secondary')) {
        el.textContent = 'Continue to dashboard →';
      } else {
        el.textContent = 'Dashboard';
      }
      el.setAttribute('aria-label', 'Open dashboard');
    } else {
      el.textContent = el.dataset.defaultText;
      el.removeAttribute('aria-label');
    }
  });
  document.querySelectorAll('.auth-note').forEach(function(el) {
    if (!el.dataset.defaultText) el.dataset.defaultText = el.textContent.trim();
    el.textContent = u
      ? 'Signed in - continue to your dashboard and daily number'
      : el.dataset.defaultText;
  });
}

function checkoutUrlFor(plan) {
  var targetPlan = plan === 'premium' ? 'premium' : 'pro';
  return '/checkout/?plan=' + encodeURIComponent(targetPlan) + '&billing=' + (_billingAnnual ? 'annual' : 'monthly');
}

function rememberCheckout(url) {
  try { sessionStorage.setItem(CHECKOUT_RETURN_KEY, url); } catch(e) {}
}

function redirectToPendingCheckout() {
  var url = '';
  try { url = sessionStorage.getItem(CHECKOUT_RETURN_KEY) || ''; } catch(e) {}
  if (!url) return false;
  try { sessionStorage.removeItem(CHECKOUT_RETURN_KEY); } catch(e) {}
  window.location.href = url;
  return true;
}

function rememberBillingReturn() {
  try { sessionStorage.setItem(BILLING_RETURN_KEY, '1'); } catch(e) {}
}

function consumeBillingReturn() {
  try {
    var params = new URLSearchParams(window.location.search);
    if (params.get('billing') === 'return') {
      params.delete('billing');
      history.replaceState({}, '', window.location.pathname + (params.toString() ? '?' + params.toString() : '') + window.location.hash);
      return true;
    }
  } catch(e) {}
  try {
    var value = sessionStorage.getItem(BILLING_RETURN_KEY);
    sessionStorage.removeItem(BILLING_RETURN_KEY);
    return value === '1';
  } catch(e) {
    return false;
  }
}

function clearBillingReturn() {
  try { sessionStorage.removeItem(BILLING_RETURN_KEY); } catch(e) {}
}

async function refreshBillingWhenPortalCloses() {
  try {
    if (sessionStorage.getItem(BILLING_RETURN_KEY) !== '1') return;
    sessionStorage.removeItem(BILLING_RETURN_KEY);
    await apiFetch('/payments/subscription/refresh', { method: 'POST' });
    window.location.reload();
  } catch (e) {
    console.warn('Could not refresh billing after returning from the portal:', e);
  }
}

window.addEventListener('focus', refreshBillingWhenPortalCloses);

function clampScore(value) {
  return Math.min(Math.max(Math.round(value || 0), 0), 100);
}

function scoreColor(value) {
  return value >= 70 ? 'var(--teal)' : value >= 45 ? 'var(--gold)' : 'var(--red)';
}

function setLandingFactor(key, value) {
  var bar = document.getElementById('landing-' + key + '-bar');
  var val = document.getElementById('landing-' + key + '-val');
  var score = clampScore(value);
  if (bar) {
    bar.style.width = score + '%';
    bar.style.background = scoreColor(score);
  }
  if (val) val.textContent = score;
}

function resetLandingHealthScore() {
  var scoreEl = document.getElementById('landing-health-score');
  if (!scoreEl) return;
  scoreEl.textContent = '78';
  var ring = document.getElementById('landing-health-ring');
  if (ring) {
    ring.setAttribute('stroke-dasharray', '364');
    ring.setAttribute('stroke-dashoffset', '82');
  }
  setLandingFactor('savings', 82);
  setLandingFactor('spending', 71);
  setLandingFactor('subscription', 65);
  setLandingFactor('cashflow', 88);
  var note = document.getElementById('landing-health-note');
  if (note) note.textContent = 'Score updates every time you log a transaction';
}

function updateLandingHealthScore() {
  if (!getUser()) {
    resetLandingHealthScore();
    return;
  }
  var scoreEl = document.getElementById('landing-health-score');
  if (!scoreEl) return;

  var result = calcHealthScore();
  var score = clampScore(result.score);
  var ring = document.getElementById('landing-health-ring');
  var circ = 2 * Math.PI * 58;
  scoreEl.textContent = score;
  if (ring) {
    ring.setAttribute('stroke-dasharray', circ.toFixed(1));
    ring.setAttribute('stroke-dashoffset', (circ - (score / 100) * circ).toFixed(1));
  }

  var inc = getTotalIncome();
  var bgt = getBudget();
  var entries = getEntries();
  var mtd = monthEntries();
  var totalMonthly = bgt.categories.reduce(function(sum, c) { return sum + c.amt; }, 0);
  var finMonthly = bgt.categories.filter(function(c) { return c.group === 'financial'; }).reduce(function(sum, c) { return sum + c.amt; }, 0);
  var subsMonthly = bgt.categories.filter(function(c) {
    return c.key === 'subscriptions' || c.id === 'subs' || c.name.toLowerCase().includes('subscription');
  }).reduce(function(sum, c) { return sum + c.amt; }, 0);
  var mtdSpent = mtd.reduce(function(sum, e) { return sum + e.amount; }, 0);
  var expectedSpend = totalMonthly * (dayOfMonth() / daysInMonth());
  var savingsStrength = inc > 0 ? (finMonthly / inc) * 500 : 0;
  var spendingDiscipline = expectedSpend > 0 && mtdSpent > 0
    ? 100 - Math.max(0, (mtdSpent / expectedSpend) - 1) * 180 - Math.max(0, 1 - (mtdSpent / expectedSpend)) * 20
    : entries.length ? 70 : 45;
  var subscriptionLoad = inc > 0
    ? 100 - (subsMonthly / inc) * 900
    : subsMonthly > 0 ? 65 : 85;
  var cashflowStability = inc > 0
    ? ((inc - totalMonthly) / inc) * 180 + 55
    : 45;

  setLandingFactor('savings', savingsStrength);
  setLandingFactor('spending', spendingDiscipline);
  setLandingFactor('subscription', subscriptionLoad);
  setLandingFactor('cashflow', cashflowStability);

  var note = document.getElementById('landing-health-note');
  if (note) {
    note.textContent = entries.length
      ? 'Your live score, calculated from your income, budget, streak, and logged spending'
      : 'Your live score, calculated from your saved income and budget';
  }
}

var authToastTmr = null;
function showAuthToast(message, tone) {
  var toast = document.getElementById('auth-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'auth-toast';
    toast.className = 'auth-toast';
    document.body.appendChild(toast);
  }
  toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  toast.setAttribute('aria-live', tone === 'error' ? 'assertive' : 'polite');
  toast.textContent = message;
  toast.className = 'auth-toast ' + (tone || 'info');
  requestAnimationFrame(function() { toast.classList.add('on'); });
  if (authToastTmr) clearTimeout(authToastTmr);
  authToastTmr = setTimeout(function() { toast.classList.remove('on'); }, 4200);
}

async function doSignup() {
  const fn=document.getElementById('su-fn').value.trim();
  const ln=document.getElementById('su-ln').value.trim();
  const em=document.getElementById('su-em').value.trim();
  const pw=document.getElementById('su-pw').value;
  const inc=parseFloat(document.getElementById('su-inc').value)||0;
  const err=document.getElementById('su-err');
  if(!fn){err.textContent='Please enter your first name.';err.style.display='block';showAuthToast(err.textContent,'error');return;}
  if(!em||!em.includes('@')){err.textContent='Please enter a valid email.';err.style.display='block';showAuthToast(err.textContent,'error');return;}
  var pwErr = validatePassword(pw);
  if(pwErr){err.textContent=pwErr;err.style.display='block';showAuthToast(pwErr,'error');return;}
  err.style.display='none';
  const btn = document.querySelector('#page-signup .auth-btn');
  if (btn) { btn.disabled=true; btn.textContent='Creating account…'; }
  try {
    const result = await apiFetch('/auth/signup', {
      method:'POST',
      body: JSON.stringify({fname:fn, lname:ln, email:em, password:pw, income:inc}),
    });
    if (!result) return;
    _cache.user = result.user;
    showAuthToast('Account created. Please verify your email.', 'success');
    // Pre-fill scan page
    var scanNameEl = document.getElementById('scan-name');
    if (scanNameEl) scanNameEl.textContent = fn;
    if (inc > 0) {
      var scanInc = document.getElementById('scan-income');
      if (scanInc) scanInc.value = inc;
      var scanBills = document.getElementById('scan-bills');
      if (scanBills && !scanBills.value) scanBills.value = Math.round(inc * 0.40);
      var scanSav = document.getElementById('scan-savings');
      if (scanSav && !scanSav.value) scanSav.value = Math.round(inc * 0.10);
    }
    sendOtpAndVerify(function() {
      if (redirectToPendingCheckout()) return;
      if (new URLSearchParams(window.location.search).get('teamInvite') === '1') {
        loadAndEnterApp();
        return;
      }
      var scanPage = document.getElementById('page-scan');
      if (scanPage) { gp('scan'); updateScanPreview(); } else { loadAndEnterApp(); }
    });
  } catch(e) {
    err.textContent = errorMessage(e, 'Sign up failed. Please try again.');
    err.style.display = 'block';
    showAuthToast(err.textContent, 'error');
    if (btn) { btn.disabled=false; btn.textContent='Create account →'; }
  }
}

async function doSignin() {
  const em=document.getElementById('si-em').value.trim();
  const pw=document.getElementById('si-pw')?.value||'';
  const err=document.getElementById('si-err');
  err.style.display='none';
  if(!em || !em.includes('@')){
    showAuthToast('Please enter a valid email.', 'error');
    return;
  }
  if(!pw){
    showAuthToast('Please enter your password.', 'error');
    return;
  }
  const btn = document.querySelector('#page-signin .auth-btn');
  if (btn) { btn.disabled=true; btn.textContent='Signing in…'; }
  try {
    const result = await apiFetch('/auth/signin', {
      method:'POST', body: JSON.stringify({email:em, password:pw}),
    });
    if (!result || !result.user) {
      showAuthToast('Sign in failed. Please try again.', 'error');
      if (btn) { btn.disabled=false; btn.textContent='Sign in →'; }
      return;
    }
    _cache.user = result.user;
    if (!result.user.emailVerified) {
      sendOtpAndVerify(function() { loadAndEnterApp(); });
      if (btn) { btn.disabled=false; btn.textContent='Sign in →'; }
      return;
    }
    if (redirectToPendingCheckout()) return;
    showAuthToast('Signed in. Opening your dashboard...', 'success');
    loadAndEnterApp();
  } catch(e) {
    showAuthToast(errorMessage(e, 'Invalid email or password.'), 'error');
    if (btn) { btn.disabled=false; btn.textContent='Sign in →'; }
  }
}

async function doSignout(){
  if (_demoInterval) { clearInterval(_demoInterval); _demoInterval = null; }
  if (_trialInterval) { clearInterval(_trialInterval); _trialInterval = null; }
  hideDemoWall();
  var badge = document.getElementById('demo-timer-badge');
  if (badge) badge.style.display = 'none';
  var trialBadge = document.getElementById('trial-days-badge');
  if (trialBadge) trialBadge.style.display = 'none';
  apiFetch('/auth/signout', {method:'POST'}).catch(()=>{});
  clearLocalCache();
  gp('landing');
}

async function doForgotPassword() {
  var em = (document.getElementById('fp-em').value || '').trim();
  var errEl = document.getElementById('fp-err');
  var okEl  = document.getElementById('fp-ok');
  var btn   = document.getElementById('fp-btn');
  errEl.style.display = 'none'; okEl.style.display = 'none';
  if (!em || !em.includes('@')) { errEl.textContent = 'Please enter a valid email.'; errEl.style.display = 'block'; showAuthToast(errEl.textContent, 'error'); return; }
  btn.disabled = true; btn.textContent = 'Sending…';
  try {
    await apiFetch('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: em }) });
    okEl.textContent = 'If that email is registered, a reset link has been sent.';
    okEl.style.display = 'block';
    showAuthToast(okEl.textContent, 'success');
  } catch(e) {
    errEl.textContent = errorMessage(e, 'Could not send reset link.');
    errEl.style.display = 'block';
    showAuthToast(errEl.textContent, 'error');
  }
  btn.disabled = false; btn.textContent = 'Send reset link →';
}

function showDemoGuide() {
  var guide = document.getElementById('demo-guide');
  if (guide) {
    guide.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  }
}

function closeDemoGuide() {
  var guide = document.getElementById('demo-guide');
  if (guide) {
    guide.style.display = 'none';
    document.body.style.overflow = '';
  }
}

function tryDemo(){
  // Clear email key so trial badge never fires for demo user
  localStorage.removeItem('mnv_last_email_key');
  // Always start a fresh demo — clear any old expired key
  localStorage.removeItem(DEMO_KEY_EXPIRY);
  localStorage.removeItem(DEMO_KEY_USED);
  _twoMinWarned = false;
  // Stop any running intervals
  if (_demoInterval) { clearInterval(_demoInterval); _demoInterval = null; }
  // Start fresh
  var keys = ['user','entries','streak','budget2','income','goals'];
  keys.forEach(function(k){ delete _M[k]; });
  _cache.user = {fname:'Alex',lname:'Chen',email:'demo@monivo.ai',initials:'AC'};
  seedDemo();
  enterApp();
  showDemoGuide();
  startDemoTimer();
}

async function enterApp() {
  const u=getUser();
  if(u) document.getElementById('av').textContent=u.initials||u.fname[0];
  refreshUserChrome();
  renderSubscriptionUI();
  renderProfile();
  updateGreeting();
  gp('app');
  await applySavedQuizBudgetTemplate();
  tab(initialDashboardTab());
  // ── Start 7-day trial badge ──
  startTrialBadge();
}

function initialDashboardTab() {
  try {
    var target = new URLSearchParams(window.location.search).get('tab') || 'today';
    return ['log', 'today', 'budget', 'reports', 'reco', 'profile'].includes(target) ? target : 'today';
  } catch (e) {
    return 'today';
  }
}

async function applySavedQuizBudgetTemplate() {
  let shouldApply = false;
  try {
    shouldApply = new URLSearchParams(window.location.search).get('quiz') === '1';
  } catch {}
  if (!shouldApply) return;

  let template = null;
  try {
    template = JSON.parse(localStorage.getItem('monivo_quiz_template') || 'null');
  } catch {}
  if (!template?.budget) return;

  const income = getTotalIncome();
  const cats = Array.isArray(_cache.budget) ? _cache.budget : [];
  if (!income || !cats.length) {
    showAuthToast('Quiz saved. Add income to finish your personalised budget.', 'success');
    return;
  }

  const targets = {
    fixed: income * (Number(template.budget.fixed) || 0) / 100,
    variable: income * (Number(template.budget.variable) || 0) / 100,
    financial: income * (Number(template.budget.savings) || 0) / 100,
  };
  const updates = [];

  Object.entries(targets).forEach(([groupType, target]) => {
    const groupCats = cats.filter(c => c.groupType === groupType);
    if (!groupCats.length || target <= 0) return;
    const currentTotal = groupCats.reduce((sum, c) => sum + Number(c.amount || c.baseAmount || 0), 0);
    groupCats.forEach(c => {
      const weight = currentTotal > 0
        ? Number(c.amount || c.baseAmount || 0) / currentTotal
        : 1 / groupCats.length;
      updates.push({ catId: c.catId, amount: Math.round(target * weight * 100) / 100 });
    });
  });

  if (!updates.length) return;

  try {
    const updated = await apiFetch('/budget/categories', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
    if (updated) _cache.budget = updated;
    localStorage.removeItem('monivo_quiz_template');
    showAuthToast(`${template.name || 'Quiz'} budget applied.`, 'success');
  } catch (e) {
    showAuthToast(errorMessage(e, 'Could not apply quiz budget.'), 'error');
  }
}

/* ════════ DEMO SEED ════════ */
function seedDemo() {
  if(getEntries().length>0) return;
  const now = new Date();
  const catKeys = ['coffee','lunch','transport','groceries','fun','coffee','lunch','shopping','health','utilities'];
  const amts = [5.5,14,3.25,47.8,22,6,12.5,8,3.5,38,15.5,4.75,31,9.5,6.5,55,18,7,42,11];
  const entries=[];
  let ai=0;
  for(let d=6;d>=1;d--) {
    const date=new Date(now); date.setDate(now.getDate()-d);
    const dateStr=date.toISOString().slice(0,10);
    const count=2+(d%3);
    for(let l=0;l<count;l++) {
      entries.push({id:Date.now()+ai,amount:amts[ai%amts.length],category:catKeys[ai%catKeys.length],date:dateStr,ts:date.getTime()+(l*3600000),note:''});
      ai++;
    }
  }
  // Store in _cache so getEntries() / refreshToday() work immediately
  _cache.entries = entries.map(e=>({
    id:e.id, amount:e.amount, category:e.category,
    entryDate:e.date, entryTs:e.ts, note:e.note
  }));
  const yest=new Date(now); yest.setDate(now.getDate()-1);
  _cache.streak = {days:6,lastLog:yest.toISOString().slice(0,10),graceUsed:false};
  const demoIncome = 5200;
  if(!_cache.income) {
    _cache.income = {salary:demoIncome,side:800,passive:200,savingsGoal:600,investGoal:300};
  }
  if(!_cache.budget || !_cache.budget.length) {
    _cache.budget = getDefaultBudget(demoIncome).map(c=>({
      catId:c.id, name:c.name, groupType:c.group, catKey:c.key, amount:c.amt, icon:c.icon
    }));
  }
}

/* ════════ LOG ════════ */
let amtStr='', catVal='', toastTmr=null;

function updateGreeting() {
  const h=new Date().getHours();
  const u=getUser();
  const g=h<12?'Good morning':h<17?'Good afternoon':'Good evening';
  document.getElementById('log-greet').textContent=u?`${g}, ${u.fname}`:g;
  document.getElementById('log-date').textContent=new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
  refreshDailyAvail();
}

function refreshDailyAvail() {
  const varDaily = variableDailyAllowance();
  const inc = getTotalIncome();
  const days = daysInMonth();
  const todaySpent = getEntries().filter(e=>e.date===today()&&['coffee','lunch','groceries','transport','shopping','health','fun','gas','other','dining'].includes(e.category)).reduce((s,e)=>s+e.amount,0);
  const avail = varDaily - todaySpent;
  const el = document.getElementById('da-amt');
  const lbl = document.getElementById('da-lbl');
  if(varDaily===0) { el.textContent='Set budget'; el.className='da-amount'; lbl.textContent='tap Budget to set up'; return; }
  el.textContent = '$'+Math.abs(avail).toFixed(2);
  el.className = 'da-amount'+(avail<0?' over':avail<varDaily*.2?' warn':'');
  lbl.textContent = avail>=0 ? 'safe to spend today' : "over today's variable budget";

  // Daily message
  const h = new Date().getHours();
  const greeting = h<12?'Good morning':'Good afternoon';
  const msgEl = document.getElementById('dm-top');
  const subEl = document.getElementById('dm-sub');
  if(msgEl) {
    if(inc > 0) {
      const dailyInc = inc/days;
      msgEl.textContent = `${greeting} — you earn ~$${dailyInc.toFixed(0)}/day. Your safe spending today: $${Math.max(0,avail).toFixed(0)}.`;
      subEl.textContent = avail>0
        ? `That's ${Math.round(avail/dailyInc*100)}% of your daily earnings left to spend`
        : "You've reached today's variable limit";
    } else if(varDaily > 0) {
      msgEl.textContent = `${greeting} — $${Math.max(0,avail).toFixed(2)} left in today's variable budget.`;
      subEl.textContent = avail>0 ? 'What did you just pay for?' : "You've reached today's limit";
    } else {
      msgEl.textContent = `${greeting} — set up your budget to see today's number.`;
      subEl.textContent = 'Tap the Budget tab to get started';
    }
  }
}

function sc(el, cat) {
  catVal=cat;
  document.querySelectorAll('.cp').forEach(p=>p.classList.remove('on'));
  el.classList.add('on');
}

function nk(v) {
  if(v==='del'){amtStr=amtStr.slice(0,-1)}
  else if(v==='.'&&amtStr.includes('.')){}
  else if(amtStr.includes('.')&&amtStr.split('.')[1]?.length>=2){}
  else if(amtStr.replace('.','').length>=6){}
  else{amtStr+=v}
  document.getElementById('amt-val').textContent=amtStr||'0';
  document.getElementById('log-sub').disabled=!(parseFloat(amtStr)>0);
}

const rewards = {
  coffee:[a=>`$${a} — that's $${Math.round(a*22)}/month if daily. Just context, no judgment.`,a=>`Coffee logged. Small choice, real data.`],
  lunch:[a=>`$${a} for lunch. You're building a picture of your week.`,a=>`Logged. The more you track, the less money surprises you.`],
  groceries:[a=>`$${a} on groceries. This one moves a lot week to week — worth watching.`,a=>`Logged. Most people underestimate this by a third.`],
  transport:[a=>`$${a} on transport. Most people guess this category wrong by 40%.`,a=>`Logged. Transport is the invisible one.`],
  shopping:[a=>`$${a} logged. You chose to spend it — now you'll remember it.`,a=>`Awareness is the first step. You've just taken it.`],
  health:[a=>`$${a} on health. Usually the category worth protecting.`,a=>`Logged. Health spending is investment spending.`],
  fun:[a=>`$${a} on fun. This is the category worth protecting — don't cut it first.`,a=>`Logged. Fun spending is real spending, and that's okay.`],
  utilities:[a=>`$${a} on utilities. Fixed costs logged.`,a=>`Logged. Fixed expenses tracked.`],
  rent:[a=>`$${a} rent logged. Big one — tracked.`,a=>`Rent logged. Fixed cost recorded.`],
  savings:[a=>`$${a} to savings. Future you says thank you.`,a=>`Savings logged. The most important line item.`],
  investments:[a=>`$${a} invested. Compound interest doing its thing.`,a=>`Investment logged. Good.`],
  gas:[a=>`$${a} on gas. Adds up faster than most people expect.`,a=>`Logged. Gas is one to watch monthly.`],
  default:[a=>`$${a} logged. One data point is better than none.`,a=>`In the books.`]
};

async function submitLog() {
  const amount=parseFloat(amtStr);
  if(!amount||amount<=0) return;
  const cat=catVal||'other';
  const note=document.getElementById('log-note').value.trim();
  const now = new Date();
  const todayStr = today();
  // Optimistic local entry
  const tempEntry = {id:'temp-'+Date.now(), amount, category:cat, date:todayStr, ts:Date.now(), note};
  if (!_cache.entries) _cache.entries = [];
  _cache.entries.unshift({id:tempEntry.id, amount, category:cat, entryDate:todayStr, entryTs:Date.now(), note});

  // Toast immediately
  const entries = getEntries();
  const pool=rewards[cat]||rewards.default;
  const line=entries.filter(e=>e.date===todayStr).length===1
    ?`First entry today. People who log their first entry are 3× more likely to still be here next week.`
    :pool[Math.floor(Math.random()*pool.length)](amount.toFixed(2));
  const varDaily=variableDailyAllowance();
  const todayVar=entries.filter(e=>e.date===todayStr&&!['rent','utilities','insurance','car','phone','subscriptions','bank','savings','investments','debt'].includes(e.category)).reduce((s,e)=>s+e.amount,0);
  const pct=varDaily>0?todayVar/varDaily:0;
  let tone='s',lbl='Logged';
  if(pct>1){tone='d';lbl="Over today's budget"}
  else if(pct>.8){tone='w';lbl='Getting close'}
  const toast=document.getElementById('log-toast');
  toast.setAttribute('role', tone === 'd' ? 'alert' : 'status');
  toast.setAttribute('aria-live', tone === 'd' ? 'assertive' : 'polite');
  toast.className='toast '+tone;
  document.getElementById('t-lbl').textContent=lbl;
  document.getElementById('t-msg').textContent=line;
  requestAnimationFrame(()=>toast.classList.add('on'));
  if(toastTmr)clearTimeout(toastTmr);
  toastTmr=setTimeout(()=>toast.classList.remove('on'),5000);
  amtStr=''; catVal='';
  document.getElementById('amt-val').textContent='0';
  document.getElementById('log-sub').disabled=true;
  document.getElementById('log-note').value='';
  document.querySelectorAll('.cp').forEach(p=>p.classList.remove('on'));
  refreshDailyAvail();

  // Persist to backend
  try {
    const entry = await apiFetch('/entries', {
      method:'POST',
      body: JSON.stringify({amount, category:cat, note, entryDate:todayStr, entryTs:Date.now()}),
    });
    if (entry) {
      const idx = _cache.entries.findIndex(e => e.id === tempEntry.id);
      if (idx !== -1) _cache.entries[idx] = entry;
      apiFetch('/streak').then(s => { if (s) _cache.streak = s; });
    }
  } catch(e) {
    console.error('Entry save failed:', e);
    _cache.entries = _cache.entries.filter(e => e.id !== tempEntry.id);
    showAuthToast(errorMessage(e, 'Could not save entry. Please try again.'), 'error');
  }
  refreshDailyAvail();
}

/* ════════ STREAK ════════ */
function updateStreak() {
  const s=getStreak(); const t=today();
  if(s.lastLog===t) return;
  const yest=new Date(); yest.setDate(yest.getDate()-1);
  const yStr=yest.toISOString().slice(0,10);
  if(s.lastLog===yStr){s.days+=1}
  else if(s.lastLog){
    const diff=Math.round((new Date(t)-new Date(s.lastLog))/86400000);
    if(diff===2&&!s.graceUsed){s.days+=1;s.graceUsed=true}
    else{s.days=1;s.graceUsed=false}
  } else{s.days=1}
  s.lastLog=t; _cache.streak=s;
}

/* ════════ TODAY ════════ */
function calcHealthScore() {
  const bgt = getBudget();
  const inc = getTotalIncome();
  const entries = getEntries();
  const mtdE = monthEntries();
  const mtdSpent = mtdE.reduce((s,e)=>s+e.amount,0);
  const totalMonthly = bgt.categories.reduce((s,c)=>s+c.amt,0);
  const varMonthly = bgt.categories.filter(c=>c.group==='variable').reduce((s,c)=>s+c.amt,0);
  const finMonthly = bgt.categories.filter(c=>c.group==='financial').reduce((s,c)=>s+c.amt,0);
  const dayNum = dayOfMonth();
  const days = daysInMonth();
  const expectedSpend = totalMonthly * (dayNum/days);
  const s = getStreak();

  let score = 50;
  const factors = [];

  // Savings rate (max 25pts)
  if(inc > 0) {
    const savRate = finMonthly/inc;
    const pts = Math.round(Math.min(savRate*200, 25));
    score += pts;
    factors.push({label: `${Math.round(savRate*100)}% savings rate`, cls: savRate>=.2?'good':savRate>=.1?'warn':'bad'});
  }

  // Budget adherence (max 20pts) — only score if there is actual spending data
  if(totalMonthly > 0 && dayNum > 3 && mtdSpent > 0) {
    const ratio = mtdSpent / expectedSpend;
    const pts = ratio <= 1 ? 20 : ratio <= 1.1 ? 12 : ratio <= 1.2 ? 5 : 0;
    score += pts;
    factors.push({label: ratio<=1?'On budget':ratio<=1.1?'Slightly over':'Over budget', cls: ratio<=1?'good':ratio<=1.1?'warn':'bad'});
  } else if(totalMonthly > 0 && dayNum > 3 && mtdSpent === 0) {
    factors.push({label: 'No spending logged yet', cls: 'warn'});
  }

  // Streak / consistency (max 5pts)
  const strkPts = Math.min(s.days, 5);
  score += strkPts;
  if(s.days > 0) factors.push({label: `${s.days}-day streak`, cls: s.days>=7?'good':s.days>=3?'warn':'bad'});

  score = Math.min(Math.max(Math.round(score), 0), 100);
  return {score, factors};
}

function refreshToday() {
  const entries=getEntries().filter(e=>e.date===today()).sort((a,b)=>b.ts-a.ts);
  const total=entries.reduce((s,e)=>s+e.amount,0);
  const varDaily=variableDailyAllowance();
  const pct=varDaily>0?Math.min(total/varDaily*100,100):0;
  const left=varDaily-total;
  const inc=getTotalIncome();
  const bgt=getBudget();
  const days=daysInMonth();
  const dayNum=dayOfMonth();
  const daysLeft=daysRemainingInMonth();

  // ── SAFE TO SPEND ──
  const safePct = varDaily>0 ? Math.max(0, (varDaily-total)/varDaily) : 1;
  const safe = Math.max(0, varDaily - total);
  const safeEl = document.getElementById('sts-amount');
  const subEl = document.getElementById('sts-sub');
  const ctxEl = document.getElementById('sts-context');
  if(varDaily > 0) {
    safeEl.textContent = '$'+safe.toFixed(2);
    safeEl.style.color = safe<=0?'var(--red)':safe<varDaily*.2?'var(--amber)':'var(--teal)';
    subEl.textContent = safe>0
      ? `Daily variable limit minus what you've spent today`
      : `You've reached today's variable spending limit`;
    if(inc > 0) {
      const dailyInc = inc/days;
      ctxEl.textContent = `You earn ~$${dailyInc.toFixed(0)}/day · spending $${total.toFixed(0)} of $${varDaily.toFixed(0)} today`;
    } else {
      ctxEl.textContent = `$${total.toFixed(0)} spent of $${varDaily.toFixed(0)} daily variable budget`;
    }
    document.getElementById('sts-bar').style.width = (safePct*100).toFixed(1)+'%';
    document.getElementById('sts-bar').style.background = safe<=0?'var(--red)':safe<varDaily*.2?'var(--amber)':'var(--teal)';
  } else {
    safeEl.textContent = '$—';
    subEl.textContent = "Set up your budget to see today's safe spending number";
    ctxEl.textContent = '';
  }

  // ── MONEY HEALTH SCORE ──
  const {score, factors} = calcHealthScore();
  const circ = 2*Math.PI*36;
  const offset = circ - (score/100)*circ;
  const ring = document.getElementById('health-ring');
  ring.setAttribute('stroke-dasharray', circ.toFixed(1));
  ring.setAttribute('stroke-dashoffset', offset.toFixed(1));
  ring.setAttribute('stroke', score>=70?'#2DC98A':score>=40?'#E09040':'#E05252');
  document.getElementById('health-num').textContent = getEntries().length >= 3 ? score : '—';
  document.getElementById('health-title').textContent = score>=80?'Excellent financial health':score>=60?'Good financial health':score>=40?'Building good habits':'Getting started';
  document.getElementById('health-sub').textContent = getEntries().length >= 3
    ? `Based on savings rate, budget adherence & consistency`
    : 'Log a few more days to calculate your score';
  document.getElementById('health-factors').innerHTML = factors.map(f=>`<span class="hf-pill ${f.cls}">${f.label}</span>`).join('');

  // ── FORECAST ──
  const mtdE=monthEntries();
  const mtdSpent=mtdE.reduce((s,e)=>s+e.amount,0);
  const avgDailySpend = dayNum>0 ? mtdSpent/dayNum : 0;
  const projSpend = avgDailySpend * days;
  const projSave = inc > 0 ? inc - projSpend : null;
  const totalMonthly = bgt.categories.reduce((s,c)=>s+c.amt,0);
  document.getElementById('fc-income').textContent = inc>0 ? '$'+inc.toLocaleString() : '$—';
  document.getElementById('fc-spend').textContent = dayNum>2 ? '$'+Math.round(projSpend).toLocaleString() : '$—';
  const fcSave = document.getElementById('fc-save');
  if(projSave!==null && dayNum>2) {
    fcSave.textContent = (projSave>=0?'$':'-$')+Math.abs(Math.round(projSave)).toLocaleString();
    fcSave.className = 'fc-val'+(projSave>=0?' pos':' neg');
  } else {
    fcSave.textContent = '$—'; fcSave.className = 'fc-val';
  }

  // ── TODAY SPEND ──
  document.getElementById('td-big').textContent='$'+total.toFixed(2);
  document.getElementById('td-sub').textContent=new Date().toLocaleDateString('en-US',{month:'short',day:'numeric'});
  const fill=document.getElementById('prog-f');
  fill.style.width=pct.toFixed(1)+'%';
  fill.className='prog-f'+(pct>100?' r':pct>80?' w':'');
  document.getElementById('pc-lbl').textContent='Variable budget left today';
  const pv=document.getElementById('pc-val');
  if(total>varDaily){pv.textContent=`$${(total-varDaily).toFixed(2)} over`;pv.className='pc-val r'}
  else if(pct>80){pv.textContent=`$${left.toFixed(2)} left`;pv.className='pc-val w'}
  else{pv.textContent=`$${left.toFixed(2)} left`;pv.className='pc-val g'}
  document.getElementById('pc-status').textContent=total>varDaily?'Over today — worth knowing, not stressing.':pct>80?"Getting close to today's limit.":total>0?"You're on track. Spending like a person with a plan.":'';
  document.getElementById('mtd-spent').textContent='$'+mtdSpent.toFixed(0);
  document.getElementById('mtd-budget').textContent='$'+totalMonthly.toFixed(0);
  document.getElementById('days-left').textContent=daysLeft;
  renderSavingsImpact(); renderHealthTrend(); document.getElementById('td-count').textContent=entries.length+(entries.length===1?' entry':' entries');
  const el=document.getElementById('td-entries');
  if(!entries.length){el.innerHTML='<div class="empty-s">Nothing logged today.<br>Tap <strong>Log</strong> to add your first entry.</div>';return}
  el.innerHTML=entries.map((e,i)=>{
    const t=new Date(e.ts);
    const time=t.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
    return `<div class="e-row${i===0?' e-new':''}">
      <div class="e-dot dc-${e.category}"></div>
      <div class="e-info"><div class="e-cat">${CAT_LABELS[e.category]||e.category}</div>${e.note ? '<div class="e-note">'+e.note+'</div>' : ''}</div>
      <div class="e-right"><div class="e-amt">$${e.amount.toFixed(2)}</div><div class="e-time">${time}</div></div>
    </div>`;
  }).join('');
}

/* ════════ BUDGET TAB ════════ */
let editingCatId = null;

const GROUP_META = {
  fixed:    { label:'Monthly fixed', color:'#5B8DEF' },
  variable: { label:'Daily variable', color:'#C9A84C' },
  financial:{ label:'Savings & investments', color:'#2DC98A' }
};

function refreshBudget() {
  const bgt = getBudget();
  const cats = bgt.categories;
  const totalMonthly = cats.reduce((s,c)=>s+c.amt,0);
  const days = daysInMonth();
  const dayNum = dayOfMonth();
  const daysLeft = daysRemainingInMonth();
  const mtdE = monthEntries();
  const mtdSpent = mtdE.reduce((s,e)=>s+e.amount,0);
  const remain = totalMonthly - mtdSpent;
  const pct = totalMonthly>0 ? Math.min(mtdSpent/totalMonthly*100,100) : 0;
  const now = new Date();

  // Only variable spending drives the daily allowance
  const variableMonthly = cats.filter(c=>c.group==='variable').reduce((s,c)=>s+c.amt,0);
  const dailyVar = variableMonthly / days;

  document.getElementById('bgt-month-label').textContent = now.toLocaleDateString('en-US',{month:'long',year:'numeric'});
  document.getElementById('bgt-month-sub').textContent = `${days} days · day ${dayNum} today`;

  // ── INCOME ANCHOR ──
  const inc = getIncome();
  const totalInc = getTotalIncome();
  const fixedMonthly = cats.filter(c=>c.group==='fixed').reduce((s,c)=>s+c.amt,0);
  const availForLife = totalInc > 0 ? totalInc - fixedMonthly : null;
  const dailySafe = availForLife!==null ? availForLife/days : variableMonthly/days;

  if(document.getElementById('ia-net')) {
    document.getElementById('ia-net').textContent = totalInc>0 ? '$'+totalInc.toLocaleString() : '$—';
    document.getElementById('ia-fixed').textContent = '$'+fixedMonthly.toLocaleString();
    document.getElementById('ia-avail').textContent = availForLife!==null ? '$'+Math.max(0,availForLife).toLocaleString() : '$—';
    document.getElementById('ia-avail').style.color = availForLife!==null&&availForLife<0 ? 'var(--red)' : 'var(--ink)';
    document.getElementById('ia-daily').textContent = '$'+dailySafe.toFixed(2);
    document.getElementById('ia-daily-context').textContent = `Full monthly limit ÷ ${days} days`;
    document.getElementById('ia-daily-context').title = "Includes all fixed and variable monthly spending";

    // Income buckets summary
    const bucketParts = [];
    if(inc.salary>0) bucketParts.push(`Salary $${inc.salary.toLocaleString()}`);
    if(inc.side>0)   bucketParts.push(`Side $${inc.side.toLocaleString()}`);
    if(inc.passive>0) bucketParts.push(`Passive $${inc.passive.toLocaleString()}`);
    document.getElementById('ia-income-buckets').textContent = bucketParts.join(' · ') || 'Tap Edit to add income sources';

    // Cash flow bar: fixed / variable / savings / unallocated
    if(totalInc > 0) {
      const finMonthly = cats.filter(c=>c.group==='financial').reduce((s,c)=>s+c.amt,0);
      const unalloc = Math.max(0, totalInc - fixedMonthly - variableMonthly - finMonthly);
      const segs = [
        {label:'Fixed',  amt:fixedMonthly,  color:'#5B8DEF'},
        {label:'Variable',amt:variableMonthly,color:'#C9A84C'},
        {label:'Savings', amt:finMonthly,   color:'#2DC98A'},
        {label:'Free',    amt:unalloc,       color:'#3A3835'},
      ].filter(s=>s.amt>0);
      document.getElementById('cf-bar').innerHTML = segs.map(s=>`<div class="cf-seg" style="width:${(s.amt/totalInc*100).toFixed(1)}%;background:${s.color}"></div>`).join('');
      document.getElementById('cf-legend').innerHTML = segs.map(s=>`<div class="cf-leg-item"><div class="cf-leg-dot" style="background:${s.color}"></div>${s.label} ${Math.round(s.amt/totalInc*100)}%</div>`).join('');
    } else {
      document.getElementById('cf-bar').innerHTML = '<div class="cf-seg" style="width:100%;background:var(--bg3)"></div>';
      document.getElementById('cf-legend').innerHTML = '<div style="font-size:12px;color:var(--ink3)">Add income to see allocation breakdown</div>';
    }
  }
  document.getElementById('bt-monthly').textContent = '$'+totalMonthly.toLocaleString();
  document.getElementById('bt-monthly-sub').textContent = 'Planned spending & savings';
  document.getElementById('bt-spent').textContent = '$'+mtdSpent.toFixed(0);
  document.getElementById('bt-spent-sub').textContent = `Actual logs for day ${dayNum}`;
  document.getElementById('bt-remain').textContent = '$'+Math.max(remain,0).toFixed(0);
  document.getElementById('bt-remain-sub').textContent = 'Left to spend/save';
  document.getElementById('bgt-month-pct-label').textContent = `${Math.round(pct)}% of budget used`;
  document.getElementById('bgt-days-label').textContent = `Day ${dayNum} of ${days}`;
  document.getElementById('bgt-days-right').textContent = `${daysLeft} days remaining`;

  // Month bar — also shows time elapsed vs money spent (dual indicator)
  const timePct = (dayNum/days)*100;
  const fill = document.getElementById('bgt-month-bar-fill');
  fill.style.width = pct.toFixed(1)+'%';
  fill.style.background = pct>timePct+15 ? '#E05252' : pct>timePct+5 ? '#E09040' : '#2DC98A';

  // Daily allowance banner
  document.getElementById('daily-allow').textContent = '$'+dailyVar.toFixed(2);
  document.getElementById('daily-banner-days').textContent = `${daysLeft} days left in ${now.toLocaleDateString('en-US',{month:'long'})}`;
  document.getElementById('daily-banner-info').textContent = `Variable budget ÷ ${days} days`;

  // Build spending map by category key
  const spentByKey = {};
  mtdE.forEach(e => {
    const key = CAT_TO_KEY[e.category] || e.category;
    spentByKey[key] = (spentByKey[key]||0) + e.amount;
  });

  // Render each section
  ['fixed','variable','financial'].forEach(grp => {
    const grpCats = cats.filter(c=>c.group===grp);
    const grpTotal = grpCats.reduce((s,c)=>s+c.amt,0);
    const meta = GROUP_META[grp];

    document.getElementById(grp+'-total').textContent = '$'+grpTotal.toLocaleString();

    const html = grpCats.map(cat => {
      const spent = Object.entries(spentByKey)
        .filter(([k]) => k===cat.id || (cat.key && k===cat.key))
        .reduce((s,[,v])=>s+v, 0);
      const barPct = cat.amt>0 ? Math.min(spent/cat.amt*100,100) : 0;
      const barColor = barPct>100 ? '#E05252' : barPct>80 ? '#E09040' : meta.color;

      // For fixed: show monthly amt, daily equivalent in sub
      // For variable: show monthly budget, show spent/budget this month
      // For financial: show target, show progress
      let subText = '';
      if(grp==='fixed') {
        subText = `$${(cat.amt/days).toFixed(2)}/day equivalent`;
      } else if(grp==='variable') {
        subText = cat.amt>0 ? `$${spent.toFixed(0)} spent of $${cat.amt} budget this month` : 'No budget set';
      } else {
        subText = cat.amt>0 ? `$${spent.toFixed(0)} of $${cat.amt} target` : 'No target set';
      }

      const showBar = cat.amt>0 && grp!=='fixed';
      return `<div class="cat-card" onclick="editCat('${cat.id}')">
        <div class="cat-card-icon">${cat.icon||'·'}</div>
        <div class="cat-card-body">
          <div class="cat-card-name">${cat.name}</div>
          <div class="cat-card-sub">${subText}</div>
          ${showBar ? '<div class="cat-card-prog"><div class="cat-card-prog-fill" style="width:'+barPct.toFixed(1)+'%;background:'+barColor+'"></div></div>' : ''}
        </div>
        <div class="cat-card-right">
          <div class="cat-card-amt">$${cat.amt.toLocaleString()}</div>
          <div class="cat-card-freq">${grp==='fixed'?'fixed/mo':grp==='variable'?'budget/mo':'target/mo'}</div>
        </div>
      </div>`;
    }).join('');

    document.getElementById(grp+'-cats').innerHTML = html ||
      `<div style="color:var(--ink3);font-size:13px;padding:14px 0;text-align:center">No categories yet — tap + Add</div>`;
  });
}



/* ════════ BUDGET HELPER FUNCTIONS ════════ */
function toggleGroup(grp) {
  const el = document.getElementById('items-'+grp);
  const arr = document.getElementById('arr-'+grp);
  if(el && arr) {
    if(el.style.maxHeight==='0px'){el.style.maxHeight='2000px';arr.classList.add('open')}
    else{el.style.maxHeight='0px';arr.classList.remove('open')}
  }
}

function editCat(id) {
  const bgt = getBudget();
  const cat = bgt.categories.find(c=>c.id===id);
  if(!cat) return;
  editingCatId = id;
  document.getElementById('acm-title').textContent = 'Edit '+cat.name;
  document.getElementById('acm-name').value = cat.name;
  document.getElementById('acm-group').value = cat.group;
  document.getElementById('acm-amt').value = cat.amt;
  document.getElementById('acm-key').value = cat.key||'other';
  document.getElementById('acm-save').textContent = 'Save changes';
  // Reset error
  const err = document.getElementById('acm-err');
  if (err) err.style.display = 'none';
  // Disable delete button for default categories as per backend rules
  const delBtn = document.getElementById('acm-delete');
  delBtn.style.display = 'block';
  delBtn.disabled = !!cat.isDefault;
  delBtn.style.opacity = cat.isDefault ? '0.3' : '1';
  delBtn.style.cursor = cat.isDefault ? 'not-allowed' : 'pointer';
  document.getElementById('add-cat-modal').classList.add('on');
}

function openAddCatModal(grp='variable') {
  editingCatId = null;
  const titles = {fixed:'Add monthly fixed cost',variable:'Add daily variable category',financial:'Add savings / investment'};
  document.getElementById('acm-title').textContent = titles[grp]||'Add budget category';
  document.getElementById('acm-name').value = '';
  document.getElementById('acm-group').value = grp;
  document.getElementById('acm-amt').value = '';
  document.getElementById('acm-key').value = 'other';
  document.getElementById('acm-save').textContent = 'Add category';
  // Reset error
  const err = document.getElementById('acm-err');
  if (err) err.style.display = 'none';
  const delBtn = document.getElementById('acm-delete');
  delBtn.style.display = 'none';
  delBtn.disabled = false;
  delBtn.style.opacity = '1';
  delBtn.style.cursor = 'pointer';
  document.getElementById('add-cat-modal').classList.add('on');
}

/* ── Custom Confirmation Modal Helper ── */
function showConfirmModal({ title, message, confirmText, confirmClass, onConfirm }) {
  const modal = document.getElementById('confirm-modal');
  if (!modal) return;
  document.getElementById('confirm-title').textContent = title || 'Are you sure?';
  const msgEl = document.getElementById('confirm-msg');
  if (msgEl) msgEl.textContent = message || '';
  const btn = document.getElementById('confirm-btn');
  if (btn) {
    btn.textContent = confirmText || 'Confirm';
    // Use confirmClass if provided, otherwise default to modal-save
    btn.className = confirmClass || 'modal-save';
    // Ensure height/flex consistency if mixed with modal-save/danger
    btn.style.marginTop = '0';
    btn.style.flex = '1';
    btn.onclick = () => {
      if (onConfirm) onConfirm();
      mclose('confirm-modal');
    };
  }
  modal.classList.add('on');
}

async function saveNewCat() {
  const nameInput = document.getElementById('acm-name');
  const amtInput = document.getElementById('acm-amt');
  const err = document.getElementById('acm-err');
  
  const name = nameInput.value.trim();
  const group = document.getElementById('acm-group').value;
  const amtStr = amtInput.value.trim();
  const amt = parseFloat(amtStr);
  const key = document.getElementById('acm-key').value;

  // Validation
  err.style.display = 'none';
  if(!name) {
    err.textContent = 'Please enter a category name.';
    err.style.display = 'block';
    showAuthToast(err.textContent, 'error');
    nameInput.focus();
    return;
  }
  if(amtStr === '' || isNaN(amt) || amt < 0) {
    err.textContent = 'Please enter a valid monthly amount (0 or more).';
    err.style.display = 'block';
    showAuthToast(err.textContent, 'error');
    amtInput.focus();
    return;
  }

  mclose('add-cat-modal');
  if(editingCatId) {
    try {
      const updated = await apiFetch('/budget/categories/' + editingCatId, {
        method:'PATCH',
        body: JSON.stringify({name, groupType:group, amount:amt, catKey:key}),
      });
      if (updated) {
        const idx = (_cache.budget||[]).findIndex(c=>c.catId===editingCatId);
        if (idx!==-1) _cache.budget[idx]=updated; else if(_cache.budget) _cache.budget.push(updated);
        showAuthToast('Category updated.', 'success');
      }
    } catch(e) { console.error('Cat update failed:', e); showAuthToast(errorMessage(e, 'Could not update category.'), 'error'); }
  } else {
    try {
      // Generate a client-side temporary catId if possible, 
      // but the backend will generate the final one.
      const catId = name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
      const created = await apiFetch('/budget/categories', {
        method:'POST',
        body: JSON.stringify({catId, name, groupType:group, amount:amt, catKey:key}),
      });
      if (created) { if (!_cache.budget) _cache.budget=[]; _cache.budget.push(created); showAuthToast('Category added.', 'success'); }
    } catch(e) { console.error('Cat create failed:', e); showAuthToast(errorMessage(e, 'Could not add category.'), 'error'); }
  }
  refreshBudget();
}

async function deleteCat() {
  if(!editingCatId) return;
  showConfirmModal({
    title: 'Delete category?',
    message: 'This cannot be undone. Your budget limits will update immediately.',
    confirmText: 'Delete Category',
    confirmClass: 'modal-danger',
    onConfirm: async () => {
      try {
        await apiFetch('/budget/categories/' + editingCatId, {method:'DELETE'});
        _cache.budget = (_cache.budget||[]).filter(c=>c.catId!==editingCatId);
        refreshBudget();
        mclose('add-cat-modal');
        showAuthToast('Category deleted.', 'success');
      } catch(e) { console.error('Cat delete failed:', e); showAuthToast(errorMessage(e, 'Could not delete category.'), 'error'); }
    }
  });
}

function openIncomeModal() {
  const inc = getIncome();
  const bgt = getBudget();
  document.getElementById('im-salary').value = inc.salary||bgt.income||'';
  document.getElementById('im-side').value = inc.side||'';
  document.getElementById('im-passive').value = inc.passive||'';
  document.getElementById('im-savings').value = inc.savings||bgt.categories.find(c=>c.id==='savings')?.amt||'';
  document.getElementById('im-invest').value = inc.invest||bgt.categories.find(c=>c.id==='invest')?.amt||'';
  updateIncomeBreakdown();
  document.getElementById('income-modal').classList.add('on');
}

function updateIncomeBreakdown() {
  const sal = parseFloat(document.getElementById('im-salary').value)||0;
  const sid = parseFloat(document.getElementById('im-side').value)||0;
  const pas = parseFloat(document.getElementById('im-passive').value)||0;
  const sav = parseFloat(document.getElementById('im-savings').value)||0;
  const inv = parseFloat(document.getElementById('im-invest').value)||0;
  const total = sal+sid+pas;
  const bgt = getBudget();
  const totalExpenses = bgt.categories.filter(c=>c.group!=='financial').reduce((s,c)=>s+c.amt,0);
  const net = total - totalExpenses - sav - inv;
  const savRate = total>0?Math.round((sav+inv)/total*100):0;
  const el = document.getElementById('im-breakdown');
  if(!total){el.innerHTML='Enter your income sources above.';return}
  var buckets = '$' + total.toLocaleString() + '/mo';
  if(sid>0) { buckets += ' (salary $' + sal.toLocaleString() + ' + side $' + sid.toLocaleString(); if(pas>0) buckets += ' + passive $' + pas.toLocaleString(); buckets += ')'; }
  var netColor = net>=0 ? 'var(--teal)' : 'var(--red)';
  var netSign = net>=0 ? '+' : '-';
  el.innerHTML = '<strong>Total net income:</strong> ' + buckets +
    '<br><strong>Total expenses:</strong> $' + totalExpenses.toLocaleString() + '/mo' +
    '<br><strong>Savings + invest:</strong> $' + (sav+inv).toLocaleString() + '/mo (' + savRate + '% savings rate)' +
    '<br><strong>Unallocated:</strong> <span style="color:' + netColor + '">' + netSign + '$' + Math.abs(net).toLocaleString() + '</span>';
}

// income modal inputs wired in init()

async function saveIncome() {
  const sal = parseFloat(document.getElementById('im-salary').value)  || 0;
  const sid = parseFloat(document.getElementById('im-side').value)    || 0;
  const pas = parseFloat(document.getElementById('im-passive').value) || 0;
  const sav = parseFloat(document.getElementById('im-savings').value) || 0;
  const inv = parseFloat(document.getElementById('im-invest').value)  || 0;
  _cache.income = { salary:sal, side:sid, passive:pas, savingsGoal:sav, investGoal:inv };
  mclose('income-modal');
  refreshBudget();
  refreshToday();
  apiFetch('/income', {
    method:'PUT',
    body: JSON.stringify({salary:sal, side:sid, passive:pas, savingsGoal:sav, investGoal:inv}),
  }).then(updated => { if (updated) { _cache.income=updated; refreshBudget(); refreshToday(); } })
    .then(() => showAuthToast('Income saved.', 'success'))
    .catch(e => { console.error('Income save failed:', e); showAuthToast(errorMessage(e, 'Could not save income.'), 'error'); });
}

/* ════════ REPORTS ════════ */
let period='week';
const CCOLORS = {coffee:'#C9A84C',lunch:'#2DC98A',transport:'#9B72EF',groceries:'#C9A84C',shopping:'#D4537E',health:'#5B8DEF',fun:'#5DCAA5',utilities:'#5B8DEF',rent:'#E09040',savings:'#2DC98A',investments:'#C9A84C',gas:'#9B72EF',other:'#6E6B64',dining:'#2DC98A'};

function setPeriod(p,btn){
  period=p;
  document.querySelectorAll('.per-btn').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  refreshReports();
}

function periodEntries() {
  const all=getEntries(), now=new Date();
  if(period==='week'){
    const day=now.getDay(), mon=new Date(now); mon.setDate(now.getDate()-day+(day===0?-6:1)); mon.setHours(0,0,0,0);
    return all.filter(e=>new Date(e.date+'T00:00:00')>=mon);
  }
  if(period==='month') return monthEntries();
  return all;
}

function refreshReports() {
  const entries=periodEntries();
  const total=entries.reduce((s,e)=>s+e.amount,0);
  const bgt=getBudget();
  const totalMonthly=bgt.categories.reduce((s,c)=>s+c.amt,0);
  const uniqDays=[...new Set(entries.map(e=>e.date))];
  const avgDay=total/Math.max(uniqDays.length,1);

  document.getElementById('rpt-stats').innerHTML=`
    <div class="rp-stat"><div class="rp-val">$${total.toFixed(0)}</div><div class="rp-lbl">Total spent</div></div>
    <div class="rp-stat"><div class="rp-val">$${avgDay.toFixed(0)}</div><div class="rp-lbl">Avg/day</div></div>
    <div class="rp-stat"><div class="rp-val">${entries.length}</div><div class="rp-lbl">Entries</div></div>
    <div class="rp-stat"><div class="rp-val">${total<=totalMonthly*(period==='week'?7/30:1)?'✓ On':'Over'}</div><div class="rp-lbl">vs budget</div></div>`;

  renderBarChart(entries); renderBenchmarks();
  renderMonthlyProgress();
  renderIncomeAllocation();
  renderVsBudget(entries);
  renderCatBreakdown(entries,total);
  renderHeatmap();
}

function renderMonthlyProgress() {
  const allEntries = getEntries();
  const now = new Date();
  const months = [];
  for(let m=5; m>=0; m--) {
    const d = new Date(now.getFullYear(), now.getMonth()-m, 1);
    const prefix = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    const monthE = allEntries.filter(e=>e.date.startsWith(prefix));
    const spent = monthE.reduce((s,e)=>s+e.amount,0);
    months.push({label: d.toLocaleDateString('en-US',{month:'short'}), spent, prefix});
  }
  const maxSpent = Math.max(...months.map(m=>m.spent), 1);
  const bgt = getBudget();
  const totalMonthly = bgt.categories.reduce((s,c)=>s+c.amt,0);

  // Calculate month-over-month improvement
  const el = document.getElementById('monthly-progress');
  if(!el) return;
  if(months.every(m=>m.spent===0)){el.innerHTML='<div style="color:var(--ink3);font-size:13px;padding:12px 0">Log spending over multiple months to see your progress trend.</div>';return}
  const curPrefix = now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
  el.innerHTML = '<div class="progress-hist">'+months.map(function(m,i){
    const pct = Math.round(m.spent/maxSpent*100);
    const over = totalMonthly>0 && m.spent>totalMonthly;
    const delta = i>0 && months[i-1].spent>0 ? m.spent-months[i-1].spent : null;
    const color = over?'#E05252':m.spent>totalMonthly*.9?'#E09040':'#2DC98A';
    const isCurrentMonth = m.prefix===curPrefix;
    const textColor = color==='#2DC98A'?'#085041':'#fff';
    const amtLabel = m.spent>0 ? ('$'+m.spent.toFixed(0)+(isCurrentMonth?' (MTD)':'')) : '';
    const deltaHtml = (delta!==null&&m.spent>0) ? '<div class="ph-delta '+(delta<0?'imp':'worse')+'">'+(delta<0?'↓':'↑')+'$'+Math.abs(Math.round(delta))+'</div>' : '<div class="ph-delta"></div>';
    return '<div class="ph-row">'
      +'<div class="ph-month">'+m.label+'</div>'
      +'<div class="ph-bar-wrap">'
        +'<div class="ph-bar-fill" style="width:'+(m.spent>0?Math.max(pct,8):0)+'%;background:'+color+'">'
          +'<span class="ph-bar-label" style="color:'+textColor+';font-size:10px">'+amtLabel+'</span>'
        +'</div>'
      +'</div>'
      +deltaHtml
      +'</div>';
  }).join('')+'</div>';
}

function renderIncomeAllocation() {
  const bgt = getBudget();
  const inc = getTotalIncome();
  const el = document.getElementById('income-allocation');
  if(!el) return;
  if(inc <= 0) {
    el.innerHTML = '<div style="color:var(--ink3);font-size:13px;padding:12px 0">Add your income in the Budget tab to see allocation.</div>';
    return;
  }
  const cats = bgt.categories;
  const fixedAmt = cats.filter(c=>c.group==='fixed').reduce((s,c)=>s+c.amt,0);
  const varAmt = cats.filter(c=>c.group==='variable').reduce((s,c)=>s+c.amt,0);
  const finAmt = cats.filter(c=>c.group==='financial').reduce((s,c)=>s+c.amt,0);
  const unalloc = Math.max(0, inc - fixedAmt - varAmt - finAmt);
  const segments = [
    {name:'Housing & fixed bills',amt:fixedAmt,color:'#5B8DEF'},
    {name:'Lifestyle (variable)',amt:varAmt,color:'#C9A84C'},
    {name:'Savings & investments',amt:finAmt,color:'#2DC98A'},
    {name:'Unallocated',amt:unalloc,color:'#3A3835'},
  ].filter(s=>s.amt>0);
  const maxAmt = Math.max(...segments.map(s=>s.amt));
  const ratio = varAmt/inc;
  const ratioColor = ratio<.35?'var(--teal)':ratio<.5?'var(--amber)':'var(--red)';
  const ratioLabel = ratio<.35?'Excellent — below 35%':ratio<.5?'Healthy — 35–50%':'High — above 50%';
  el.innerHTML = '<div style="background:var(--bg2);border:1px solid var(--border);border-radius:var(--r-lg);padding:14px 16px;margin-bottom:6px">'
    + segments.map(s=>{
        const pct=Math.round(s.amt/inc*100);
        const barW=Math.round(s.amt/maxAmt*100);
        return '<div class="alloc-row">'
          +'<div class="alloc-dot" style="background:'+s.color+'"></div>'
          +'<div class="alloc-name">'+s.name+'</div>'
          +'<div class="alloc-bar-wrap"><div class="alloc-bar-fill" style="width:'+barW+'%;background:'+s.color+'"></div></div>'
          +'<div class="alloc-pct">'+pct+'%</div>'
          +'<div class="alloc-amt">$'+s.amt.toFixed(0)+'</div>'
          +'</div>';
      }).join('')
    + '</div>'
    + '<div style="font-size:12px;color:var(--ink3);padding:4px 2px">Lifestyle spending ratio: <strong style="color:'+ratioColor+'">'+Math.round(ratio*100)+'%</strong> · '+ratioLabel+'</div>';
}

function renderBarChart(entries) {
  const now=new Date();
  const days=[];
  if(period==='week'){for(let i=6;i>=0;i--){const d=new Date(now);d.setDate(now.getDate()-i);days.push(d)}}
  else if(period==='month'){const dim=daysInMonth();for(let d=1;d<=dim;d++)days.push(new Date(now.getFullYear(),now.getMonth(),d))}
  else{const uniq=[...new Set(entries.map(e=>e.date))].sort();uniq.forEach(ds=>days.push(new Date(ds+'T00:00:00')))}
  const dayTots=days.map(d=>{
    const dateStr=d.toISOString().slice(0,10);
    return{dateStr,label:period==='week'?['Su','Mo','Tu','We','Th','Fr','Sa'][d.getDay()]:d.getDate(),amt:entries.filter(e=>e.date===dateStr).reduce((s,e)=>s+e.amount,0)};
  });
  const maxA=Math.max(...dayTots.map(d=>d.amt),1);
  const todayDs=today();
  const peakA=Math.max(...dayTots.map(d=>d.amt));
  document.getElementById('chart-lbl').textContent=period==='week'?'Daily spending this week':period==='month'?'Daily spending this month':'All-time by day';
  document.getElementById('bar-chart').innerHTML=dayTots.map(d=>{
    const h=Math.round(d.amt/maxA*100);
    const cls=d.dateStr===todayDs?'b-bar td':d.amt===peakA&&d.amt>0?'b-bar pk':'b-bar';
    return`<div class="b-col"><div class="${cls}" style="height:${h}px"></div><div class="b-lbl">${d.label}</div></div>`;
  }).join('');
}

function renderVsBudget(entries) {
  const bgt = getBudget();
  const mtdE = monthEntries();
  const spentByKey = {};
  mtdE.forEach(e => {
    const k = CAT_TO_KEY[e.category]||e.category;
    spentByKey[k] = (spentByKey[k]||0) + e.amount;
  });

  const days = daysInMonth();
  const dayNum = dayOfMonth();

  // Only show variable + financial with budgets set
  const trackable = bgt.categories.filter(c => c.amt>0 && (c.group==='variable'||c.group==='financial'));

  if(!trackable.length) {
    document.getElementById('vs-bgt-section').innerHTML =
      '<div style="color:var(--ink3);font-size:13px;padding:14px 0">Set up your budget to see category tracking.</div>';
    return;
  }

  const html = trackable.map(cat => {
    const spent = Object.entries(spentByKey)
      .filter(([k]) => k===cat.id || (cat.key && k===cat.key))
      .reduce((s,[,v]) => s+v, 0);
    const pct = Math.min(spent/cat.amt*100, 100);
    const over = spent > cat.amt;
    const color = pct>100?'#E05252':pct>80?'#E09040':cat.group==='financial'?'#2DC98A':'#C9A84C';
    const statusText = over
      ? `$${(spent-cat.amt).toFixed(0)} over budget`
      : `$${(cat.amt-spent).toFixed(0)} remaining`;

    return `<div style="background:var(--bg2);border:1px solid var(--border);border-radius:var(--r);padding:13px 14px;margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <div style="display:flex;align-items:center;gap:8px">
          <span style="font-size:16px">${cat.icon||'·'}</span>
          <span style="font-size:13px;font-weight:500;color:var(--ink)">${cat.name}</span>
          ${cat.group==='financial'?'<span style="font-size:10px;padding:2px 7px;border-radius:99px;background:var(--teal-bg);color:var(--teal)">goal</span>':''}
        </div>
        <span style="font-size:11px;color:${over?'var(--red)':'var(--ink3)'}">${statusText}</span>
      </div>
      <div style="height:5px;background:var(--bg3);border-radius:3px;overflow:hidden;margin-bottom:6px">
        <div style="height:100%;border-radius:3px;background:${color};width:${pct.toFixed(1)}%;transition:width .5s ease"></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--ink3)">
        <span>$${spent.toFixed(0)} spent</span>
        <span>of $${cat.amt} budget</span>
      </div>
    </div>`;
  }).join('');

  document.getElementById('vs-bgt-section').innerHTML = html;
}


function renderCatBreakdown(entries,total) {
  const bycat={};
  entries.forEach(e=>{bycat[e.category]=(bycat[e.category]||0)+e.amount});
  const sorted=Object.entries(bycat).sort((a,b)=>b[1]-a[1]);
  const maxA=sorted[0]?.[1]||1;
  document.getElementById('cat-bd').innerHTML=sorted.map(([cat,amt])=>{
    const pct=total>0?Math.round(amt/total*100):0;
    const bw=Math.round(amt/maxA*100);
    return`<div class="cb-row"><div class="cb-dot" style="background:${CCOLORS[cat]||'#6E6B64'}"></div><div class="cb-name">${CAT_LABELS[cat]||cat}</div><div class="cb-bw"><div class="cb-bf" style="width:${bw}%;background:${CCOLORS[cat]||'#6E6B64'}"></div></div><div class="cb-pct">${pct}%</div><div class="cb-amt">$${amt.toFixed(0)}</div></div>`;
  }).join('')||'<div style="color:var(--ink3);font-size:13px;padding:14px 0">No entries in this period.</div>';
}

function renderHeatmap() {
  const entries=getEntries();
  const now=new Date();
  const dow=['Mo','Tu','We','Th','Fr','Sa','Su'];
  const hmDays=[];
  for(let i=27;i>=0;i--){const d=new Date(now);d.setDate(now.getDate()-i);hmDays.push(d.toISOString().slice(0,10))}
  const grid=Array.from({length:7},()=>Array(4).fill(null));
  hmDays.forEach((dateStr,idx)=>{
    const d=new Date(dateStr+'T00:00:00');
    const row=(d.getDay()+6)%7;
    const col=Math.floor(idx/7);
    const amt=entries.filter(e=>e.date===dateStr).reduce((s,e)=>s+e.amount,0);
    if(col<4)grid[row][col]={dateStr,amt,has:entries.some(e=>e.date===dateStr)};
  });
  const maxA=Math.max(...hmDays.map(ds=>entries.filter(e=>e.date===ds).reduce((s,e)=>s+e.amount,0)),1);
  document.getElementById('heatmap').innerHTML=dow.map((lbl,row)=>{
    const cells=grid[row].map(cell=>{
      if(!cell)return`<div class="hm-cell"></div>`;
      const a=cell.amt/maxA;
      const isToday=cell.dateStr===today();
      const bg=isToday?'var(--gold)':cell.has?`rgba(45,201,138,${(0.15+a*0.85).toFixed(2)})`:'var(--bg3)';
      return`<div class="hm-cell" style="background:${bg}" title="${cell.dateStr}: $${cell.amt.toFixed(0)}"></div>`;
    }).join('');
    return`<div class="hm-col">${cells}<div class="hm-lbl">${lbl}</div></div>`;
  }).join('');
}

/* ════════ RECOMMENDATIONS ════════ */

/* ════════ SUBSCRIPTION DETECTOR ════════ */
function detectSubscriptions() {
  var entries = getEntries();
  var SUBS_KEYWORDS = ['netflix','spotify','hulu','apple','amazon prime','disney','youtube','gym',
    'membership','subscription','monthly','annual','adobe','dropbox','icloud','google one',
    'linkedin','paramount','peacock','hbo','max','audible'];

  // Find recurring-looking entries (same category+note combo appearing multiple months)
  var byKey = {};
  entries.forEach(function(e) {
    var key = e.category + '|' + (e.note || '').toLowerCase().trim();
    var month = e.date.slice(0,7);
    if (!byKey[key]) byKey[key] = {months: new Set(), amount: e.amount, note: e.note, category: e.category, count: 0};
    byKey[key].months.add(month);
    byKey[key].count++;
  });

  // Also check for subscription keywords in notes
  var detected = [];
  entries.forEach(function(e) {
    var note = (e.note || '').toLowerCase();
    var isKnownSub = SUBS_KEYWORDS.some(function(k) { return note.includes(k); });
    if (isKnownSub) {
      var exists = detected.some(function(d) { return d.note === e.note && d.category === e.category; });
      if (!exists) detected.push({name: e.note || CAT_LABELS[e.category] || e.category, amount: e.amount, recurring: true});
    }
  });

  // Add recurring entries (appear in 2+ months)
  Object.values(byKey).forEach(function(v) {
    if (v.months.size >= 2 && v.amount > 0) {
      var name = (v.note || CAT_LABELS[v.category] || v.category);
      var exists = detected.some(function(d) { return d.name === name; });
      if (!exists) detected.push({name: name, amount: v.amount, recurring: v.months.size >= 3});
    }
  });

  // Fallback: show fixed budget categories as "subscriptions"
  if (detected.length === 0) {
    var bgt = getBudget();
    bgt.categories.filter(function(c) { return c.group === 'fixed' && c.amt > 0; }).slice(0,5).forEach(function(c) {
      detected.push({name: c.name, amount: c.amt, recurring: true});
    });
  }

  var total = detected.reduce(function(s, d) { return s + d.amount; }, 0);
  var card = document.getElementById('subs-card');
  var badge = document.getElementById('subs-badge');
  var list = document.getElementById('subs-list');
  if (!card) return;

  badge.textContent = detected.length + ' found · $' + total.toFixed(0) + '/mo';
  badge.style.background = 'var(--gold-bg)';
  badge.style.color = 'var(--gold)';

  if (!detected.length) {
    list.innerHTML = '<div style="font-size:13px;color:var(--ink3);padding:8px 0">No recurring patterns detected yet — log for a few weeks to unlock this.</div>';
    return;
  }

  list.innerHTML = detected.slice(0, 6).map(function(s) {
    var flag = s.recurring ? '<span class="sub-flag warn">Recurring</span>' : '<span class="sub-flag ok">Monthly</span>';
    return '<div class="sub-row"><span class="sub-name">' + (s.name || 'Unknown') + '</span><div style="display:flex;align-items:center;gap:8px"><span class="sub-amt">$' + s.amount.toFixed(0) + '/mo</span>' + flag + '</div></div>';
  }).join('') + (total > 0 ? '<div style="display:flex;justify-content:space-between;align-items:center;padding-top:10px;margin-top:4px;border-top:1px solid var(--border);font-size:13px"><span style="color:var(--ink2)">Total monthly</span><span style="font-family:var(--fd);font-size:16px;color:var(--amber)">$' + total.toFixed(0) + '</span></div>' : '');
}

function refreshInsightsExtras() {
  renderGoals();
  renderBadges();
  detectSubscriptions();
}

function refreshStreak() {
  const s=getStreak();
  document.getElementById('sk-num').textContent=s.days;
  const pct=Math.min(99,Math.round(5+s.days*7));
  document.getElementById('sk-pct').textContent=`top ${100-pct}%`;
  const now=new Date();
  const dots=[];
  for(let i=6;i>=0;i--){
    const d=new Date(now);d.setDate(now.getDate()-i);
    const dateStr=d.toISOString().slice(0,10);
    const has=getEntries().some(e=>e.date===dateStr);
    const isToday=dateStr===today();
    const lbl=['S','M','T','W','T','F','S'][d.getDay()];
    let cls='sd';if(isToday&&has)cls+=' today';else if(has)cls+=' done';
    dots.push(`<div class="${cls}">${lbl}</div>`);
  }
  document.getElementById('sk-dots').innerHTML=dots.join('');
}


var aiBusy = { ask: false, recos: false };

function setAiLoading(kind, isLoading, message) {
  aiBusy[kind] = isLoading;
  var loader = document.getElementById('reco-loading');
  var loaderText = document.getElementById('reco-loading-text');
  var genBtn = document.getElementById('gen-btn');
  var askBtns = document.querySelectorAll('.ai-ask-btn');
  if (loader) loader.style.display = (aiBusy.ask || aiBusy.recos) ? 'block' : 'none';
  if (loaderText && message) loaderText.textContent = message;
  if (genBtn) {
    genBtn.disabled = aiBusy.ask || aiBusy.recos;
    genBtn.textContent = aiBusy.recos ? 'Generating recommendations...' : 'Generate my recommendations →';
  }
  askBtns.forEach(function(btn) {
    btn.disabled = aiBusy.ask || aiBusy.recos;
  });
}

function setAiSource(source) {
  var text = document.getElementById('ai-status-text');
  if (!text) return;
  text.textContent = source === 'anthropic'
    ? 'AI live · personalised to your data'
    : 'AI fallback · calculated from your data';
}

function renderAiError(message) {
  var el = document.getElementById('reco-results');
  if (!el) return;
  el.innerHTML =
    '<div class="rc" style="border-color:rgba(224,82,82,.35)">' +
      '<div class="rc-top"><div class="rc-title" style="color:var(--red)">AI request failed</div></div>' +
      '<div class="rc-body">' + htmlEscape(message || 'Could not reach MONIVO AI right now. Try again in a moment.') + '</div>' +
    '</div>';
}

async function askMonivo(question, btn) {
  if (!requireFeature('ai_recommendations')) return;
  var entries = getEntries();
  var bgt = getBudget();
  var inc = totalIncome();
  var total = entries.reduce(function(s,e){return s+e.amount;},0);
  var uniq = [...new Set(entries.map(function(e){return e.date;}))];
  var avgDay = uniq.length > 0 ? total/uniq.length : 0;
  var varDaily = variableDailyAllowance();
  var mtdSpent = monthEntries().reduce(function(s,e){return s+e.amount;},0);

  var originalText = btn ? btn.textContent : '';
  if (btn) btn.textContent = 'Asking...';
  setAiLoading('ask', true, 'Asking MONIVO about your spending...');
  document.getElementById('reco-results').innerHTML = '';
  document.getElementById('reco-empty').style.display = 'none';

  try {
    var data = await apiFetch('/ai/ask', {
      method: 'POST',
      body: JSON.stringify({question: question})
    });
    var text = (data && data.answer) ? data.answer : '';
    setAiSource(data && data.source);
    document.getElementById('reco-results').innerHTML =
      '<div class="rc" style="border-color:var(--gold-d)">' +
        '<div class="rc-top"><div class="rc-title" style="color:var(--gold)">Q: ' + htmlEscape(question) + '</div></div>' +
        '<div class="rc-body">' + htmlEscape(text || 'Unable to answer right now.') + '</div>' +
      '</div>';
  } catch(e) {
    if (e && e.featureAccess) {
      document.getElementById('reco-results').innerHTML = '';
      return;
    }
    var fallback = '';
    var q = question.toLowerCase();
    if (q.includes('afford')) fallback = 'Based on your daily allowance of $' + varDaily.toFixed(0) + ', a $200 purchase would use ' + Math.round(200/Math.max(varDaily,1)) + ' days of spending. If your variable budget this month has $' + (Math.max(0, bgt.categories.filter(function(c){return c.group==="variable";}).reduce(function(s,c){return s+c.amt;},0) - mtdSpent)).toFixed(0) + ' remaining, you can afford it without going over.';
    else if (q.includes('overspend')) fallback = 'Your average daily spend is $' + avgDay.toFixed(0) + ' vs a $' + varDaily.toFixed(0) + ' daily allowance. Overspending usually concentrates in 1-2 categories — check your Reports tab to see which day and category drove it.';
    else fallback = 'Based on your income of $' + inc + '/month, saving 15-20% means $' + Math.round(inc*0.17) + '-$' + Math.round(inc*0.2) + '/month. Your current savings setup shows ' + (bgt.categories.filter(function(c){return c.group==="financial";}).reduce(function(s,c){return s+c.amt;},0)) + '/month allocated.';
    setAiSource('fallback');
    document.getElementById('reco-results').innerHTML =
      '<div class="rc" style="border-color:var(--gold-d)">' +
        '<div class="rc-top"><div class="rc-title" style="color:var(--gold)">Q: ' + htmlEscape(question) + '</div></div>' +
        '<div class="rc-body">' + htmlEscape(fallback) + '</div>' +
      '</div>';
  } finally {
    if (btn) btn.textContent = originalText;
    setAiLoading('ask', false);
  }
}



/* ════════ MONEY SHOCK SCAN ════════ */
function updateScanPreview() {
  var inc   = parseFloat(document.getElementById('scan-income').value)  || 0;
  var bills = parseFloat(document.getElementById('scan-bills').value)   || 0;
  var sav   = parseFloat(document.getElementById('scan-savings').value) || 0;
  if (!inc) { document.getElementById('scan-preview').style.display = 'none'; return; }
  document.getElementById('scan-preview').style.display = 'block';
  var days = new Date(new Date().getFullYear(), new Date().getMonth()+1, 0).getDate();
  var lifestyle = Math.max(0, inc - bills - sav);
  var daily = lifestyle / days;
  var savRate = Math.round(sav / inc * 100);
  var expRatio = bills / inc;
  // Health score
  var score = 40 + Math.min(savRate * 2, 30) + (expRatio < 0.4 ? 20 : expRatio < 0.6 ? 10 : 0) + (daily > 50 ? 10 : daily > 20 ? 5 : 0);
  score = Math.min(Math.max(Math.round(score), 5), 100);
  // Areas to improve
  var leakageItems = [];
  if (expRatio > 0.5) leakageItems.push('⚠️ Fixed bills are ' + Math.round(expRatio*100) + '% of income');
  if (savRate < 10)   leakageItems.push('📉 Savings rate: only ' + savRate + '%');
  if (lifestyle / inc > 0.6) leakageItems.push('💳 Lifestyle spend is ' + Math.round(lifestyle/inc*100) + '% of income');
  // Realistic recovery: 10-15% of lifestyle through better habits
  // Realistic: ~5% of lifestyle, capped at $5,000/year
  var annualRecovery = Math.min(Math.round(lifestyle * 0.05 * 12), 5000);
  document.getElementById('scan-daily-num').textContent = '$' + Math.round(daily);
  document.getElementById('scan-score-num').textContent = score;
  document.getElementById('scan-leakage').innerHTML = leakageItems.length
    ? '<div style="font-size:11px;color:var(--ink3);text-transform:uppercase;letter-spacing:.08em;margin-bottom:6px">Areas to improve</div>' + leakageItems.join('<br>')
    : '<div style="color:var(--teal)">✓ Your finances look strong on paper</div>';
  var recEl = document.getElementById('scan-recovery');
  if (annualRecovery > 500) {
    recEl.textContent = '💡 MONIVO could help you find $' + annualRecovery.toLocaleString() + '/year in savings';
    recEl.style.display = 'block';
  } else {
    recEl.style.display = 'none';
  }
  // Pre-fill budget with these numbers
  // Preview only — persisted on completeScan
  _cache.income = {salary:inc,side:0,passive:0,savingsGoal:sav,investGoal:0};
}

async function completeScan() {
  if (!_cache.user?.emailVerified) {
    sendOtpAndVerify(function() { completeScan(); });
    return;
  }
  const inc   = parseFloat(document.getElementById('scan-income')?.value)  || 0;
  const sav   = parseFloat(document.getElementById('scan-savings')?.value) || 0;
  if (inc > 0) {
    apiFetch('/income', {
      method: 'PUT',
      body: JSON.stringify({ salary:inc, side:0, passive:0, savingsGoal:sav, investGoal:0 }),
    }).then(updated => { if (updated) _cache.income = updated; });
  }
  loadAndEnterApp();
}

/* ════════ LIFE GOALS ════════ */
const GOAL_ICONS = {emergency:'🛡',vacation:'✈️',house:'🏠',debt:'📉',invest:'📈',other:'⭐'};

function getGoals() { return _cache.goals ?? []; }

function calcPreview() {
  var inc  = parseFloat(document.getElementById('pc-income').value)  || 0;
  var rent = parseFloat(document.getElementById('pc-rent').value)    || 0;
  var sav  = parseFloat(document.getElementById('pc-savings').value) || 0;
  var now  = new Date();
  var days = new Date(now.getFullYear(), now.getMonth()+1, 0).getDate();

  var lifestyle = Math.max(0, inc - rent - sav);
  var daily     = inc > 0 ? lifestyle / days : 0;
  var savRate   = inc > 0 ? Math.round(sav / inc * 100) : 0;
  var expRatio  = inc > 0 ? rent / inc : 1.0;

  // Clarity score 0–100 (0 when no income entered)
  var score = 0;
  if (inc > 0) {
    score = 40;
    score += Math.min(savRate * 2, 30);
    score += expRatio < 0.5 ? 20 : expRatio < 0.7 ? 10 : 0;
    score += daily > 50 ? 10 : daily > 20 ? 5 : 0;
    score = Math.min(Math.max(Math.round(score), 5), 100);
  }

  var optimal    = inc * 0.5;
  var overSpend  = Math.max(0, lifestyle - optimal);
  var annual     = overSpend > 0 ? Math.round(overSpend * 12) : Math.round(lifestyle * 0.1 * 12);
  var overAmt    = overSpend > 0 ? Math.round(overSpend) : Math.round(lifestyle * 0.1);

  // Update score display
  var scoreEl = document.getElementById('pc-daily');
  if (scoreEl) scoreEl.innerHTML = (inc > 0 ? score : '—') + '<span style="font-size:20px;color:var(--ink3)">/100</span>';

  // Update score bar
  var fillEl = document.getElementById('ucc-score-fill');
  if (fillEl) fillEl.style.width = (inc > 0 ? score : 0) + '%';

  // Update daily safe to spend
  var dailyEl = document.getElementById('pc-monthly');
  if (dailyEl) dailyEl.textContent = inc > 0 ? '$' + Math.round(daily) : '$—';

  // Update over/annual
  var overEl = document.getElementById('ucc-over');
  if (overEl) overEl.textContent = inc > 0 ? '$' + overAmt : '$—';

  var annEl = document.getElementById('ucc-annual');
  if (annEl) annEl.textContent = inc > 0 ? '$' + annual.toLocaleString() : '$—';
}


async function saveGoal() {
  var name   = document.getElementById('gm-name').value.trim();
  var target = parseFloat(document.getElementById('gm-target').value) || 0;
  var saved  = parseFloat(document.getElementById('gm-saved').value)  || 0;
  var type   = document.getElementById('gm-type').value;
  if (!name || !target) { showAuthToast('Please enter a goal name and target amount.', 'error'); return; }
  mclose('goal-modal');
  try {
    const created = await apiFetch('/goals', {
      method:'POST',
      body: JSON.stringify({name, target, saved, goalType:type}),
    });
    if (created) { if (!_cache.goals) _cache.goals=[]; _cache.goals.push(created); }
    renderGoals();
    showAuthToast('Goal saved.', 'success');
  } catch(e) { console.error('Goal save failed:', e); showAuthToast(errorMessage(e, 'Could not save goal.'), 'error'); }
}

function openGoalModal() {
  document.getElementById('gm-name').value='';
  document.getElementById('gm-target').value='';
  document.getElementById('gm-saved').value='';
  document.getElementById('gm-type').value='emergency';
  document.getElementById('goal-modal').classList.add('on');
}

function renderGoals() {
  var el = document.getElementById('goals-list');
  if (!el) return;
  var goals = getGoals();
  if (!goals.length) {
    el.innerHTML = '<div class="goal-empty" onclick="openGoalModal()">+ Add your first goal — emergency fund, vacation, house…</div>';
    return;
  }
  el.innerHTML = goals.map(function(g) {
    var pct = Math.min(Math.round(g.saved/g.target*100), 100);
    var icon = GOAL_ICONS[g.type]||'⭐';
    var remaining = Math.max(0, g.target - g.saved);
    return '<div class="goal-card">'
      +'<div class="goal-head"><span class="goal-icon">'+icon+'</span><span class="goal-name">'+g.name+'</span><span class="goal-pct">'+pct+'%</span></div>'
      +'<div class="goal-bar-wrap"><div class="goal-bar-fill" style="width:'+pct+'%"></div></div>'
      +'<div class="goal-amounts"><span>$'+g.saved.toLocaleString()+' saved</span><span>$'+remaining.toLocaleString()+' to go</span><span>Goal: $'+g.target.toLocaleString()+'</span></div>'
      +'</div>';
  }).join('');
}

/* ════════ ACHIEVEMENT BADGES ════════ */
function renderBadges() {
  var el = document.getElementById('badges-row');
  if (!el) return;
  var s = getStreak();
  var entries = getEntries();
  var bgt = getBudget();
  var inc = totalIncome();
  var mtdE = monthEntries();
  var mtdSpent = mtdE.reduce(function(a,e){return a+e.amount;},0);
  var totalM = bgt.categories.reduce(function(a,c){return a+c.amt;},0);
  var finM = bgt.categories.filter(function(c){return c.group==='financial';}).reduce(function(a,c){return a+c.amt;},0);

  var earned = [];
  if (s.days >= 3)  earned.push({label:'🔥 '+s.days+'-day streak', cls:'gold'});
  if (s.days >= 7)  earned.push({label:'🏆 Week warrior', cls:'gold'});
  if (s.days >= 30) earned.push({label:'💎 30-day legend', cls:'gold'});
  if (entries.length >= 10) earned.push({label:'📝 Consistent logger', cls:'teal'});
  if (inc > 0 && finM/inc >= 0.15) earned.push({label:'💰 15%+ saver', cls:'teal'});
  if (totalM > 0 && mtdSpent <= totalM * 0.9) earned.push({label:'✓ Under budget', cls:'teal'});
  if (entries.length >= 50) earned.push({label:'🌟 50 entries', cls:'blue'});
  if (!earned.length) earned.push({label:'🎯 Start logging to earn badges', cls:'blue'});

  el.innerHTML = earned.map(function(b) {
    return '<div class="badge-chip '+b.cls+'">'+b.label+'</div>';
  }).join('');
}

/* ════════ WEEKLY REPORT ════════ */
function showWeeklyReport() {
  var panel = document.getElementById('weekly-report-panel');
  if (!panel) return;
  if (panel.style.display !== 'none') { panel.style.display='none'; return; }

  var now = new Date();
  var day = now.getDay();
  var monday = new Date(now); monday.setDate(now.getDate()-((day+6)%7)); monday.setHours(0,0,0,0);
  var weekE = getEntries().filter(function(e){ return new Date(e.date+'T00:00:00') >= monday; });
  var total = weekE.reduce(function(s,e){return s+e.amount;},0);
  var bgt = getBudget();
  var weekBudget = bgt.categories.filter(function(c){return c.group==='variable';}).reduce(function(s,c){return s+c.amt;},0) * 7/30;
  var diff = total - weekBudget;
  var bycat = {};
  weekE.forEach(function(e){ bycat[e.category]=(bycat[e.category]||0)+e.amount; });
  var sorted = Object.entries(bycat).sort(function(a,b){return b[1]-a[1];}).slice(0,4);
  var maxAmt = sorted[0]?sorted[0][1]:1;
  var opp = Math.abs(diff)*0.5;
  var dateStr = monday.toLocaleDateString('en-US',{month:'short',day:'numeric'})+' – '+now.toLocaleDateString('en-US',{month:'short',day:'numeric'});

  panel.style.display = 'block';
  panel.innerHTML = '<div class="wr-card">'
    +'<div class="wr-head"><div class="wr-title">Your week with money</div><div class="wr-date">'+dateStr+'</div></div>'
    +'<div class="wr-row"><span class="wr-label">You spent</span><span class="wr-val">$'+total.toFixed(0)+'</span></div>'
    +'<div class="wr-row"><span class="wr-label">Budget target</span><span class="wr-val">$'+Math.round(weekBudget)+'</span></div>'
    +'<div class="wr-row"><span class="wr-label">Difference</span><span class="wr-val '+(diff>0?'over':'under')+'">'+(diff>0?'+':'')+diff.toFixed(0)+'</span></div>'
    +(sorted.length ? '<div class="wr-cats"><div style="font-size:11px;color:var(--ink3);text-transform:uppercase;letter-spacing:.08em;margin-bottom:8px">Top categories</div>'
      +sorted.map(function(c){
        var pct=Math.round(c[1]/maxAmt*100);
        return '<div class="wr-cat-row"><span style="width:80px;flex-shrink:0">'+(CAT_LABELS[c[0]]||c[0])+'</span><div class="wr-cat-bar"><div class="wr-cat-fill" style="width:'+pct+'%"></div></div><span style="min-width:44px;text-align:right">$'+c[1].toFixed(0)+'</span></div>';
      }).join('')+'</div>' : '')
    +(opp>5?'<div class="wr-opp">💡 Savings opportunity next week: ~$'+opp.toFixed(0)+'</div>':'')
    +'</div>';
}


/* ════════ FINANCIAL CLARITY SCORE (landing) ════════ */

/* ════════ AUTOPILOT MODE ════════ */
var currentAutopilot = 'balanced';
var AUTOPILOT_HINTS = {
  aggressive: '🚀 Aggressive saving: variable budgets cut by 20%, savings target increased. Best for building an emergency fund fast.',
  balanced:   '⚖️ Balanced: budgets set to 100% of your income-based defaults. Steady progress without lifestyle sacrifice.',
  free:       '🌊 Spend freely but safe: variable budgets increased by 15%, savings minimum maintained. More day-to-day flexibility.'
};
var AUTOPILOT_MULTIPLIERS = { aggressive: 0.80, balanced: 1.0, free: 1.15 };

async function setAutopilot(mode) {
  currentAutopilot = mode;
  document.querySelectorAll('.ap-btn').forEach(function(b) { b.classList.remove('on'); });
  var btn = document.getElementById('ap-' + mode);
  if (btn) btn.classList.add('on');
  var hint = document.getElementById('ap-hint');
  if (hint) hint.textContent = AUTOPILOT_HINTS[mode];

  // Optimistic local update via multiplier
  var mult = AUTOPILOT_MULTIPLIERS[mode];
  (_cache.budget || []).forEach(function(c) {
    if (c.groupType === 'variable') {
      // Use the defined baseAmount, or current amount if base is missing
      const base = parseFloat(String(c.baseAmount || c.amount || 0));
      if (base > 0 && !c.baseAmount) c.baseAmount = base; // sync locally
      
      c.amount = Math.round(base * mult * 100) / 100;
    }
  });
  refreshBudget(); refreshToday();

  // Persist
  try {
    const updated = await apiFetch('/budget/autopilot', {
      method:'POST',
      body: JSON.stringify({ mode: mode }), // explicit property for strict validation
    });
    if (updated) {
      _cache.budget = updated;
      refreshBudget();
      refreshToday();
      showAuthToast('Autopilot budget updated.', 'success');
    }
  } catch(e) {
    console.error('[Autopilot] persistence failed:', e);
    showAuthToast(errorMessage(e, 'Could not update autopilot budget.'), 'error');
  }
}

/* ════════ SAVINGS IMPACT VISUALIZATION ════════ */
function renderSavingsImpact() {
  var card = document.getElementById('savings-impact-card');
  var content = document.getElementById('savings-impact-content');
  if (!card || !content) return;
  var entries = getEntries();
  var bgt = getBudget();
  var bycat = {};
  monthEntries().forEach(function(e){ bycat[e.category]=(bycat[e.category]||0)+e.amount; });
  var sorted = Object.entries(bycat).sort(function(a,b){return b[1]-a[1];});
  if (!sorted.length) { card.style.display='none'; return; }
  var top = sorted[0];
  var catBudget = bgt.categories.find(function(c){ return c.key===top[0]||c.id===top[0]; });
  var budgeted = catBudget ? catBudget.amt : top[1];
  var reduction = Math.max(0, top[1] - budgeted * 0.85); // 15% reduction
  if (reduction < 10) { card.style.display='none'; return; }
  card.style.display = 'block';
  var monthly = reduction;
  var y5 = Math.round(monthly * 12 * 5 * 1.07**5); // with 7% growth
  var y10 = Math.round(monthly * 12 * 10 * 1.07**10);
  var catName = CAT_LABELS[top[0]] || top[0];
  content.innerHTML =
    '<div style="font-size:13px;color:var(--ink2);margin-bottom:10px">If you reduce <strong>' + catName + '</strong> by $' + Math.round(reduction) + '/month:</div>'
    + '<div class="si-row"><span class="si-label">1 year saved</span><span class="si-val">$' + Math.round(monthly*12).toLocaleString() + '</span></div>'
    + '<div class="si-row"><span class="si-label">5 years (with growth)</span><span class="si-val">$' + y5.toLocaleString() + '</span></div>'
    + '<div class="si-row"><span class="si-label">10 years (with growth)</span><span class="si-val">$' + y10.toLocaleString() + '</span></div>'
    + '<div class="si-cta">Equivalent to a Hawaii vacation, emergency fund, or down payment start.</div>';
}

/* ════════ HEALTH SCORE TREND ════════ */
function renderHealthTrend() {
  var el = document.getElementById('health-trend');
  var lblEl = document.getElementById('health-trend-labels');
  if (!el) return;
  // Generate 6 months of simulated + real trend data
  var allE = getEntries();
  var now = new Date();
  var months = [];
  for (var m = 5; m >= 0; m--) {
    var d = new Date(now.getFullYear(), now.getMonth()-m, 1);
    var pfx = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    var mE = allE.filter(function(e){return e.date.startsWith(pfx);});
    var spent = mE.reduce(function(s,e){return s+e.amount;},0);
    // Simulate score based on spending relative to budget
    var bgt = getBudget();
    var totalM = bgt.categories.reduce(function(s,c){return s+c.amt;},0);
    var rawScore = totalM > 0 && spent > 0 ? Math.min(95, 40 + Math.round(40 * (1 - spent/totalM)) + Math.round(Math.random()*10)) : 0;
    months.push({label: d.toLocaleDateString('en-US',{month:'short'}), score: rawScore});
  }
  // Overlay real current score if available
  var {score} = calcHealthScore();
  if (score) months[5].score = score;
  var maxScore = Math.max(...months.map(function(m){return m.score;}), 1);
  el.innerHTML = months.map(function(m) {
    var h = m.score > 0 ? Math.round(m.score/maxScore*40) : 3;
    var color = m.score >= 70 ? 'var(--teal)' : m.score >= 40 ? 'var(--amber)' : 'var(--red)';
    return '<div class="ht-bar-wrap"><div class="ht-bar" style="height:'+h+'px;background:'+color+'"></div></div>';
  }).join('');
  if (lblEl) lblEl.innerHTML = months.map(function(m) {
    return '<div class="ht-label" style="flex:1;text-align:center">'+m.label+(m.score>0?'<br><span style="color:var(--teal);font-size:9px">'+m.score+'</span>':'')+'</div>';
  }).join('');
}

/* ════════ ANONYMOUS BENCHMARKS ════════ */
var BENCHMARKS = {
  dining:     {avg:320, label:'Dining'},
  groceries:  {avg:280, label:'Groceries'},
  transport:  {avg:180, label:'Transport'},
  shopping:   {avg:240, label:'Shopping'},
  fun:        {avg:150, label:'Entertainment'},
  health:     {avg:90,  label:'Health'},
};

function renderBenchmarks() {
  var el = document.getElementById('benchmarks-section');
  if (!el) return;
  var bycat = {};
  monthEntries().forEach(function(e){ bycat[e.category]=(bycat[e.category]||0)+e.amount; });
  var rows = Object.entries(BENCHMARKS).filter(function(pair){ return bycat[pair[0]] || pair[1].avg; }).slice(0,4);
  if (!rows.length || !Object.keys(bycat).length) {
    el.innerHTML = '<div style="color:var(--ink3);font-size:13px">Log a few weeks to see how you compare to people like you.</div>';
    return;
  }
  el.innerHTML = rows.map(function(pair) {
    var cat = pair[0]; var bm = pair[1];
    var yours = Math.round(bycat[cat] || 0);
    var avg = bm.avg;
    var maxAmt = Math.max(yours, avg, 1);
    var yourPct = Math.round(yours/maxAmt*100);
    var avgPct = Math.round(avg/maxAmt*100);
    var isOver = yours >= avg * 1.1;
    var badgeTxt = isOver ? '↑ above avg' : '✓ below avg';
    var badgeCls = isOver ? 'over' : 'good';
    var yourColor = isOver ? 'var(--amber)' : 'var(--teal)';
    return '<div class="bm-row">'
      +'<span class="bm-cat">'+bm.label+'</span>'
      +'<div class="bm-bars">'
        +'<div class="bm-bar-wrap"><div class="bm-bar-you" style="width:'+yourPct+'%;background:'+yourColor+'"></div><div class="bm-bar-avg" style="width:'+avgPct+'%"></div></div>'
        +'<div class="bm-labels"><span style="color:'+yourColor+'">You $'+yours+'</span><span>Avg $'+avg+'</span></div>'
      +'</div>'
      +'<span class="bm-badge '+badgeCls+'">'+badgeTxt+'</span>'
      +'</div>';
  }).join('');
}

async function genRecos() {
  if (!requireFeature('ai_recommendations')) return;
  const entries=getEntries();
  if(entries.length<3){
    document.getElementById('reco-empty').style.display='block';
    document.getElementById('reco-results').innerHTML='';
    return;
  }
  setAiLoading('recos', true, 'Generating personalised recommendations...');
  document.getElementById('reco-results').innerHTML='';
  document.getElementById('reco-empty').style.display='none';

  const bgt=getBudget();
  const total=entries.reduce((s,e)=>s+e.amount,0);
  const bycat={};entries.forEach(e=>{bycat[e.category]=(bycat[e.category]||0)+e.amount});
  const topCats=Object.entries(bycat).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const uniqDays=[...new Set(entries.map(e=>e.date))];
  const avgDay=total/Math.max(uniqDays.length,1);
  const totalMonthly=bgt.categories.reduce((s,c)=>s+c.amt,0);
  const variableMonthly=bgt.categories.filter(c=>c.group==='variable').reduce((s,c)=>s+c.amt,0);
  const savingsMonthly=bgt.categories.filter(c=>c.group==='financial').reduce((s,c)=>s+c.amt,0);
  const dayTots=[0,1,2,3,4,5,6].map(dow=>{
    const de=entries.filter(e=>new Date(e.date+'T00:00:00').getDay()===dow);
    return de.reduce((s,e)=>s+e.amount,0)/Math.max(uniqDays.filter(d=>new Date(d+'T00:00:00').getDay()===dow).length,1);
  });
  const dayNames=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const peakDow=dayTots.indexOf(Math.max(...dayTots));
  const avgOther=dayTots.filter((_,i)=>i!==peakDow).reduce((s,v)=>s+v,0)/6;
  // Guard: only compute peakMult when avgOther is meaningful (>= $2/day avg).
  // With only 6 days of data, most DOWs have zero spend, making the ratio explode.
  // Cap at 5.0x to keep the insight card readable and credible.
  const rawPeakMult = avgOther >= 2 ? dayTots[peakDow] / avgOther : null;
  const peakMult = rawPeakMult !== null ? Math.min(rawPeakMult, 5.0).toFixed(1) : null;
  const income=bgt.income||0;
  const savRate=income>0?Math.round(savingsMonthly/income*100):null;

  try {
    const data = await apiFetch('/ai/recommendations',{
      method:'POST',
      body:JSON.stringify({})
    });
    let recos;
    try {
      if (data && Array.isArray(data.recommendations) && data.recommendations.length > 0) {
        recos = data.recommendations;
      } else {
        recos = fallbackRecos(topCats,avgDay,bgt,peakDow,dayNames,peakMult);
      }
    } catch(e) { recos=fallbackRecos(topCats,avgDay,bgt,peakDow,dayNames,peakMult); }
    setAiSource(data && data.source);
    renderRecos(recos);
  } catch(e) {
    setAiSource('fallback');
    if (e && e.featureAccess) {
      document.getElementById('reco-results').innerHTML = '';
    } else {
      showAuthToast(errorMessage(e, 'Using calculated recommendations while AI is unavailable.'), 'info');
      renderRecos(fallbackRecos(topCats,avgDay,bgt,peakDow,dayNames,peakMult));
    }
  } finally {
    setAiLoading('recos', false);
  }
}

function fallbackRecos(topCats,avgDay,bgt,peakDow,dayNames,peakMult) {
  var top=topCats[0];
  var varM=bgt.categories.filter(function(c){return c.group==="variable";}).reduce(function(s,c){return s+c.amt;},0);
  var projSpend=Math.round(avgDay*30);
  var diff=Math.abs(Math.round(projSpend-varM));
  var topAmt=top?Math.round(top[1]):0;
  var topName=top?(CAT_LABELS[top[0]]||top[0]):"your top category";
  var peakMultNum = peakMult !== null ? Math.min(parseFloat(peakMult), 5.0) : 1.5;
  var peakSaving=Math.round(avgDay*(peakMultNum-1)*4);
  var dayName=dayNames[peakDow];
  var overBudget=projSpend>varM;
  return [
    {title:dayName+"s are your most expensive day",
     body:"You spend "+peakMultNum+"x more on "+dayName+"s than your daily average of $"+Math.round(avgDay)+". Capping one outing could recover $"+peakSaving+"/month — that is $"+(peakSaving*12)+" per year.",
     impact:"high", saving:"$"+peakSaving+"/month", action:"Set a budget alert"},
    {title:topName+" is your highest-spend category",
     body:"You have logged $"+topAmt+" on "+topName+" this period. A 15% reduction saves $"+Math.round(topAmt*.15)+"/month without a major lifestyle change.",
     impact:"high", saving:top?"$"+Math.round(top[1]*.15)+"/month":"—", action:"See category entries"},
    {title:overBudget?"On pace to overspend this month":"On pace to stay within budget",
     body:"At $"+Math.round(avgDay)+"/day your projected spend is $"+projSpend+". Your variable budget is $"+varM+". "+(overBudget?"That is $"+diff+" over — reduce "+topName+" to close the gap.":"You have $"+diff+" of buffer remaining."),
     impact:"med", saving:"$"+diff+"/month", action:"Review budget"},
    {title:"Awareness is already working",
     body:"You have "+getEntries().length+" transactions logged. Research shows manual tracking alone reduces spending 10-15% within two weeks.",
     impact:"info", saving:"—", action:"See my streak"}
  ];
}

function renderRecos(recos) {
  document.getElementById('reco-results').innerHTML = recos.map((r,i) => {
    // Determine action type from action label
    const actionLabel = r.action || 'Got it';
    let onclick = '';
    if(/dining|coffee|restaurant|food/i.test(actionLabel+r.title)) {
      onclick = "recoAction(this,'dining','cap')";
    } else if(/budget|set.*limit|spending.*limit/i.test(actionLabel)) {
      onclick = "recoAction(this,'','budget')";
    } else if(/streak|habit|log/i.test(actionLabel)) {
      onclick = "recoAction(this,'','streak')";
    } else if(/review|see.*entries|entries/i.test(actionLabel)) {
      onclick = "recoAction(this,'','view')";
    } else {
      onclick = "recoAction(this,'','ack')";
    }
    return `<div class="reco-card">
      <div class="rc-top">
        <div class="rc-title">${htmlEscape(r.title)}</div>
        <div class="rc-imp ${htmlEscape(r.impact)}">${r.impact==='high'?'High impact':r.impact==='med'?'Medium':'Insight'}</div>
      </div>
      <div class="rc-body">${htmlEscape(r.body)}</div>
      ${r.saving&&r.saving!=='—' ? '<div class="rc-save">'+htmlEscape(r.saving)+'</div><div class="rc-save-l">potential monthly saving</div>' : ''}
      <button class="rc-action" onclick="${onclick}">${htmlEscape(actionLabel)}</button>
    </div>`;
  }).join('');
}

function recoAction(btn, category, type) {
  btn.disabled = true;
  if(type==='budget') {
    btn.textContent = 'Opening budget tab…';
    setTimeout(()=>tab('budget'), 400);
  } else if(type==='view') {
    btn.textContent = 'Opening reports…';
    setTimeout(()=>tab('reports'), 400);
  } else if(type==='streak') {
    btn.textContent = 'See your streak →';
    setTimeout(()=>tab('reco'), 400);
  } else if(type==='cap') {
    btn.textContent = 'Limit set in budget ✓';
  } else {
    btn.textContent = 'Noted ✓';
  }
}


/* ════════ TAB ROUTER ════════ */
function tab(name) {
  document.querySelectorAll('.app-scr').forEach(s=>s.classList.remove('on'));
  document.querySelectorAll('.nav-b').forEach(b=>b.classList.remove('on'));
  document.getElementById('sc-'+name).classList.add('on');
  document.getElementById('nb-'+name).classList.add('on');
  if(name==='today')  refreshToday();
  if(name==='budget') refreshBudget();
  if(name==='reports'){refreshReports()}
  if(name==='reco')   {refreshStreak(); refreshInsightsExtras(); renderBadges();}
  if(name==='log')    {refreshDailyAvail()}
  if(name==='profile') renderProfile();
}

/* ════════ MODAL HELPERS ════════ */
function mclose(id,e) {
  if(!e||e.target===document.getElementById(id)) document.getElementById(id).classList.remove('on');
}
function closeModal(id,e) { mclose(id,e); }

/* ════════ LANDING SCROLL NAV ════════ */
window.addEventListener('scroll',()=>{
  const nav=document.getElementById('l-nav');
  if(nav)nav.classList.toggle('s',window.scrollY>40);
});

function toggleMobileMenu(){
  const m=document.getElementById('mobile-menu');
  const btn=document.getElementById('l-menu-btn');
  if(!m) return;
  const isOpen=m.classList.toggle('on');
  if(btn) btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

/* ════════ KEYBOARD ════════ */
document.addEventListener('keydown',e=>{
  const app=document.getElementById('page-app');
  if(!app?.classList.contains('active'))return;
  const logSc=document.getElementById('sc-log');
  if(!logSc?.classList.contains('on'))return;
  if(e.key>='0'&&e.key<='9'){amtStr+=amtStr.replace('.','').length<6?e.key:'';document.getElementById('amt-val').textContent=amtStr||'0';document.getElementById('log-sub').disabled=!(parseFloat(amtStr)>0)}
  else if(e.key==='.'&&!amtStr.includes('.')){amtStr+='.';document.getElementById('amt-val').textContent=amtStr}
  else if(e.key==='Backspace'){amtStr=amtStr.slice(0,-1);document.getElementById('amt-val').textContent=amtStr||'0';document.getElementById('log-sub').disabled=!(parseFloat(amtStr)>0)}
  else if(e.key==='Enter')submitLog();
});

/* ════════ INIT ════════ */
function htmlEscape(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function(ch) {
    return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch];
  });
}

async function syncLandingFeatureCatalog() {
  var grid = document.querySelector('#feat .feat-grid');
  if (!grid) return;
  try {
    var res = await fetch(API_BASE + '/payments/features', { credentials: 'include' });
    if (!res.ok) return;
    var payload = await res.json();
    var catalog = payload.data || payload;
    if (!catalog || !Array.isArray(catalog.features) || !catalog.plans) return;
    var icons = {
      core_app:'💰', income:'💼', budget:'📊', entries:'✍️', streak:'🔥',
      goals:'🎯', reports:'📈', ai_recommendations:'🧠', bank_sync:'🏦',
      subscription_detector:'🔁', bill_calendar:'📅', receipt_ocr:'📷',
      true_cost_full:'⚖️', couples_household:'💑'
    };
    var links = {
      receipt_ocr:'/ocr.html',
      true_cost_full:'/true-cost.html',
      bill_calendar:'/bills.html',
      couples_household:'/couples.html'
    };
    function planLabel(key) {
      var plans = catalog.plans || {};
      if ((plans.free || []).indexOf(key) !== -1) return ['Free','var(--teal-bg)','var(--teal)'];
      if ((plans.trial || []).indexOf(key) !== -1) return ['Free trial','var(--teal-bg)','var(--teal)'];
      if ((plans.pro || []).indexOf(key) !== -1) return ['Pro','var(--gold-bg)','var(--gold)'];
      if ((plans.premium || []).indexOf(key) !== -1) return ['Premium','rgba(155,114,239,.12)','var(--purple)'];
      if ((plans.enterprise || []).indexOf(key) !== -1) return ['Enterprise','var(--teal-bg)','var(--teal)'];
      return ['Off','var(--bg3)','var(--ink3)'];
    }
    grid.innerHTML = catalog.features.map(function(feature) {
      var badge = planLabel(feature.key);
      var click = links[feature.key] ? ' clickable" onclick="openFeaturePage(\'' + links[feature.key] + '\')"' : '"';
      return '<div class="feat-card' + click + '>' +
        '<div class="feat-icon">' + (icons[feature.key] || '✓') + '</div>' +
        '<div class="feat-t">' + htmlEscape(feature.label) +
        ' <span style="font-size:10px;padding:2px 7px;border-radius:99px;background:' + badge[1] + ';color:' + badge[2] + ';vertical-align:middle">' + htmlEscape(badge[0]) + '</span></div>' +
        '<div class="feat-b">' + htmlEscape(feature.description) + '</div>' +
      '</div>';
    }).join('') +
    '<div class="feat-card clickable" onclick="location.href=\'/teams.html\'"><div class="feat-icon">🏢</div><div class="feat-t">MONIVO for Teams <span style="font-size:10px;padding:2px 7px;border-radius:99px;background:var(--teal-bg);color:var(--teal);vertical-align:middle">Teams</span></div><div class="feat-b">Full Premium for every employee. HR sees aggregate adoption only, never individual financial data.</div></div>';
    var title = document.querySelector('#feat .sec-title');
    if (title) title.innerHTML = 'One engine.<br>' + catalog.features.length + ' dynamic features.';
    var byKey = {};
    catalog.features.forEach(function(feature) { byKey[feature.key] = feature; });
    function renderPlanFeatures(plan) {
      return (catalog.plans[plan] || []).map(function(key) {
        var feature = byKey[key];
        if (!feature) return '';
        var linked = links[key] ? ' class="clickable-feature" onclick="openFeaturePage(\'' + links[key] + '\')"' : '';
        return '<li' + linked + '>&#10003; ' + htmlEscape(feature.label) + '</li>';
      }).join('');
    }
    var lists = document.querySelectorAll('#pricing .price-feats');
    if (lists[0]) lists[0].innerHTML = renderPlanFeatures('trial') || '<li>&#10003; Trial access</li>';
    if (lists[1]) lists[1].innerHTML = renderPlanFeatures('pro') || '<li>&#10003; Pro access</li>';
    if (lists[2]) lists[2].innerHTML = renderPlanFeatures('premium') || '<li>&#10003; Premium access</li>';
  } catch (e) {
    return;
  }
}

(async function init(){
  // Always start on landing page
  // Wire up input listeners (avoids CSP issues with inline oninput=)
  function wireInput(id, fn) {
    var el = document.getElementById(id);
    if (el) el.addEventListener('input', fn);
  }
  // Landing calculator inputs use oninput= directly
  // Scan page inputs use oninput= directly
  // Income modal
  var incIds = ['im-salary','im-side','im-passive','im-savings','im-invest'];
  incIds.forEach(function(id) { wireInput(id, updateIncomeBreakdown); });
  // Run calculator with default values on load
  calcPreview();
  normalizeInternalNavigation();
  syncLandingFeatureCatalog();

  var params = new URLSearchParams(window.location.search);
  var initialAuthView = params.get('signin') === '1'
    ? 'signin'
    : params.get('signup') === '1'
      ? 'signup'
      : '';

  if (params.get('teamInvite') === '1') {
    const invitedEmail = params.get('email') || '';
    const signupEmail = document.getElementById('su-em');
    const signinEmail = document.getElementById('si-em');
    const signupSub = document.querySelector('#page-signup .auth-s');
    if (signupEmail) {
      signupEmail.value = invitedEmail;
      signupEmail.readOnly = Boolean(invitedEmail);
    }
    if (signinEmail) signinEmail.value = invitedEmail;
    if (signupSub) signupSub.textContent = 'Create your account using the email address this team invitation was sent to. Verify that email to activate your seat.';
  }

  // Session persistence: check if already logged in
  try {
    const user = await apiFetch('/auth/me');
    if (user) {
      _cache.user = user;
      await loadAndEnterApp();
    } else if (initialAuthView) {
      gp(initialAuthView);
    } else {
      gp('landing');
    }
  } catch(e) {
    // Not logged in or session expired - stay on landing
    gp(initialAuthView || 'landing');
  }

  // Remove splash screen with fade
  const splash = document.getElementById('app-splash');
  if (splash) {
    splash.classList.add('loaded');
    setTimeout(() => {
      if (splash.parentNode) splash.remove();
    }, 600);
  }
})();

// ═══════════════════════════════════════════════════════
// ── PASSWORD VALIDATION ───────────────────────────────
// ═══════════════════════════════════════════════════════
function validatePassword(pw) {
  if (!pw || pw.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Z]/.test(pw)) return 'Password must contain at least one uppercase letter.';
  if (!/[!@#$%^&*()_+\-=\[\]{};\':"\\|,.<>\/?]/.test(pw)) return 'Password must contain at least one symbol (e.g. !@#$).';
  return null; // valid
}

function checkPwStrength(pw) {
  var bar = document.getElementById('pw-bar');
  var hint = document.getElementById('pw-hint');
  if (!bar) return;
  var score = 0;
  var msgs = [];
  if (pw.length >= 8) score++; else msgs.push('8+ chars');
  if (/[A-Z]/.test(pw)) score++; else msgs.push('uppercase');
  if (/[!@#$%^&*()_+\-=\[\]{};\':"\\|,.<>\/?]/.test(pw)) score++; else msgs.push('symbol');
  if (pw.length >= 12) score++;
  var pct = (score / 4) * 100;
  var colors = ['#E05252','#E09040','#C9A84C','#2DC98A'];
  bar.style.width = pct + '%';
  bar.style.background = colors[Math.max(0, score-1)];
  if (hint) hint.textContent = msgs.length ? 'Still needs: ' + msgs.join(', ') : '✓ Strong password';
  if (hint) hint.style.color = score >= 3 ? 'var(--teal)' : 'var(--ink3)';
}

// ═══════════════════════════════════════════════════════
// ── 2FA / OTP VERIFICATION ────────────────────────────
// ═══════════════════════════════════════════════════════
var _otpAfterVerify = null; // callback after successful verify

function sendOtpAndVerify(afterFn) {
  _otpAfterVerify = afterFn || null;

  // Show which email the code goes to
  var u = getUser();
  var emailDisplay = document.getElementById('verify-email-display');
  var emailVal = u ? u.email : (document.getElementById('si-em') ? document.getElementById('si-em').value.trim() : 'your email');
  if (emailDisplay) emailDisplay.textContent = maskEmail(emailVal);

  // Clear previous inputs and errors
  var boxes = document.querySelectorAll('.otp-box');
  boxes.forEach(function(b){ b.value=''; b.classList.remove('filled'); });
  var errEl = document.getElementById('verify-err');
  var okEl  = document.getElementById('verify-ok');
  var resentEl = document.getElementById('verify-resent');
  if (errEl) errEl.style.display='none';
  if (okEl)  okEl.style.display='none';
  if (resentEl) resentEl.style.display='none';
  gp('verify');
  // Focus first box
  setTimeout(function(){
    var first = document.querySelector('.otp-box');
    if (first) first.focus();
  }, 100);
}

function maskEmail(email) {
  var parts = (email||'').split('@');
  if (parts.length < 2) return email;
  var name = parts[0];
  var masked = name.substring(0,2) + '***' + (name.length > 4 ? name.slice(-1) : '');
  return masked + '@' + parts[1];
}

function otpMove(el, idx) {
  var v = el.value.replace(/\D/g,'');
  el.value = v;
  if (v) {
    el.classList.add('filled');
    var boxes = document.querySelectorAll('.otp-box');
    if (idx < 5) boxes[idx+1].focus();
  } else {
    el.classList.remove('filled');
  }
}

function otpBack(el, e, idx) {
  if (e.key === 'Backspace' && !el.value && idx > 0) {
    var boxes = document.querySelectorAll('.otp-box');
    boxes[idx-1].focus();
    boxes[idx-1].value = '';
    boxes[idx-1].classList.remove('filled');
  }
}

async function doVerify() {
  var boxes = document.querySelectorAll('.otp-box');
  var entered = Array.from(boxes).map(function(b){ return b.value; }).join('');
  var errEl = document.getElementById('verify-err');
  var okEl  = document.getElementById('verify-ok');
  var btn = document.getElementById('verify-btn');
  errEl.style.display = 'none';

  if (entered.length < 6) {
    errEl.textContent = 'Please enter the full verification code.';
    errEl.style.display = 'block';
    return;
  }

  if (btn) { btn.disabled = true; btn.textContent = 'Verifying…'; }
  try {
    const result = await apiFetch('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ code: entered }),
    });
    if (result?.user) _cache.user = result.user;
  } catch (e) {
    errEl.textContent = e.message || 'Incorrect or expired code. Please try again.';
    errEl.style.display = 'block';
    // Shake effect
    var inputs = document.getElementById('otp-inputs');
    if (inputs) { inputs.style.animation='none'; setTimeout(function(){ inputs.style.animation=''; }, 10); }
    if (btn) { btn.disabled = false; btn.textContent = 'Verify →'; }
    return;
  }

  // ✓ Correct
  okEl.style.display = 'block';

  setTimeout(function() {
    if (btn) { btn.disabled = false; btn.textContent = 'Verify →'; }
    if (_otpAfterVerify) {
      _otpAfterVerify();
      _otpAfterVerify = null;
    } else {
      if (redirectToPendingCheckout()) return;
      // Default: go to scan (signup) or app (signin)
      var scanPage = document.getElementById('page-scan');
      var scanName = document.getElementById('scan-name');
      var u = getUser();
      if (u && scanName) scanName.textContent = u.fname || 'there';
      if (scanPage && u && !getEntries().length) {
        gp('scan');
        updateScanPreview();
      } else {
        enterApp();
      }
    }
  }, 900);
}

async function resendOtp() {
  var boxes = document.querySelectorAll('.otp-box');
  boxes.forEach(function(b){ b.value=''; b.classList.remove('filled'); });
  var errEl = document.getElementById('verify-err');
  if (errEl) errEl.style.display = 'none';
  var resentEl = document.getElementById('verify-resent');
  try {
    const result = await apiFetch('/auth/resend-verification', { method: 'POST' });
    if (resentEl) {
      resentEl.textContent = '✓ New code sent!';
      resentEl.style.display='block';
      setTimeout(function(){ resentEl.style.display='none'; }, 3000);
    }
    setTimeout(function(){ var f=document.querySelector('.otp-box'); if(f) f.focus(); }, 50);
  } catch (e) {
    if (errEl) {
      errEl.textContent = e.message || 'Could not resend code. Please try again later.';
      errEl.style.display = 'block';
    }
  }
}

// ═══════════════════════════════════════════════════════
// ── PAYMENT PAGE ──────────────────────────────────────
// ═══════════════════════════════════════════════════════
var _payPlan = 'pro';
var _payAnnual = false;
var PAY_PRICES = { pro: 4, premium: 8 };

function gotoPayment(plan) {
  var url = checkoutUrlFor(plan);
  if (!getUser()) {
    rememberCheckout(url);
    gp('signup');
    return;
  }
  window.location.href = url;
  return;
  _payPlan = plan || 'pro';
  _payAnnual = false;
  // Reset toggle state
  var track = document.getElementById('pay-billing-toggle');
  var thumb = document.getElementById('pay-toggle-thumb');
  if (track) { track.style.background = 'var(--bg4)'; }
  if (thumb) { thumb.style.transform = 'translateX(0)'; }
  _updatePaySummary();
  gp('payment');
}

function _updatePaySummary() {
  var base = PAY_PRICES[_payPlan] || 4;
  var isPrem = _payPlan === 'premium';
  var monthlyVal = _payAnnual ? (base * 0.75) : base;
  var monthly = (monthlyVal % 1 === 0) ? monthlyVal.toString() : monthlyVal.toFixed(2);
  
  var title = document.getElementById('pay-title');
  var subtitle = document.getElementById('pay-subtitle');
  var planName = document.getElementById('pay-plan-name');
  var planPrice = document.getElementById('pay-plan-price');
  var btn = document.getElementById('pay-btn');
  
  if (title) title.textContent = isPrem ? 'Upgrade to Premium' : 'Upgrade to Pro';
  if (subtitle) subtitle.textContent = isPrem ? 'Everything in Pro + future financial features' : 'Optimise your finances automatically';
  if (planName) planName.textContent = (isPrem ? 'Premium' : 'Pro') + ' — ' + (_payAnnual ? 'Annual' : 'Monthly');
  
  if (planPrice) {
    var yearlyTotal = (base * 0.75 * 12);
    var yearlyStr = (yearlyTotal % 1 === 0) ? yearlyTotal.toString() : yearlyTotal.toFixed(2);
    planPrice.textContent = '$' + monthly + '/mo' + (_payAnnual ? ' (billed $' + yearlyStr + '/yr)' : '');
  }
  if (btn) { btn.style.background = isPrem ? 'var(--teal)' : 'var(--gold)'; }
  var monthLbl = document.getElementById('pay-tog-monthly-lbl');
  var annLbl = document.getElementById('pay-tog-annual-lbl');
  if (monthLbl) monthLbl.style.color = _payAnnual ? 'var(--ink3)' : 'var(--ink)';
  if (annLbl) annLbl.style.color = _payAnnual ? 'var(--ink)' : 'var(--ink3)';
}

var _billingAnnual = false;
var PRICES = { pro: 4, prem: 8 };

function toggleBilling() {
  _billingAnnual = !_billingAnnual;
  var track = document.getElementById('billing-toggle');
  if (track) track.classList.toggle('on', _billingAnnual);
  var togMonthly = document.getElementById('tog-monthly');
  var togAnnual  = document.getElementById('tog-annual');
  if (togMonthly) togMonthly.classList.toggle('active', !_billingAnnual);
  if (togAnnual)  togAnnual.classList.toggle('active', _billingAnnual);
  
  var proM  = _billingAnnual ? (PRICES.pro  * 0.75) : PRICES.pro;
  var premM = _billingAnnual ? (PRICES.prem * 0.75) : PRICES.prem;
  
  var proEl   = document.getElementById('pro-price');
  var premEl  = document.getElementById('prem-price');
  var proBill = document.getElementById('pro-billed');
  var premBill= document.getElementById('prem-billed');
  
  if (proEl)   proEl.innerHTML  = '$' + Math.floor(proM)  + '<span>/mo</span>';
  if (premEl)  premEl.innerHTML = '$' + Math.floor(premM) + '<span>/mo</span>';
  
  var proAnn  = (PRICES.pro  * 0.75 * 12).toFixed(2);
  var premAnn = (PRICES.prem * 0.75 * 12).toFixed(2);
  
  if (proBill)  proBill.textContent  = _billingAnnual ? '$' + proAnn  + ' billed annually' : 'Billed monthly';
  if (premBill) premBill.textContent = _billingAnnual ? '$' + premAnn + ' billed annually' : 'Billed monthly';
}

function togglePayBilling() {
  _payAnnual = !_payAnnual;
  var track = document.getElementById('pay-billing-toggle');
  var thumb = document.getElementById('pay-toggle-thumb');
  if (track) track.style.background = _payAnnual ? 'var(--gold)' : 'var(--bg4)';
  if (thumb) thumb.style.transform = _payAnnual ? 'translateX(18px)' : 'translateX(0)';
  if (thumb) thumb.style.background = _payAnnual ? 'var(--bg)' : 'var(--ink)';
  _updatePaySummary();
}

function fmtCard(el) {
  var v = el.value.replace(/\D/g, '').substring(0, 16);
  el.value = v.replace(/(.{4})/g, '$1 ').trim();
}

function fmtExp(el) {
  var v = el.value.replace(/\D/g, '').substring(0, 4);
  if (v.length >= 3) v = v.substring(0,2) + ' / ' + v.substring(2);
  el.value = v;
}

function doPayment() {
  var name = (document.getElementById('pay-name').value || '').trim();
  var card = (document.getElementById('pay-card').value || '').replace(/\s/g,'');
  var exp  = (document.getElementById('pay-exp').value || '').trim();
  var cvc  = (document.getElementById('pay-cvc').value || '').trim();
  var email= (document.getElementById('pay-email').value || '').trim();
  var err  = document.getElementById('pay-err');
  err.style.display = 'none';

  if (!name) { err.textContent = 'Please enter the name on your card.'; err.style.display='block'; return; }
  if (card.length < 16) { err.textContent = 'Please enter a valid 16-digit card number.'; err.style.display='block'; return; }
  if (!exp.includes('/')) { err.textContent = 'Please enter a valid expiry date (MM / YY).'; err.style.display='block'; return; }
  if (cvc.length < 3) { err.textContent = 'Please enter a valid CVC.'; err.style.display='block'; return; }
  if (!email || !email.includes('@')) { err.textContent = 'Please enter a valid email address.'; err.style.display='block'; return; }

  // Simulate processing
  var btn = document.getElementById('pay-btn');
  btn.textContent = 'Processing…';
  btn.disabled = true;

  setTimeout(function() {
    btn.textContent = 'Start subscription →';
    btn.disabled = false;
    // Set up user and go to 2FA verify
    var fn = name.split(' ')[0] || 'Member';
    var ln = name.split(' ').slice(1).join(' ') || '';
    _cache.user = {fname:fn, lname:ln, email:email, initials:(fn[0]+(ln[0]||'')).toUpperCase(), plan:_payPlan};
    // Set paid subscription marker (1 year)
    var trialKey = 'mnv_trial_expiry_' + btoa(email.toLowerCase().trim()).replace(/=/g,'');
    var farFuture = Date.now() + (365 * 24 * 60 * 60 * 1000);
    localStorage.setItem(trialKey, String(farFuture));
    localStorage.setItem('mnv_last_email_key', trialKey);
    seedDemo();
    // Send OTP — after verify, go straight into app
    sendOtpAndVerify(function() { enterApp(); });
  }, 1800);
}

// ═══════════════════════════════════════════════════════
// ── 7-DAY TRIAL COUNTDOWN (real signed-up users) ──────
// ═══════════════════════════════════════════════════════
var _trialInterval = null;

function startTrialBadge() {
  var subscription = _cache.subscription;
  var badge = document.getElementById('trial-days-badge');
  if (!subscription || isPaidSubscription(subscription)) {
    if (badge) badge.style.display = 'none';
    if (_trialInterval) {
      clearInterval(_trialInterval);
      _trialInterval = null;
    }
    return;
  }
  var expiry = Date.parse(subscription.trialEndsAt || '');
  if (!Number.isFinite(expiry)) {
    if (badge) badge.style.display = 'none';
    return;
  }

  var now = Date.now();
  var msLeft = expiry - now;

  if (msLeft <= 0) {
    // Trial already expired — show wall immediately
    showTrialExpiredWall();
    return;
  }

  // Show and update badge
  _updateTrialBadge(msLeft);
  if (badge) badge.style.display = 'flex';

  // Clear any old interval
  if (_trialInterval) clearInterval(_trialInterval);

  // Check every minute
  _trialInterval = setInterval(function() {
    var ms = expiry - Date.now();
    if (ms <= 0) {
      clearInterval(_trialInterval);
      _trialInterval = null;
      showTrialExpiredWall();
    } else {
      _updateTrialBadge(ms);
    }
  }, 60000);
}

function _updateTrialBadge(msLeft) {
  var daysLeft = Math.ceil(msLeft / (24 * 60 * 60 * 1000));
  var badge = document.getElementById('trial-days-badge');
  var txt   = document.getElementById('trial-days-text');
  if (!badge || !txt) return;
  txt.textContent = daysLeft === 1 ? '1 day left' : daysLeft + ' days left';
  badge.classList.remove('warn', 'urgent');
  if (daysLeft <= 1)      badge.classList.add('urgent');
  else if (daysLeft <= 2) badge.classList.add('warn');
}

function showTrialExpiredWall() {
  // Stop trial interval
  if (_trialInterval) { clearInterval(_trialInterval); _trialInterval = null; }
  // Hide trial badge
  var badge = document.getElementById('trial-days-badge');
  if (badge) badge.style.display = 'none';
  // Show wall
  var wall = document.getElementById('trial-expired-wall');
  if (wall) { wall.style.display = 'flex'; document.body.style.overflow = 'hidden'; }
}

function trialExpiredUpgrade() {
  var wall = document.getElementById('trial-expired-wall');
  if (wall) { wall.style.display = 'none'; document.body.style.overflow = ''; }
  if (_trialInterval) { clearInterval(_trialInterval); _trialInterval = null; }
  var keys = ['user','entries','streak','budget2','income','goals'];
  keys.forEach(function(k){ delete _M[k]; });
  gotoPayment('pro');
}

function trialExpiredSignout() {
  var wall = document.getElementById('trial-expired-wall');
  if (wall) { wall.style.display = 'none'; document.body.style.overflow = ''; }
  if (_trialInterval) { clearInterval(_trialInterval); _trialInterval = null; }
  var badge = document.getElementById('trial-days-badge');
  if (badge) badge.style.display = 'none';
  var keys = ['user','entries','streak','budget2','income','goals'];
  keys.forEach(function(k){ delete _M[k]; });
  gp('signin');
}

// ── Demo session timer (localStorage-persisted, survives refresh) ──────────────
var _demoInterval = null;
var DEMO_DURATION_MS = 5 * 60 * 1000; // 5 minutes
var DEMO_KEY_EXPIRY  = 'mnv_demo_expiry';
var DEMO_KEY_USED    = 'mnv_demo_used';
var _twoMinWarned    = false; // track whether 2-min notice has fired

function startDemoTimer() {
  // Record absolute expiry time in localStorage
  // This survives page refresh, new tab, etc.
  var now = Date.now();
  var existing = localStorage.getItem(DEMO_KEY_EXPIRY);

  // If already expired, show wall immediately — no new session
  if (existing && now >= parseInt(existing)) {
    showDemoWall();
    return;
  }

  // If no existing session, start a new one
  if (!existing) {
    localStorage.setItem(DEMO_KEY_EXPIRY, String(now + DEMO_DURATION_MS));
    localStorage.setItem(DEMO_KEY_USED, '1');
    _twoMinWarned = false;
  }

  _resumeDemoCountdown();
}

function _resumeDemoCountdown() {
  // Show timer badge
  var badge = document.getElementById('demo-timer-badge');
  if (badge) badge.style.display = 'flex';

  if (_demoInterval) clearInterval(_demoInterval);

  _demoInterval = setInterval(function() {
    var expiry = parseInt(localStorage.getItem(DEMO_KEY_EXPIRY) || '0');
    var msLeft  = Math.max(0, expiry - Date.now());
    var secLeft = Math.ceil(msLeft / 1000);

    // Update badge
    var m = Math.floor(secLeft / 60);
    var s = secLeft % 60;
    var txt = document.getElementById('demo-timer-text');
    if (txt) txt.textContent = m + ':' + (s < 10 ? '0' : '') + s;

    var badge = document.getElementById('demo-timer-badge');
    if (badge && secLeft <= 60) badge.classList.add('urgent');

    // ── 2-MINUTE WARNING ──
    if (!_twoMinWarned && secLeft <= 120 && secLeft > 60) {
      _twoMinWarned = true;
      _showDemoNotice(
        '⏳ 2 minutes left',
        'Your trial ends soon. Sign up free to keep your data and access.'
      );
    }

    if (msLeft <= 0) {
      clearInterval(_demoInterval);
      _demoInterval = null;
      showDemoWall();
    }
  }, 500);
}

function _showDemoNotice(title, msg) {
  // Show a non-blocking banner at the top of the app
  var existing = document.getElementById('demo-notice-bar');
  if (existing) existing.remove();
  var bar = document.createElement('div');
  bar.id = 'demo-notice-bar';
  bar.style.cssText = [
    'position:fixed','top:54px','left:0','right:0','z-index:200',
    'background:linear-gradient(90deg,rgba(201,168,76,.18),rgba(201,168,76,.08))',
    'border-bottom:1px solid rgba(201,168,76,.35)',
    'padding:10px 20px','display:flex','align-items:center','justify-content:space-between',
    'gap:12px','animation:fadeIn .3s ease'
  ].join(';');
  bar.innerHTML = '<div style="display:flex;align-items:center;gap:10px">'
    + '<span style="font-size:14px;font-weight:600;color:var(--gold)">' + title + '</span>'
    + '<span style="font-size:13px;color:var(--ink2)">' + msg + '</span>'
    + '</div>'
    + '<button onclick="demoWallSignup()" style="background:var(--gold);color:var(--bg);border:none;'
    + 'border-radius:99px;padding:6px 16px;font-size:12px;font-weight:600;cursor:pointer;font-family:var(--fb)">'
    + 'Sign up free →</button>';
  document.body.appendChild(bar);
  // Auto-dismiss after 20 s
  setTimeout(function(){ if(bar.parentNode) bar.remove(); }, 20000);
}

function showDemoWall() {
  var wall = document.getElementById('demo-wall');
  if (wall) { wall.style.display = 'flex'; document.body.style.overflow = 'hidden'; }
}

function hideDemoWall() {
  var wall = document.getElementById('demo-wall');
  if (wall) { wall.style.display = 'none'; document.body.style.overflow = ''; }
}

function demoWallSignup() {
  if (_demoInterval) { clearInterval(_demoInterval); _demoInterval = null; }
  _twoMinWarned = false;
  // Clear demo timer keys so a future real signup isn't blocked
  localStorage.removeItem(DEMO_KEY_EXPIRY);
  // Clear email key — real trial starts fresh after signup
  localStorage.removeItem('mnv_last_email_key');
  hideDemoWall();
  var badge = document.getElementById('demo-timer-badge');
  if (badge) badge.style.display = 'none';
  var keys = ['user','entries','streak','budget2','income','goals'];
  keys.forEach(function(k){ delete _M[k]; });
  gp('signup');
}

// On page load: if a demo session was in progress, resume the countdown
(function checkDemoOnLoad() {
  var expiry = parseInt(localStorage.getItem(DEMO_KEY_EXPIRY) || '0');
  if (!expiry) return; // no demo ever started

  var msLeft = expiry - Date.now();
  if (msLeft <= 0) {
    // Demo expired — if user is in the app, show wall; otherwise ignore
    // (they might be on landing page, don't interrupt)
    if (document.getElementById('page-app') &&
        document.getElementById('page-app').classList.contains('active')) {
      showDemoWall();
    }
  } else {
    // Demo still running — resume badge if in app
    if (document.getElementById('page-app') &&
        document.getElementById('page-app').classList.contains('active')) {
      var badge = document.getElementById('demo-timer-badge');
      if (badge) badge.style.display = 'flex';
      _resumeDemoCountdown();
    }
  }
})();

function toggleDropdown(e) {
  if (e) e.stopPropagation();
  const content = document.querySelector('.dropdown-content');
  if (content) content.classList.toggle('show');
}

async function loadComingFeaturesMenu() {
  const iconMap = {
    teams: '🏢',
    couples: '👥',
    receipts: '📸',
    'true-cost': '⚖️',
    'personality-quiz': '🧠',
    'bill-calendar': '📅',
    'afford-it': '💰',
  };
  try {
    const res = await fetch('/api/v1/coming-features', { credentials: 'include' });
    if (!res.ok) return;
    const json = await res.json();
    const items = json.data ?? json;
    const desktop = document.getElementById('coming-features-menu');
    const mobile = document.getElementById('coming-features-mobile');
    if (desktop) {
      desktop.innerHTML = items.map(item =>
        `<a href="${item.route}" class="dropdown-item"><span>${iconMap[item.key] || '•'}</span><span class="feature-menu-copy"><strong>${item.label}</strong><small>${item.description || ''}</small></span><span class="feature-status">${item.status === 'live' ? 'Open' : 'Soon'}</span></a>`
      ).join('');
    }
    if (mobile) {
      mobile.innerHTML = items.map(item =>
        `<a href="${item.route}" class="mobile-feature-link" onclick="toggleMobileMenu()"><span>${iconMap[item.key] || '•'}</span><span><strong>${item.label}</strong><small>${item.description || ''}</small></span><em>${item.status === 'live' ? 'Open' : 'Soon'}</em></a>`
      ).join('');
    }
  } catch {}
}

loadComingFeaturesMenu();

// Global click listener to close dropdowns when clicking outside
document.addEventListener('click', (e) => {
  const dropdown = document.querySelector('.nav-dropdown');
  const content = document.querySelector('.dropdown-content');
  if (dropdown && !dropdown.contains(e.target)) {
    if (content) content.classList.remove('show');
  }
});

