import { createServer } from 'node:http';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// This fixture serves only synthetic UI scenarios on loopback; it has no provider or database connection.
const root = fileURLToPath(new URL('../../', import.meta.url));
const admin = join(root, 'apps/admin/samvad-admin');
const requireAdmin = createRequire(join(admin, 'package.json'));
const requireVite = createRequire(requireAdmin.resolve('vite/package.json'));
const { createServer: createViteServer } = await import(
  pathToFileURL(
    join(
      dirname(requireAdmin.resolve('vite/package.json')),
      'dist/node/index.js',
    ),
  ).href
);
const oid = (index) => index.toString(16).padStart(24, '0');
const retentionEvidence = {
  source: 'voice',
  recordId: oid(900),
  revision: 0,
  eligible: true,
  reason: 'ARCHIVE_ELIGIBLE',
  held: false,
  ownerId: null,
  holdReason: null,
  reviewAt: null,
  archiveAfter: '2026-11-01T00:00:00Z',
  retainUntil: '2027-08-03T00:00:00Z',
  archive: null,
  disposalEligible: false,
  disposalReason: 'Recovery anchors remain protected.',
};
const state = {
  reports: Array.from({ length: 62 }, (_, i) => ({
    _id: oid(500 - i),
    reporterId: oid(600),
    reportedUserId: oid(601 + i),
    category: 'HARASSMENT',
    description: `Synthetic safety report ${String(i + 1)}.`,
    sessionId: `qa-call-${String(i + 1)}`,
    status: 'OPEN',
    actionTaken: '',
    createdAt: '2026-11-22T00:00:00.000Z',
    investigatingAdminId: null,
    investigationStartedAt: null,
  })),
  payouts: Array.from({ length: 63 }, (_, i) => ({
    id: `QA-PAYOUT-${String(i + 1).padStart(2, '0')}`,
    hostId: i === 2 ? oid(3) : 'QA-HOST',
    amountPaise: 50000,
    status: i === 2 ? 'COMPLETED' : 'UNDER_REVIEW',
    methodType: 'BANK',
    providerPayoutId: i === 2 ? 'pout_QA_completed' : null,
    dispatchAttempts: 1,
    canRetry: i !== 2 && i % 2 === 0,
    recoveryError: i === 2 ? 'PROVIDER_CHECK_FAILED' : null,
    lastCheckedAt: i === 2 ? '2026-11-21T10:00:00.000Z' : null,
    nextCheckAt: i === 2 ? '2026-11-21T10:05:00.000Z' : null,
  })),
  methods: Array.from({ length: 60 }, (_, i) => ({
    hostId: `QA-HOST-${String(i + 1).padStart(2, '0')}`,
    methodId: `QA-METHOD-${String(i + 1)}`,
    methodType: 'BANK',
    status: 'VERIFYING',
    startedAt: '2026-11-19T00:00:00.000Z',
    providerFundAccountId: 'fa_QA_ONLY',
    providerValidationId: null,
  })),
  campaigns: Array.from({ length: 37 }, (_, i) => ({
    _id: oid(i + 1),
    creatorId: 'qa-operations',
    approverId: null,
    category: 'platform',
    audience: 'HOSTS',
    title: `QA campaign ${String(i + 1).padStart(2, '0')}`,
    body: 'Synthetic browser acceptance message. No notifications are sent.',
    destination: 'home',
    status: 'draft',
    targetUserId: null,
    scheduledAt: null,
    createdAt: '2026-11-20T00:00:00.000Z',
    translations: [],
    timezone: 'Asia/Kolkata',
  })),
};
const controls = new Map();
const requests = [];
const actions = {
  retries: 0,
  verificationResolutions: 0,
  campaignChanges: 0,
  reportReviews: 0,
  reportResolutions: 0,
};
let uiOrigin;
let finish;
const finished = new Promise((resolve) => {
  finish = resolve;
});
const send = (res, status, value) => {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(value));
};
async function bodyOf(req) {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 8192) throw new Error('Fixture body too large.');
  }
  return body ? JSON.parse(body) : {};
}
const api = createServer((req, res) => {
  void (async () => {
    if (req.headers.origin && req.headers.origin !== uiOrigin) {
      send(res, 403, { message: 'Fixture origin rejected.' });
      return;
    }
    if (req.headers.origin === uiOrigin)
      res.setHeader('Access-Control-Allow-Origin', uiOrigin);
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Authorization, Content-Type',
    );
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const url = new URL(req.url, 'http://127.0.0.1');
    const path = url.pathname;
    if (path === '/qa/status') {
      send(res, 200, {
        requests,
        actions,
        counts: Object.fromEntries(
          Object.entries(state).map(([key, rows]) => [key, rows.length]),
        ),
      });
      return;
    }
    if (path === '/qa/control' && req.method === 'POST') {
      const value = await bodyOf(req);
      if (
        ![
          'payouts',
          'methods',
          'campaigns',
          'recovery',
          'reports',
          'moderationActions',
        ].includes(value.queue)
      ) {
        send(res, 400, { message: 'Invalid fixture queue.' });
        return;
      }
      controls.set(value.queue, {
        healthy: value.healthy === true,
        failNext: value.failNext === true,
        delayMs: Math.min(3000, Math.max(0, Number(value.delayMs) || 0)),
      });
      send(res, 200, { configured: value.queue });
      return;
    }
    if (path === '/qa/finish' && req.method === 'POST') {
      send(res, 200, { stopped: true });
      finish();
      return;
    }
    requests.push({ method: req.method, path: `${path}${url.search}` });
    const superAdmin = req.headers.authorization === 'Bearer qa-ui-super-admin';
    const identity = {
      id: superAdmin ? 'qa-super-admin' : 'qa-operations',
      email: superAdmin ? 'qa-super@example.test' : 'qa-ops@example.test',
      name: 'QA disposable admin',
      role: superAdmin ? 'SUPER_ADMIN' : 'OPERATIONS',
    };
    if (path === '/api/v1/auth/admin/login' && req.method === 'POST') {
      const input = await bodyOf(req);
      const isSuper = input.email === 'qa-super@example.test';
      if (!isSuper && input.email !== 'qa-ops@example.test') {
        send(res, 401, { message: 'Use the fixture-only account.' });
        return;
      }
      send(res, 200, {
        accessToken: isSuper ? 'qa-ui-super-admin' : 'qa-ui-operations',
        admin: {
          id: isSuper ? 'qa-super-admin' : 'qa-operations',
          email: input.email,
          name: 'QA disposable admin',
          role: isSuper ? 'SUPER_ADMIN' : 'OPERATIONS',
        },
      });
      return;
    }
    if (
      !['Bearer qa-ui-operations', 'Bearer qa-ui-super-admin'].includes(
        req.headers.authorization,
      )
    ) {
      send(res, 401, { message: 'Fixture sign-in required.' });
      return;
    }
    if (path === '/api/v1/auth/admin/me') {
      send(res, 200, identity);
      return;
    }
    if (path === '/api/v1/auth/admin/logout') {
      send(res, 200, { success: true });
      return;
    }
    const operatingReport = path.match(
      /^\/api\/v1\/admin\/reports\/(money|calls|referrals|safety)(?:\/(export|daily\/\d{4}-\d{2}-\d{2}))?$/,
    );
    if (operatingReport) {
      if (operatingReport[1] === 'money' && !superAdmin) {
        send(res, 403, { message: 'Finance permission required.' });
        return;
      }
      const from = url.searchParams.get('from') ?? operatingReport[2]?.slice(6);
      const to = url.searchParams.get('to') ?? from;
      const report = {
        kind: operatingReport[1],
        from,
        to,
        timezone: 'Asia/Kolkata',
        provisional: true,
        generatedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 300000).toISOString(),
        metrics: [
          {
            key: 'credits',
            label: 'Confirmed earnings',
            value: 123450,
            unit: 'paise',
            definition:
              'Synthetic saved earnings for the selected period. Bonuses are included once.',
          },
          {
            key: 'review',
            label: 'Items needing review',
            value: 2,
            unit: 'count',
            definition: 'Synthetic unresolved cases at generation time.',
          },
        ],
      };
      report.expiresAt = new Date(
        Date.parse(report.generatedAt) + 300000,
      ).toISOString();
      if (operatingReport[2] === 'export')
        send(res, 201, {
          filename: `connecto-${report.kind}-${from}-${to}.csv`,
          content:
            '\uFEFF"Metric","Value"\r\n"Synthetic earnings","123450"\r\n',
          mimeType: 'text/csv; charset=utf-8',
        });
      else
        send(
          res,
          200,
          operatingReport[2]
            ? { report, scheduled: true, historical: true }
            : report,
        );
      return;
    }
    if (path === '/api/v1/admin/retention/holds') {
      send(res, 200, {
        items: retentionEvidence.held
          ? [
              {
                id: oid(901),
                source: 'voice',
                recordId: oid(900),
                ownerId: retentionEvidence.ownerId,
                reason: retentionEvidence.holdReason,
                reviewAt: retentionEvidence.reviewAt,
                overdue: false,
              },
            ]
          : [],
        nextCursor: null,
      });
      return;
    }
    if (path === `/api/v1/admin/retention/voice/${oid(900)}/review`) {
      const input = await bodyOf(req);
      if (input.expectedRevision !== retentionEvidence.revision) {
        send(res, 409, { message: 'Refresh the record.' });
        return;
      }
      if (input.action === 'RELEASE' && !superAdmin) {
        send(res, 403, { message: 'Super Admin required.' });
        return;
      }
      Object.assign(retentionEvidence, {
        revision: retentionEvidence.revision + 1,
        held: input.action !== 'RELEASE',
        eligible: input.action === 'RELEASE',
        ownerId: input.ownerId || oid(902),
        holdReason: input.reason,
        reviewAt:
          input.action === 'RELEASE'
            ? null
            : new Date(Date.now() + 30 * 86400000).toISOString(),
      });
      send(res, 201, retentionEvidence);
      return;
    }
    if (path === `/api/v1/admin/retention/voice/${oid(900)}`) {
      send(res, 200, retentionEvidence);
      return;
    }
    if (
      path === '/api/v1/admin/host-finance/recovery/health' &&
      req.method === 'GET'
    ) {
      const control = controls.get('recovery');
      if (control?.delayMs)
        await new Promise((resolve) => setTimeout(resolve, control.delayMs));
      if (control?.failNext) {
        control.failNext = false;
        send(res, 503, {
          message: 'Recovery monitoring temporarily unavailable.',
        });
        return;
      }
      send(res, 200, {
        checkedAtIso: new Date().toISOString(),
        overdueAfterSeconds: 900,
        issues: control?.healthy
          ? []
          : [
              {
                code: 'COMPLETED_CHECK_OVERDUE',
                recordId: oid(3),
                hostId: oid(3),
                payoutId: 'QA-PAYOUT-03',
              },
            ],
      });
      return;
    }
    const finance = path.match(
      /^\/api\/v1\/admin\/host-finance\/([a-f\d]{24})(?:\/(ledger|withdrawals))?$/,
    );
    if (finance && req.method === 'GET') {
      if (finance[1] !== oid(3)) {
        send(res, 404, { message: 'No synthetic Host financial record.' });
        return;
      }
      const row = state.payouts.find((item) => item.hostId === oid(3));
      if (!row) {
        send(res, 404, { message: 'No synthetic withdrawal.' });
        return;
      }
      const hostId = oid(3);
      if (!finance[2])
        send(res, 200, {
          hostId,
          profileStatus: 'APPROVED',
          wallet: {
            availablePaise: 50000,
            pendingPaise: 0,
            reservedPaise: 0,
            withdrawnPaise: row.amountPaise,
            lifetimePaise: 100000,
          },
        });
      else if (finance[2] === 'ledger')
        send(res, 200, {
          hostId,
          items: [
            {
              id: 'QA-WITHDRAWAL-03',
              type: 'WITHDRAWAL',
              amountPaise: -row.amountPaise,
              referenceType: 'PAYOUT',
              referenceId: row.id,
              status: 'SETTLED',
              occurredAt: '2026-11-21T09:00:00.000Z',
              settlesAt: null,
            },
          ],
          nextCursor: null,
        });
      else
        send(res, 200, {
          hostId,
          items: [
            {
              id: row.id,
              amountPaise: row.amountPaise,
              status: row.status,
              methodType: row.methodType,
              providerPayoutId: row.providerPayoutId,
              dispatchAttempts: row.dispatchAttempts,
              requestedAt: '2026-11-21T08:59:00.000Z',
              processedAt: '2026-11-21T09:00:00.000Z',
            },
          ],
          nextCursor: null,
        });
      return;
    }
    if (
      path === '/api/v1/admin/metrics' ||
      path === '/api/v1/admin/metrics/snapshot'
    ) {
      send(res, 200, {
        gmvInr: 0,
        totalCallMinutes: 0,
        voiceMinutes: 0,
        videoMinutes: 0,
        activeCallersCount: 0,
        approvedHostsCount: 0,
        pendingKycCount: 0,
        openReportsCount: state.reports.filter(
          (report) =>
            report.status === 'OPEN' || report.status === 'INVESTIGATING',
        ).length,
        timestamp: new Date().toISOString(),
        ...(path.endsWith('/snapshot') ? { validForMs: 60_000 } : {}),
      });
      return;
    }
    if (path === '/api/v1/admin/bonus-campaigns') {
      send(res, 200, []);
      return;
    }
    if (path === '/api/v1/admin/bonus-campaigns/page') {
      send(res, 200, { items: [], nextCursor: null });
      return;
    }
    const queue =
      path === '/api/v1/admin/moderation-reports' && req.method === 'GET'
        ? 'reports'
        : path === '/api/v1/admin/payouts/review'
          ? 'payouts'
          : path === '/api/v1/admin/payout-verifications/review'
            ? 'methods'
            : path === '/api/v1/admin/notification-campaigns' &&
                req.method === 'GET'
              ? 'campaigns'
              : null;
    if (queue) {
      const control = controls.get(queue);
      controls.delete(queue);
      if (control?.delayMs)
        await new Promise((resolve) => setTimeout(resolve, control.delayMs));
      if (res.destroyed) return;
      if (control?.failNext) {
        send(res, 503, {
          message: 'Temporary QA queue failure. Please retry.',
        });
        return;
      }
      const cursor = url.searchParams.get(
        queue === 'reports' ? 'before' : 'cursor',
      );
      const start = cursor
        ? queue === 'reports'
          ? state.reports.findIndex((row) => row._id === cursor) + 1
          : Number.parseInt(cursor, 16)
        : 0;
      const size = queue === 'campaigns' ? 30 : 50;
      const items = state[queue].slice(start, start + size);
      send(res, 200, {
        items,
        nextCursor:
          start + size < state[queue].length
            ? queue === 'reports'
              ? items.at(-1)._id
              : oid(start + size)
            : null,
      });
      return;
    }
    const moderation = path.match(
      /^\/api\/v1\/admin\/moderation-reports\/([a-f\d]{24})\/(review|resolve)$/,
    );
    if (moderation && req.method === 'POST') {
      const control = controls.get('moderationActions');
      controls.delete('moderationActions');
      if (control?.delayMs)
        await new Promise((resolve) => setTimeout(resolve, control.delayMs));
      if (res.destroyed) return;
      if (control?.failNext) {
        send(res, 503, {
          message:
            'Temporary QA moderation failure. Refresh before trying again.',
        });
        return;
      }
      const report = state.reports.find((row) => row._id === moderation[1]);
      if (!report) {
        send(res, 404, { message: 'QA report not found.' });
        return;
      }
      if (report.status === 'RESOLVED' || report.status === 'DISMISSED') {
        send(res, 409, { message: 'QA report already resolved.' });
        return;
      }
      if (moderation[2] === 'review') {
        const adminId = oid(superAdmin ? 902 : 901);
        if (
          report.status === 'INVESTIGATING' &&
          report.investigatingAdminId !== adminId
        ) {
          send(res, 409, { message: 'QA report assigned to another Admin.' });
          return;
        }
        if (report.status === 'OPEN') {
          report.status = 'INVESTIGATING';
          report.investigatingAdminId = adminId;
          report.investigationStartedAt = new Date().toISOString();
          actions.reportReviews += 1;
        }
      } else {
        const value = await bodyOf(req);
        if (!['BAN', 'DISMISS'].includes(value.action)) {
          send(res, 400, { message: 'Invalid QA action.' });
          return;
        }
        report.status = value.action === 'BAN' ? 'RESOLVED' : 'DISMISSED';
        report.actionTaken = value.action;
        actions.reportResolutions += 1;
      }
      send(res, 201, {
        success: true,
        reportId: report._id,
        status: report.status,
        investigatingAdminId: report.investigatingAdminId,
        investigationStartedAt: report.investigationStartedAt,
        actionTaken: report.actionTaken,
        callSettlementPending: false,
      });
      return;
    }
    const retry = path.match(/^\/api\/v1\/admin\/payouts\/([^/]+)\/retry$/);
    if (retry && req.method === 'POST') {
      const payout = state.payouts.find(
        (item) => item.id === decodeURIComponent(retry[1]),
      );
      if (payout?.canRetry !== true) {
        send(res, 409, {
          message: 'Reserved — awaiting matching provider receipt.',
        });
        return;
      }
      actions.retries += 1;
      state.payouts = state.payouts.filter(
        (item) => item.id !== decodeURIComponent(retry[1]),
      );
      send(res, 200, {
        id: decodeURIComponent(retry[1]),
        status: 'PROCESSING',
      });
      return;
    }
    const resolution = path.match(
      /^\/api\/v1\/admin\/payout-verifications\/([^/]+)\/([^/]+)\/resolve$/,
    );
    if (resolution && req.method === 'POST') {
      await bodyOf(req);
      actions.verificationResolutions += 1;
      state.methods = state.methods.filter(
        (item) =>
          item.hostId !== decodeURIComponent(resolution[1]) ||
          item.methodId !== decodeURIComponent(resolution[2]),
      );
      send(res, 200, { status: 'PENDING_VERIFICATION' });
      return;
    }
    const campaign = path.match(
      /^\/api\/v1\/admin\/notification-campaigns\/([^/]+)(?:\/(preview|submit|approve|cancel))?$/,
    );
    if (campaign) {
      const item = state.campaigns.find((row) => row._id === campaign[1]);
      if (!item) {
        send(res, 404, { message: 'QA campaign not found.' });
        return;
      }
      if (campaign[2] === 'preview') {
        send(res, 200, { ...item, estimatedMaximum: 0, excludesOptOuts: true });
        return;
      }
      if (req.method === 'POST') {
        item.status =
          campaign[2] === 'submit'
            ? 'awaiting_approval'
            : campaign[2] === 'approve'
              ? 'scheduled'
              : 'cancelled';
        actions.campaignChanges += 1;
      }
      send(res, 200, item);
      return;
    }
    if (path.startsWith('/api/v1/admin/')) {
      send(res, 200, { items: [], nextCursor: null });
      return;
    }
    send(res, 404, { message: 'Unknown fixture route.' });
  })().catch((error) => {
    if (!res.headersSent && !res.destroyed)
      send(res, 500, {
        message: error instanceof Error ? error.message : 'Fixture error.',
      });
  });
});

