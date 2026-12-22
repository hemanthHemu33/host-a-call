import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test(
  'admin queue fixture is isolated, exposes failure controls and stops its owned servers',
  { timeout: 30_000 },
  async () => {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const child = spawn(
      process.execPath,
      ['scripts/qa/admin-queues-fixture.mjs'],
      { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const exit = once(child, 'exit');
    let output = '';
    let api;
    let ui;
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          reject(new Error(`Fixture startup timed out: ${output}`));
        }, 15_000);
        child.once('error', (error) => {
          clearTimeout(timeout);
          reject(error);
        });
        child.once('exit', (code) => {
          clearTimeout(timeout);
          reject(
            new Error(
              `Fixture exited before readiness (${String(code)}): ${output}`,
            ),
          );
        });
        child.stdout.on('data', (chunk) => {
          output += String(chunk);
          ui = output.match(
            /Admin queue UI fixture: (http:\/\/127\.0\.0\.1:\d+)/,
          )?.[1];
          api = output.match(
            /Fixture controls: (http:\/\/127\.0\.0\.1:\d+)/,
          )?.[1];
          if (api && ui) {
            clearTimeout(timeout);
            resolve();
          }
        });
        child.stderr.on('data', (chunk) => {
          output += String(chunk);
        });
      });
      const entry = await fetch(`${ui}/src/main.tsx`);
      assert.equal(entry.status, 200);
      assert.match(await entry.text(), /import.*react/);
      const page = await fetch(ui);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /id="root"/);
      assert.equal(
        (await fetch(`${api}/api/v1/admin/payouts/review`)).status,
        401,
      );
      assert.equal(
        (
          await fetch(`${api}/qa/status`, {
            headers: { Origin: 'https://unapproved.example.test' },
          })
        ).status,
        403,
      );
      const headers = {
        Authorization: 'Bearer qa-ui-operations',
        'Content-Type': 'application/json',
      };
      const first = await (
        await fetch(`${api}/api/v1/admin/payouts/review`, { headers })
      ).json();
      const healthPath = `${api}/api/v1/admin/host-finance/recovery/health`;
      assert.equal((await fetch(healthPath)).status, 401);
      const health = await (await fetch(healthPath, { headers })).json();
      assert.equal(health.issues[0].code, 'COMPLETED_CHECK_OVERDUE');
      await fetch(`${api}/qa/control`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ queue: 'recovery', failNext: true }),
      });
      assert.equal((await fetch(healthPath, { headers })).status, 503);
      await fetch(`${api}/qa/control`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ queue: 'recovery', healthy: true }),
      });
      assert.deepEqual(
        (await (await fetch(healthPath, { headers })).json()).issues,
        [],
      );
      const bonusPage = await fetch(
        `${api}/api/v1/admin/bonus-campaigns/page?limit=50`,
        { headers },
      );
      assert.equal(bonusPage.status, 200);
      assert.deepEqual(await bonusPage.json(), { items: [], nextCursor: null });
      assert.equal(first.items.length, 50);
      assert.equal(first.items[0].canRetry, true);
      assert.equal(first.items[1].canRetry, false);
      assert.equal(first.items[2].status, 'COMPLETED');
      assert.equal(first.items[2].recoveryError, 'PROVIDER_CHECK_FAILED');
      assert.equal(first.items[2].canRetry, false);
      const finance = await fetch(
        `${api}/api/v1/admin/host-finance/${first.items[2].hostId}`,
        { headers },
      );
      assert.equal(finance.status, 200);
      assert.equal(
        (await finance.json()).wallet.withdrawnPaise,
        first.items[2].amountPaise,
      );
      assert.equal(
        (
          await fetch(
            `${api}/api/v1/admin/payouts/${first.items[1].id}/retry`,
            { method: 'POST', headers },
          )
        ).status,
        409,
      );
      assert.match(first.nextCursor, /^[a-f0-9]{24}$/);
      await fetch(`${api}/qa/control`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ queue: 'payouts', failNext: true }),
      });
      assert.equal(
        (
          await fetch(
            `${api}/api/v1/admin/payouts/review?cursor=${first.nextCursor}`,
            { headers },
          )
        ).status,
        503,
      );
      const second = await (
        await fetch(
          `${api}/api/v1/admin/payouts/review?cursor=${first.nextCursor}`,
          { headers },
        )
      ).json();
      assert.equal(second.items.length, 13);
      assert.equal(second.nextCursor, null);
      assert.equal(
        new Set([...first.items, ...second.items].map((item) => item.id)).size,
        63,
      );
      const reportsUrl = `${api}/api/v1/admin/moderation-reports`;
      const reportPage = await (await fetch(reportsUrl, { headers })).json();
      assert.equal(reportPage.items.length, 50);
      const olderReports = await (
        await fetch(`${reportsUrl}?before=${reportPage.nextCursor}`, {
          headers,
        })
      ).json();
      assert.equal(olderReports.items.length, 12);
      assert.equal(olderReports.nextCursor, null);
      const reportId = reportPage.items[0]._id;
      const reviewUrl = `${reportsUrl}/${reportId}/review`;
      await fetch(`${api}/qa/control`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ queue: 'moderationActions', failNext: true }),
      });
      assert.equal(
        (await fetch(reviewUrl, { method: 'POST', headers })).status,
        503,
      );
      const started = await (
        await fetch(reviewUrl, { method: 'POST', headers })
      ).json();
      assert.equal(started.status, 'INVESTIGATING');
      assert.match(started.investigatingAdminId, /^[a-f\d]{24}$/);
      assert.deepEqual(
        await (await fetch(reviewUrl, { method: 'POST', headers })).json(),
        started,
      );
      assert.equal(
        (
          await fetch(reviewUrl, {
            method: 'POST',
            headers: { ...headers, Authorization: 'Bearer qa-ui-super-admin' },
          })
        ).status,
        409,
      );
      const resolved = await fetch(`${reportsUrl}/${reportId}/resolve`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'DISMISS' }),
      });
      assert.equal((await resolved.json()).status, 'DISMISSED');
      assert.equal(
        (
          await fetch(`${reportsUrl}/${reportId}/resolve`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ action: 'BAN' }),
          })
        ).status,
        409,
      );
      const status = await (await fetch(`${api}/qa/status`)).json();
      assert.equal(
        (await (await fetch(`${api}/api/v1/admin/metrics`, { headers })).json())
          .openReportsCount,
        61,
      );
      assert.deepEqual(status.actions, {
        retries: 0,
        verificationResolutions: 0,
        campaignChanges: 0,
        reportReviews: 1,
        reportResolutions: 1,
      });
    } finally {
      const shutdown = setTimeout(() => {
        child.kill();
      }, 5_000);
      try {
        if (api)
          await fetch(`${api}/qa/finish`, {
            method: 'POST',
            signal: AbortSignal.timeout(3_000),
          }).catch(() => {
            child.kill();
          });
        else child.kill();
        const [code] = await exit;
        assert.equal(code, 0, output);
      } finally {
        clearTimeout(shutdown);
      }
    }
  },
);
