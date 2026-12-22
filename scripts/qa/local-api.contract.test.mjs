import assert from 'node:assert/strict';
import { before, test } from 'node:test';

let baseUrl;
let callerToken;
let hostToken;
let adminToken;
let hostId;
let sessionId;

before(() => {
  const url = new URL(
    process.env.QA_API_BASE_URL ?? 'http://127.0.0.1:4000/api/v1',
  );
  if (
    url.protocol !== 'http:' ||
    !['localhost', '127.0.0.1'].includes(url.hostname) ||
    url.pathname.replace(/\/$/, '') !== '/api/v1' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      'QA_API_BASE_URL must be a loopback HTTP /api/v1 endpoint.',
    );
  }
  baseUrl = url.href.replace(/\/$/, '');
  ({
    QA_CALLER_TOKEN: callerToken,
    QA_HOST_TOKEN: hostToken,
    QA_ADMIN_TOKEN: adminToken,
    QA_HOST_ID: hostId,
    QA_COMPLETED_SESSION_ID: sessionId,
  } = process.env);
  if (
    [callerToken, hostToken, adminToken, hostId, sessionId].some(
      (value) => !value,
    )
  ) {
    throw new Error(
      'Set QA_CALLER_TOKEN, QA_HOST_TOKEN, QA_ADMIN_TOKEN, QA_HOST_ID and QA_COMPLETED_SESSION_ID for the isolated local journey.',
    );
  }
});

async function get(path, token) {
  const response = await fetch(`${baseUrl}/${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

test('caller wallet has exactly one persisted welcome bonus transaction', async () => {
  const [wallet, transactions] = await Promise.all([
    get('wallet', callerToken),
    get('wallet/transactions?limit=100&skip=0', callerToken),
  ]);
  assert.equal(wallet.status, 200);
  assert.equal(transactions.status, 200);
  assert.ok(Number.isInteger(wallet.body?.totalUsablePaise));
  assert.ok(Array.isArray(transactions.body));
  const bonuses = transactions.body.filter(
    (tx) =>
      tx.type === 'PROMO_CREDIT' && tx.referenceId === 'CALLER_WELCOME_BONUS',
  );
  assert.equal(
    bonuses.length,
    1,
    'new caller must receive the welcome bonus once',
  );
  assert.equal(bonuses[0].amountPaise, 1500);
});

test('caller discovers the approved online host and receives server-authoritative prices', async () => {
  const [list, detail] = await Promise.all([
    get('discovery/hosts?onlineOnly=true', callerToken),
    get(`discovery/hosts/${encodeURIComponent(hostId)}`, callerToken),
  ]);
  assert.equal(list.status, 200);
  assert.equal(detail.status, 200);
  assert.ok(Array.isArray(list.body));
  assert.ok(
    list.body.some((host) => host.id === hostId && host.presence === 'ONLINE'),
  );
  assert.equal(detail.body.id, hostId);
  assert.equal(detail.body.voiceRatePerMinInr, 5);
});

test('caller history, detail and feedback point to the same persisted session', async () => {
  const [history, detail, feedback] = await Promise.all([
    get('calls/history?limit=20', callerToken),
    get(`calls/history/${encodeURIComponent(sessionId)}`, callerToken),
    get(`connections/feedback/${encodeURIComponent(sessionId)}`, callerToken),
  ]);
  assert.equal(history.status, 200);
  assert.ok(Array.isArray(history.body?.items));
  assert.ok(history.body.items.some((item) => item.sessionId === sessionId));
  assert.equal(detail.status, 200);
  assert.equal(detail.body.sessionId, sessionId);
  assert.equal(detail.body.peerId, hostId);
  assert.equal(feedback.status, 200);
  assert.equal(feedback.body.feedback?.sessionId, sessionId);
});

test('host dashboard and referral statistics resolve from the host identity', async () => {
  const [dashboard, referrals] = await Promise.all([
    get('hosts/dashboard', hostToken),
    get('referrals/stats', hostToken),
  ]);
  assert.equal(dashboard.status, 200);
  assert.equal(referrals.status, 200);
  assert.equal(typeof referrals.body?.referralCode, 'string');
});

test('admin can inspect the same call, while other roles cannot access admin or caller-only data', async () => {
  const [calls, deniedAdmin, deniedDiscovery, deniedFeedback, anonymousWallet] =
    await Promise.all([
      get('admin/calls?limit=50', adminToken),
      get('admin/metrics', callerToken),
      get('discovery/hosts', hostToken),
      get(`connections/feedback/${encodeURIComponent(sessionId)}`, hostToken),
      get('wallet'),
    ]);
  assert.equal(calls.status, 200);
  assert.ok(Array.isArray(calls.body));
  assert.ok(calls.body.some((call) => call.sessionId === sessionId));
  assert.equal(deniedAdmin.status, 403);
  assert.equal(deniedDiscovery.status, 403);
  assert.equal(deniedFeedback.status, 403);
  assert.equal(anonymousWallet.status, 401);
});