let ui;
const stop = () => {
  finish();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
try {
  await new Promise((resolve) => api.listen(0, '127.0.0.1', resolve));
  const apiOrigin = `http://127.0.0.1:${String(api.address().port)}`;
  process.env.VITE_API_URL = `${apiOrigin}/api/v1`;
  const testServices = join(root, '.tmp-test-services');
  await mkdir(testServices, { recursive: true });
  const cacheDir = await mkdtemp(join(testServices, 'admin-queues-vite-'));
  ui = await createViteServer({
    root: admin,
    configFile: false,
    envDir: false,
    cacheDir,
    // Transform requested modules only; speculative work can outlive fixture shutdown.
    server: { host: '127.0.0.1', port: 0, preTransformRequests: false },
  });
  await ui.listen();
  await ui.transformRequest('/src/main.tsx');
  uiOrigin = `http://127.0.0.1:${String(ui.httpServer.address().port)}`;
  console.log(`Admin queue UI fixture: ${uiOrigin}`);
  console.log(`Fixture controls: ${apiOrigin}/qa/status`);
  console.log(
    'Synthetic in-memory API only. No database, payment provider, notification delivery or real account is connected.',
  );
  await finished;
} finally {
  process.removeListener('SIGINT', stop);
  process.removeListener('SIGTERM', stop);
  try {
    await ui?.close();
  } finally {
    api.closeAllConnections();
    try {
      await new Promise((resolve) => api.close(resolve));
    } finally {
      // This dedicated fixture owns Vite's bundler process as well as its servers.
      await requireVite('esbuild').stop();
    }
  }
  console.log('Stopped owned admin queue fixture.');
}
