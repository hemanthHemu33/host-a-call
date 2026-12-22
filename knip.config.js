const path = require('node:path');
const { createSsrCompiler } = require('./scripts/qa/knip-ssr-imports.cjs');

module.exports = {
  $schema: 'https://unpkg.com/knip@6/schema.json',
  workspaces: {
    '.': {
      entry: [
        'scripts/qa/admin-browser-fixture.mjs',
        'scripts/qa/admin-queues-fixture.mjs',
        'scripts/qa/two-device-evidence.mjs',
        'scripts/qa/development-mobile-fixture.mjs',
        'scripts/qa/development-ui-fixture.mjs',
      ],
    },
    'apps/mobile': {
      entry: [
        'metro.config.js',
        'plugins/with-compatible-firebase-android-bom.js',
        'plugins/with-local-api-network-security.js',
        'plugins/with-mock-firebase-autolinking.js',
        'plugins/with-phone-number-hint.js',
      ],
      ignoreDependencies: ['expo-modules-autolinking'],
      metro: { config: ['package.json'] },
    },
    'apps/admin/samvad-admin': {},
    'backend/samvad-api': {
      entry: [
        'src/main.ts!',
        'src/worker.ts!',
        'scripts/qa-host-profile-smoke.cjs',
      ],
      ignoreBinaries: ['doppler'],
      ignoreDependencies: ['@types/multer', 'ts-node'],
    },
  },
  ignoreFiles: [
    'apps/mobile/babel.config.js',
    'apps/mobile/src/theme/*.ts',
    'docs/contracts/v1-client.ts',
    'scripts/metro-ipv4-proxy.mjs',
  ],
  ignoreDependencies: [
    '@connecto/tsconfig',
    'babel-preset-expo',
    'expo-doctor',
  ],
  compilers: {
    mjs: createSsrCompiler(path.join(__dirname, 'apps/admin/samvad-admin')),
  },
  ignoreIssues: {
    'apps/mobile/app.config.ts': ['unlisted'],
  },
};
