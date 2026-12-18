import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { inspectOperatingConfiguration } from './operating-readiness.mjs';
const baseline = () =>
  JSON.parse(
    readFileSync(
      new URL('../../config/operations/launch-baseline.json', import.meta.url),
      'utf8',
    ),
  );
test('can pass after actual non-secret configuration and acceptance are recorded', () => {
  // Synthetic configuration only; these assertions do not attest to any live account.
  const config = baseline();
  const env = config.environments.production;
  Object.assign(env, {
    apiUrl: 'https://api.synthetic-connecto.in/api/v1',
    adminUrl: 'https://admin.synthetic-connecto.in',
    referralOrigin: 'https://invite.synthetic-connecto.in',
    firebaseProjectId: 'synthetic-firebase',
    agoraProjectId: 'synthetic-agora',
    mediaBucket: 'synthetic-media',
    kycBucket: 'synthetic-kyc',
    archiveBucket: 'synthetic-archive',
    senderEmail: 'staff@synthetic-connecto.in',
  });
  for (const key of [
    'providerAcceptanceVerified',
    'databaseProvisioned',
    'redisProvisioned',
    'secretInjectionVerified',
    'operatingIndexesProvisioned',
    'alertsDeliveryVerified',
    'historicalDataReviewed',
    'releaseApproved',
  ])
    env[key] = true;
  for (const key of Object.keys(config.ownership))
    if (key !== 'criticalAcknowledgementMinutes')
      config.ownership[key] = `Synthetic ${key}`;
  config.hosting.monthlyBudgetInr = 10000;
  config.database.version = '8.0';
  config.redis.version = '7.1';
  config.capacity.verified = true;
  config.recovery.verified = true;
  config.quotas.acceptanceVerified = true;
  for (const key of Object.keys(config.providerReadiness))
    config.providerReadiness[key] = 'verified';
  Object.assign(config.mobile, {
    nativeAcceptanceVerified: true,
    companyOwnedStoreAccountsVerified: true,
    androidMinimumVersion: '1.0.0',
    androidMinimumBuild: '1',
    androidStoreUrl:
      'https://play.google.com/store/apps/details?id=com.connecto.mobile',
    iosMinimumVersion: '1.0.0',
    iosMinimumBuild: '1',
    iosStoreUrl: 'https://apps.apple.com/in/app/synthetic/id123456789',
  });
  assert.deepEqual(inspectOperatingConfiguration(config, 'production'), []);
});
const cloud = (name) =>
  JSON.parse(
    readFileSync(
      new URL(
        `../../config/operations/aws-${name}.cloudformation.json`,
        import.meta.url,
      ),
      'utf8',
    ),
  );
