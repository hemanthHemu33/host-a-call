import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const publicUrl = (value, originOnly = false) => {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.search &&
      !url.hash &&
      url.hostname.includes('.') &&
      !/^\d+\.\d+\.\d+\.\d+$/.test(url.hostname) &&
      !url.hostname.endsWith('.local') &&
      !url.hostname.endsWith('.test') &&
      !url.hostname.endsWith('.invalid') &&
      !url.hostname.endsWith('.example') &&
      !['localhost', 'example.com', 'example.org', 'example.net'].includes(
        url.hostname,
      ) &&
      (!originOnly || url.pathname === '/')
    );
  } catch {
    return false;
  }
};
const officialStore = (value, platform, applicationId) => {
  try {
    const url = new URL(value);
    if (!publicUrl(url.origin)) return false;
    if (platform === 'android')
      return (
        url.hostname === 'play.google.com' &&
        url.pathname === '/store/apps/details' &&
        url.searchParams.get('id') === applicationId &&
        [...url.searchParams.keys()].every((key) =>
          ['id', 'hl', 'gl'].includes(key),
        ) &&
        new Set(url.searchParams.keys()).size ===
          [...url.searchParams.keys()].length &&
        !url.username &&
        !url.password &&
        !url.hash
      );
    return (
      url.hostname === 'apps.apple.com' &&
      /^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id\d+\/?$/i.test(url.pathname) &&
      !url.search &&
      !url.hash &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
};
export function inspectOperatingConfiguration(
  config,
  environment,
  { templateOnly = false } = {},
) {
  const issues = [];
  const check = (condition, path, message) => {
    if (!condition) issues.push({ path, message });
  };
  if (
    !config ||
    typeof config !== 'object' ||
    !['staging', 'production'].includes(environment)
  )
    return [
      {
        path: 'environment',
        message: 'Select staging or production with a configuration object.',
      },
    ];
  const env = config.environments?.[environment];
  if (!env)
    return [
      {
        path: 'environments',
        message: 'Environment configuration is missing.',
      },
    ];
  check(
    config.version === '2026-12-05-v1',
    'version',
    'Use the approved decision version.',
  );
  check(
    config.hosting?.primaryRegion === 'ap-south-1' &&
      config.hosting?.recoveryRegion === 'ap-south-2',
    'hosting',
    'Use the approved Indian primary/recovery regions.',
  );
  check(
    config.hosting?.secretSource === 'Doppler',
    'hosting.secretSource',
    'Keep Doppler as the source of truth.',
  );
  check(
    config.database?.replicaSet === true &&
      config.database?.continuousBackup === true &&
      config.database?.backupDays === 35 &&
      config.database?.secondaryRegionCopy === true,
    'database',
    'Replica set, continuous recovery and 35-day regional backup copies are required.',
  );
  check(
    config.redis?.tls === true &&
      config.redis?.multiAz === true &&
      config.redis?.automaticFailover === true,
    'redis',
    'Require TLS and managed failover.',
  );
  check(
    config.retention?.automaticDisposalEnabled === false,
    'retention.automaticDisposalEnabled',
    'Automatic disposal has not been approved for activation.',
  );
  check(
    config.retention?.completedMetadataHotDays === 90 &&
      config.retention?.receiptYears === 1 &&
      config.retention?.holdReviewDays === 30 &&
      config.retention?.consentAfterLastRelianceYears === 1 &&
      config.retention?.logSearchableDays === 30 &&
      config.retention?.logRetentionYears === 1 &&
      config.retention?.temporaryExportDays === 30,
    'retention',
    'Preserve approved retention periods.',
  );
  check(
    config.reporting?.dashboardMaxAgeSeconds === 60 &&
      config.reporting?.reportMaxAgeSeconds === 300 &&
      config.reporting?.dailySummaryTime === '09:00' &&
      config.reporting?.timezone === 'Asia/Kolkata' &&
      config.reporting?.delivery === 'admin',
    'reporting',
    'Preserve approved freshness, timezone and in-app delivery.',
  );
  check(
    config.referrals?.hostEnabled === false &&
      config.referrals?.existingFinancialRulesUnchanged === true,
    'referrals',
    'Host referrals remain disabled and financial rules unchanged.',
  );
  check(
    env.analytics === false,
    `${environment}.analytics`,
    'An analytics collection service has not been approved.',
  );
  check(
    env.mediaBucket === null ||
      env.kycBucket === null ||
      env.mediaBucket !== env.kycBucket,
    `${environment}.kycBucket`,
    'KYC requires a separate private bucket.',
  );
  if (environment === 'production') {
    check(
      Number.isInteger(env.apiReplicas) &&
        env.apiReplicas >= 2 &&
        env.availabilityZones >= 2,
      'production.apiReplicas',
      'Production requires two API replicas across two availability zones.',
    );
    check(
      !env.videoUpgrades || config.mobile?.nativeAcceptanceVerified === true,
      'production.videoUpgrades',
      'Video upgrades require native acceptance.',
    );
    check(
      env.maintenance || env.releaseApproved === true,
      'production.maintenance',
      'Keep maintenance enabled until release approval.',
    );
  } else
    check(
      env.syntheticDataOnly === true,
      'staging.syntheticDataOnly',
      'Staging must use synthetic data.',
    );
  if (env.callerReferrals) {
    const start = Date.parse(config.referrals?.callerStartAt),
      end = Date.parse(config.referrals?.callerEndAt);
    check(
      Number.isFinite(start) &&
        Number.isFinite(end) &&
        end > start &&
        end - start === 30 * 86400000 &&
        Number.isInteger(config.referrals?.campaignVersion) &&
        config.referrals.campaignVersion > 0,
      'referrals.campaign',
      'An approved 30-day campaign and version are required before activation.',
    );
    check(
      publicUrl(env.referralOrigin, true),
      `${environment}.referralOrigin`,
      'Referrals require an owned public HTTPS origin.',
    );
  }
  for (const key of [
    'apiUrl',
    'adminUrl',
    'referralOrigin',
    'firebaseProjectId',
    'agoraProjectId',
    'mediaBucket',
    'kycBucket',
    'archiveBucket',
  ]) {
    const first = config.environments?.staging?.[key],
      second = config.environments?.production?.[key];
    check(
      !first || !second || first !== second,
      `environments.${key}`,
      'Staging and production resources must be distinct.',
    );
  }
  if (templateOnly) return issues;
  for (const key of ['apiUrl', 'adminUrl', 'referralOrigin'])
    check(
      publicUrl(env[key], key === 'referralOrigin'),
      `${environment}.${key}`,
      'An owned public HTTPS address is required.',
    );
  for (const key of [
    'firebaseProjectId',
    'agoraProjectId',
    'mediaBucket',
    'kycBucket',
    'archiveBucket',
    'senderEmail',
  ])
    check(
      typeof env[key] === 'string' && env[key].trim().length > 0,
      `${environment}.${key}`,
      'Supply the approved non-secret account/resource value.',
    );
  for (const key of [
    'providerAcceptanceVerified',
    'databaseProvisioned',
    'redisProvisioned',
    'secretInjectionVerified',
    'operatingIndexesProvisioned',
  ])
    check(
      env[key] === true,
      `${environment}.${key}`,
      'Recorded acceptance evidence is required.',
    );
  check(
    Number.isFinite(config.hosting?.monthlyBudgetInr) &&
      config.hosting.monthlyBudgetInr > 0,
    'hosting.monthlyBudgetInr',
    'Approve a costed monthly budget.',
  );
  for (const key of ['database', 'redis'])
    check(
      typeof config[key]?.version === 'string' &&
        config[key].version.trim().length > 0,
      `${key}.version`,
      'Record the tested managed service version.',
    );
  check(
    typeof env.senderEmail === 'string' &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(env.senderEmail) &&
      env.sendGridRegion === 'global',
    `${environment}.senderEmail`,
    'Use the verified owned sender and approved global region.',
  );
  for (const key of [
    'infrastructure',
    'infrastructureBackup',
    'finance',
    'financeBackup',
    'safety',
    'safetyBackup',
    'dns',
    'dnsBackup',
    'release',
    'backupRestore',
  ])
    check(
      typeof config.ownership?.[key] === 'string' &&
        config.ownership[key].trim().length > 0,
      `ownership.${key}`,
      'Assign a named operational owner.',
    );
  if (environment === 'production') {
    check(
      config.quotas?.increaseAllowed === false &&
        config.quotas?.acceptanceVerified === true,
      'quotas',
      'Verify existing limits against tested and provider-approved capacity before launch.',
    );
    for (const key of [
      'alertsDeliveryVerified',
      'historicalDataReviewed',
      'releaseApproved',
    ])
      check(
        env[key] === true,
        `production.${key}`,
        'Production acceptance/approval is still required.',
      );
    check(
      config.capacity?.verified === true && config.recovery?.verified === true,
      'acceptance',
      'Workload and recovery targets must be demonstrated.',
    );
    for (const provider of [
      'firebaseAuth',
      'fcmApns',
      'agora',
      'razorpayPayments',
      'razorpayPayouts',
      'digilocker',
      'cloudflareR2',
      'sendGrid',
    ])
      check(
        config.providerReadiness?.[provider] === 'verified',
        `providerReadiness.${provider}`,
        'Record successful provider acceptance.',
      );
    check(
      config.mobile?.nativeAcceptanceVerified === true &&
        config.mobile?.companyOwnedStoreAccountsVerified === true,
      'mobile.acceptance',
      'Both native platforms and company store ownership require verification.',
    );
    for (const platform of ['android', 'ios']) {
      check(
        typeof config.mobile?.[`${platform}MinimumVersion`] === 'string' &&
          /^\d+\.\d+\.\d+$/.test(config.mobile[`${platform}MinimumVersion`]),
        `mobile.${platform}MinimumVersion`,
        'Use an actual compatible released version.',
      );
      check(
        typeof config.mobile?.[`${platform}MinimumBuild`] === 'string' &&
          /^\d+(?:\.\d+){0,2}$/.test(config.mobile[`${platform}MinimumBuild`]),
        `mobile.${platform}MinimumBuild`,
        'Use an actual tested build.',
      );
      const store = config.mobile?.[`${platform}StoreUrl`];
      check(
        officialStore(store, platform, config.mobile?.productionApplicationId),
        `mobile.${platform}StoreUrl`,
        'Use the official published app listing.',
      );
    }
  }
  return issues;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2);
  const environment =
    args.find((value) => ['staging', 'production'].includes(value)) ??
    'production';
  const config = JSON.parse(
    readFileSync(
      new URL('../../config/operations/launch-baseline.json', import.meta.url),
      'utf8',
    ),
  );
  const issues = inspectOperatingConfiguration(config, environment, {
    templateOnly: args.includes('--template'),
  });
  process.stdout.write(
    JSON.stringify(
      {
        environment,
        mode: args.includes('--template') ? 'template' : 'release-readiness',
        ready: issues.length === 0,
        issues,
      },
      null,
      2,
    ) + '\n',
  );
  if (issues.length) process.exitCode = 2;
}
