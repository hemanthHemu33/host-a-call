import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Render the production components and API clients against synthetic loopback
// responses. Database/authorization evidence is provided by the integration suites.
const root = fileURLToPath(new URL('../../', import.meta.url));
const admin = join(root, 'apps/admin/samvad-admin');
const requireAdmin = createRequire(join(admin, 'package.json'));
const { createServer } = await import(
  pathToFileURL(
    join(
      dirname(requireAdmin.resolve('vite/package.json')),
      'dist/node/index.js',
    ),
  ).href
);
const directory = join(root, '.tmp-test-services/development-admin-ui');
await mkdir(directory, { recursive: true });
const component = (name) =>
  JSON.stringify(`${admin.replaceAll('\\', '/')}/src/${name}`);
await writeFile(
  join(directory, 'index.html'),
  '<html><head><meta name="viewport" content="width=device-width,initial-scale=1"/><title>Development UI verification</title></head><body><div id="root"></div><script type="module" src="/entry.tsx"></script></body></html>',
);
await writeFile(
  join(directory, 'entry.tsx'),
  `
import React, {useState, useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {adminApi} from ${component('services/api.ts')};
import {DashboardPage} from ${component('pages/DashboardPage.tsx')};
import {KycAttestation} from ${component('pages/KycAttestation.tsx')};
import {ModerationRemovalCell} from ${component('pages/ModerationRemovalCell.tsx')};
import {NotificationRecovery} from ${component('pages/NotificationRecovery.tsx')};
import {ReferralApprovalActions} from ${component('pages/ReferralRewardApproval.tsx')};
import {StaffAccessGate} from ${component('components/StaffAccessGate.tsx')};
import ${component('styles/admin.css')};
const id='aaaaaaaaaaaaaaaaaaaaaaaa';
sessionStorage.setItem('samvad_admin_session_token','synthetic-ui-only');
function Fixture(){
 const [screen,setScreen]=useState('Dashboard'),[notice,setNotice]=useState(''),[metrics,setMetrics]=useState(null),[version,setVersion]=useState(0);
 useEffect(()=>{if(screen==='Dashboard')void adminApi.getMetricsSnapshot().then(setMetrics).catch(e=>setNotice(e.message))},[screen,version]);
 const saved=()=>setNotice('Synthetic operation confirmed. No provider was contacted.');
 const detail={id, revision:2,evidenceStatus:'CONSISTENT',approvalAvailable:false,rejectionAvailable:true,recoveryAvailable:true,rewards:[{role:'INVITEE',revision:1,status:'HELD',holdReason:'SOURCE_REVIEW',recovery:null},{role:'REFERRER',revision:1,status:'PAID',holdReason:null,recovery:null}]};
 return <StaffAccessGate><main style={{padding:24,maxWidth:1200,margin:'auto'}}>
 <h1>Development UI verification</h1><p>Synthetic local data · existing production components and styles</p>
 <nav style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:20}}>{['Dashboard','KYC','Safety','Notifications','Referrals'].map(name=><button className="btn btn-secondary" key={name} onClick={()=>{setScreen(name);setNotice('')}}>{name}</button>)}<button className="btn btn-secondary" onClick={()=>{location.hash='staff-access?purpose=ACTIVATE&token='+'q'.repeat(43)}}>Staff activation</button><button className="btn btn-secondary" onClick={async()=>{await fetch('/qa/fail-next',{method:'POST'});setVersion(v=>v+1)}}>Simulate API failure</button></nav>
 <p role="status">{notice}</p><section key={screen+version}>
 {screen==='Dashboard'&&<DashboardPage metrics={metrics} onNavigate={()=>{}}/>}
 {screen==='KYC'&&<KycAttestation applicationId={id} onClose={()=>{}} onSaved={saved}/>}
 {screen==='Safety'&&<section className="card-section"><h2>Safety report — media removal</h2><ModerationRemovalCell reportId={id}/></section>}
 {screen==='Notifications'&&<section className="card-section"><h2>Notification campaign details</h2><NotificationRecovery campaignId={id} onUpdated={saved}/></section>}
 {screen==='Referrals'&&<section className="card-section"><h2>Referral exception decisions</h2><ReferralApprovalActions detail={detail} onApproved={saved}/></section>}
 </section></main></StaffAccessGate>
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`,
);
const id = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const auditId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const requests = [];
let removal = 'NEEDS_REVIEW',
  notificationQueued = false,
  failNext = false;
