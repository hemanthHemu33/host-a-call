import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Serve the real exported app and synthetic public policy/invitation endpoints.
// No account, provider or database is connected.
const root = resolve(
  fileURLToPath(
    new URL(
      '../../.tmp-test-services/development-goal-mobile-web',
      import.meta.url,
    ),
  ),
);
let mode = 'maintenance',
  revision = 1;
const requests = [];
const send = (res, status, value) => {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(value));
};
const server = createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/qa') {
      res.writeHead(200, {
        'content-type': 'text/html',
        'cache-control': 'no-store',
      });
      res.end(
        `<h1>Mobile development controls</h1><p>Synthetic local responses. Current mode: ${mode}.</p>${['maintenance', 'ready', 'disabled', 'outage'].map((value) => `<form method="post" action="/qa/mode?value=${value}"><button>${value}</button></form>`).join('')}<a href="/referral/SAMVAD-C-12345678" target="_blank">Open test invitation</a>`,
      );
      return;
    }
    if (url.pathname === '/qa/mode' && req.method === 'POST') {
      const next = url.searchParams.get('value');
      if (!['maintenance', 'ready', 'disabled', 'outage'].includes(next)) {
        send(res, 400, {});
        return;
      }
      mode = next;
      revision += 1;
      res.writeHead(303, { location: '/qa' });
      res.end();
      return;
    }
    if (url.pathname === '/qa/status') {
      send(res, 200, { mode, revision, requests });
      return;
    }
    if (url.pathname.startsWith('/api/v1/')) {
      requests.push({ path: url.pathname, query: url.search, mode });
      if (mode === 'outage') {
        send(res, 503, { message: 'Synthetic temporary outage.' });
        return;
      }
      if (url.pathname === '/api/v1/auth/app-config') {
        send(res, 200, {
          revision,
          serverTimeIso: new Date().toISOString(),
          maintenance: {
            active: mode === 'maintenance',
            message: 'We are updating the service. Please try again shortly.',
          },
          featureFlags: {
            analyticsEnabled: false,
            referrals: mode !== 'disabled',
            videoCalls: true,
          },
          update: {
            required: false,
            minimumVersion: '1.0.0',
            minimumBuild: null,
            url: '',
          },
        });
        return;
      }
      if (url.pathname === '/api/v1/referrals/invites/SAMVAD-C-12345678') {
        if (mode === 'maintenance' || mode === 'disabled') {
          send(res, 503, {
            message: 'Invitations are temporarily unavailable.',
          });
          return;
        }
        send(res, 200, {
          code: 'SAMVAD-C-12345678',
          attributionStatus: 'resolved',
          campaignLabel: 'Caller referral rewards',
          inviterDisplayName: null,
          landingMessage: 'Synthetic invitation for local verification.',
          shareLink: 'https://example.com/referral/SAMVAD-C-12345678',
        });
        return;
      }
      send(res, 404, { message: 'No synthetic API response configured.' });
      return;
    }
    const requested = resolve(root, '.' + decodeURIComponent(url.pathname));
    if (requested !== root && !requested.startsWith(root + sep)) {
      send(res, 403, {});
      return;
    }
    const types = {
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.ttf': 'font/ttf',
      '.woff2': 'font/woff2',
      '.svg': 'image/svg+xml',
      '.json': 'application/json',
      '.html': 'text/html',
    };
    let file = requested;
    if (!extname(file)) file = resolve(root, 'index.html');
    const data = await readFile(file);
    res.writeHead(200, {
      'content-type': types[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(data);
  })().catch(() => send(res, 404, { message: 'Fixture asset unavailable.' }));
});
server.listen(4400, '127.0.0.1', () =>
  console.log('Synthetic mobile UI and controls: http://127.0.0.1:4400/qa'),
);
const stop = () => {
  server.closeAllConnections();
  server.close(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