test('cloud templates reference defined resources and parameters', () => {
  for (const name of ['runtime', 'admin', 'redis']) {
    const template = cloud(name);
    const known = new Set([
      ...Object.keys(template.Resources),
      ...Object.keys(template.Parameters),
    ]);
    const walk = (value) => {
      if (!value || typeof value !== 'object') return;
      if (typeof value.Ref === 'string')
        assert.ok(
          value.Ref.startsWith('AWS::') || known.has(value.Ref),
          `${name}: ${value.Ref}`,
        );
      if (Array.isArray(value['Fn::GetAtt']))
        assert.ok(known.has(value['Fn::GetAtt'][0]));
      if (typeof value['Fn::Sub'] === 'string')
        for (const match of value['Fn::Sub'].matchAll(/\$\{([^}]+)\}/g))
          assert.ok(
            match[1].startsWith('AWS::') || known.has(match[1].split('.')[0]),
            `${name}: ${match[1]}`,
          );
      for (const child of Object.values(value)) walk(child);
    };
    walk(template);
  }
});
test('runtime configuration preserves encrypted evidence, private Redis and secret references', () => {
  const runtime = cloud('runtime').Resources;
  assert.equal(runtime.EvidenceBucket.DeletionPolicy, 'Retain');
  assert.equal(
    runtime.EvidenceBucket.Properties.LifecycleConfiguration,
    undefined,
  );
  assert.equal(runtime.ApiLogs.Properties.RetentionInDays, 30);
  assert.equal(runtime.WorkerLogs.Properties.RetentionInDays, 30);
  for (const task of Object.values(runtime).filter(
    (resource) => resource.Type === 'AWS::ECS::TaskDefinition',
  )) {
    const container = task.Properties.ContainerDefinitions[0];
    assert.equal(container.ReadonlyRootFilesystem, true);
    assert.equal(
      container.Environment.find(
        (item) => item.Name === 'RETENTION_ARCHIVE_ENABLED',
      ).Value,
      'false',
    );
    assert.ok(
      container.Secrets.some(
        (item) => item.Name === 'RAZORPAYX_SOURCE_ACCOUNT',
      ),
    );
    assert.ok(
      container.Secrets.some(
        (item) => item.Name === 'DIGILOCKER_CLIENT_SECRET',
      ),
    );
    for (const secret of container.Secrets)
      assert.equal(
        secret.ValueFrom['Fn::Sub'],
        '${RuntimeSecretsArn}:' + secret.Name + '::',
      );
  }
  const redis = cloud('redis').Resources;
  for (const flag of [
    'AtRestEncryptionEnabled',
    'TransitEncryptionEnabled',
    'MultiAZEnabled',
    'AutomaticFailoverEnabled',
  ])
    assert.equal(redis.Redis.Properties[flag], true);
  assert.equal(redis.Redis.Properties.SnapshotRetentionLimit, 35);
  assert.equal(
    redis.Parameters.Properties.Properties['maxmemory-policy'],
    'noeviction',
  );
});
test('accepts an Android listing query and rejects another app or credential URL', () => {
  const config = baseline();
  config.mobile.androidStoreUrl =
    'https://play.google.com/store/apps/details?id=com.connecto.mobile';
  assert.ok(
    !inspectOperatingConfiguration(config, 'production').some(
      (issue) => issue.path === 'mobile.androidStoreUrl',
    ),
  );
  for (const url of [
    'https://play.google.com/store/apps/details?id=com.someone.else',
    'https://user:private@play.google.com/store/apps/details?id=com.connecto.mobile',
  ]) {
    config.mobile.androidStoreUrl = url;
    assert.ok(
      inspectOperatingConfiguration(config, 'production').some(
        (issue) => issue.path === 'mobile.androidStoreUrl',
      ),
    );
  }
});
test('approved templates are internally consistent but do not claim release readiness', () => {
  for (const env of ['staging', 'production']) {
    assert.deepEqual(
      inspectOperatingConfiguration(baseline(), env, { templateOnly: true }),
      [],
    );
    assert.ok(inspectOperatingConfiguration(baseline(), env).length > 10);
  }
});
test('rejects production data reuse and unapproved launch switches', () => {
  const config = baseline();
  config.environments.staging.firebaseProjectId = 'same-project';
  config.environments.production.firebaseProjectId = 'same-project';
  config.environments.production.videoUpgrades = true;
  config.environments.production.maintenance = false;
  config.referrals.hostEnabled = true;
  const paths = inspectOperatingConfiguration(config, 'production', {
    templateOnly: true,
  }).map((issue) => issue.path);
  for (const path of [
    'environments.firebaseProjectId',
    'production.videoUpgrades',
    'production.maintenance',
    'referrals',
  ])
    assert.ok(paths.includes(path));
});
test('requires a real referral window and prohibits premature disposal', () => {
  const config = baseline();
  config.retention.automaticDisposalEnabled = true;
  config.environments.staging.callerReferrals = true;
  const paths = inspectOperatingConfiguration(config, 'staging', {
    templateOnly: true,
  }).map((issue) => issue.path);
  assert.ok(paths.includes('retention.automaticDisposalEnabled'));
  assert.ok(paths.includes('referrals.campaign'));
});
test('readiness output includes field paths without secret or configuration dumps', () => {
  const config = baseline();
  config.environments.production.apiUrl =
    'https://username:private-value@example.invalid';
  const issues = inspectOperatingConfiguration(config, 'production');
  assert.ok(issues.some((issue) => issue.path === 'production.apiUrl'));
  assert.ok(!JSON.stringify(issues).includes('private-value'));
});