const preview = {
  applicationId: id,
  eligible: true,
  reason: null,
  reviewAuditId: auditId,
  documentFingerprint: 'd'.repeat(64),
  reviewedAt: '2026-11-20T10:00:00.000Z',
  deleteAt: '2026-12-20T10:00:00.000Z',
  currentDeleteAt: null,
};
const send = (res, status, data) => {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(data));
};
const ui = await createServer({
  root: directory,
  configFile: false,
  envDir: false,
  define: { 'import.meta.env.VITE_API_URL': JSON.stringify('/api/v1') },
  resolve: {
    alias: {
      react: dirname(requireAdmin.resolve('react/package.json')),
      'react-dom': dirname(requireAdmin.resolve('react-dom/package.json')),
    },
  },
  esbuild: { jsx: 'automatic' },
  server: {
    host: '127.0.0.1',
    port: 4401,
    strictPort: true,
    fs: { allow: [root] },
    preTransformRequests: false,
  },
  plugins: [
    {
      name: 'synthetic-development-api',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          void (async () => {
            const path = new URL(req.url, 'http://127.0.0.1').pathname;
            if (path === '/qa/status') {
              send(res, 200, { requests, removal, notificationQueued });
              return;
            }
            if (path === '/qa/fail-next') {
              failNext = true;
              send(res, 200, { enabled: true });
              return;
            }
            if (!path.startsWith('/api/v1/')) {
              next();
              return;
            }
            let raw = '';
            for await (const chunk of req) {
              raw += chunk;
              if (raw.length > 8192) throw Error('Fixture body limit');
            }
            const body = raw ? JSON.parse(raw) : {};
            requests.push({
              method: req.method,
              path,
              action: body.action ?? null,
              acknowledged:
                body.acknowledgeDuplicateDelivery ??
                body.attestSameDocument ??
                body.reversalConfirmed ??
                null,
            });
            if (failNext) {
              failNext = false;
              send(res, 503, {
                message: 'Synthetic temporary failure. Retry safely.',
              });
              return;
            }
            if (path.endsWith('/admin/access/complete')) {
              send(res, 200, { completed: true });
              return;
            }
            if (path.endsWith('/admin/access/request')) {
              send(res, 200, { accepted: true });
              return;
            }
            if (req.headers.authorization !== 'Bearer synthetic-ui-only') {
              send(res, 401, { message: 'Fixture session required.' });
              return;
            }
            if (path.endsWith('/metrics/snapshot')) {
              send(res, 200, {
                gmvInr: 1250,
                totalCallMinutes: 90,
                voiceMinutes: 70,
                videoMinutes: 20,
                activeCallersCount: 12,
                approvedHostsCount: 7,
                pendingKycCount: 2,
                openReportsCount: 1,
                timestamp: new Date().toISOString(),
                validForMs: 60000,
              });
              return;
            }
            if (path.endsWith('/kyc-retention/attestation')) {
              send(
                res,
                200,
                req.method === 'POST'
                  ? { ...preview, status: 'ATTESTED' }
                  : preview,
              );
              return;
            }
            if (path.endsWith('/media-removal/retry')) {
              removal = 'PENDING';
              send(res, 200, { reportId: id, status: 'PENDING' });
              return;
            }
            if (path.endsWith('/media-removal')) {
              send(res, 200, {
                reportId: id,
                status: removal,
                requestedAt: new Date().toISOString(),
                queuedAt:
                  removal === 'PENDING' ? new Date().toISOString() : null,
                completedAt: null,
                confirmedCount: 0,
                needsReviewCount: removal === 'NEEDS_REVIEW' ? 1 : 0,
                lastErrorCode:
                  removal === 'NEEDS_REVIEW'
                    ? 'PROVIDER_RETRY_EXHAUSTED'
                    : null,
                retryAllowed: removal === 'NEEDS_REVIEW',
              });
              return;
            }
            if (
              path.includes('/notification-campaigns/') &&
              path.endsWith('/recovery')
            ) {
              send(res, 200, {
                items: notificationQueued
                  ? []
                  : [
                      {
                        notificationId: auditId,
                        attempts: 2,
                        eligible: true,
                        reason: null,
                        expiresAt: new Date(Date.now() + 3600000).toISOString(),
                      },
                    ],
                nextCursor: null,
              });
              return;
            }
            if (path.includes('/notifications/') && path.endsWith('/retry')) {
              notificationQueued = true;
              send(res, 200, {
                notificationId: auditId,
                status: 'QUEUED',
                expectedAttempts: body.expectedAttempts,
              });
              return;
            }
            if (path.endsWith('/resolve')) {
              send(res, 200, {
                ...body,
                id,
                rewardId: 'cccccccccccccccccccccccc',
                auditId,
                decidedAt: new Date().toISOString(),
                recoveredPaise: body.action === 'RECOVER' ? 600 : null,
                reviewPaise: body.action === 'RECOVER' ? 1400 : null,
                ledgerTransactionId:
                  body.action === 'RECOVER' ? 'synthetic-recovery' : null,
                replayed: false,
              });
              return;
            }
            send(res, 404, { message: 'No synthetic response configured.' });
          })().catch(() =>
            send(res, 500, { message: 'Fixture request failed.' }),
          );
        });
      },
    },
  ],
});
await ui.listen();
console.log('Synthetic Admin UI: http://127.0.0.1:4401');
console.log(
  'No real accounts, database, email, push or other providers connected.',
);
const stop = () => {
  void ui.close().then(() => process.exit(0));
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
