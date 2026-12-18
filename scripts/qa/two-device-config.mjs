const keys = [
  'EXPO_PUBLIC_CONNECTO_MOCK_MODE',
  'EXPO_PUBLIC_CONNECTO_PROVIDER',
  'EXPO_PUBLIC_CONNECTO_API_BASE_URL',
];

export function checkLocalDeviceConfig(envFile, environment = {}) {
  const config = new Map();
  for (const line of envFile.split(/\r?\n/)) {
    const match = line.match(
      /^\s*(EXPO_PUBLIC_CONNECTO_[A-Z0-9_]+)\s*=\s*(.*?)\s*$/,
    );
    if (match) config.set(match[1], match[2].replace(/^['"]|['"]$/g, ''));
  }
  for (const key of keys) {
    if (environment[key] !== undefined) config.set(key, environment[key]);
  }
  if (config.get(keys[0]) !== 'false') {
    throw new Error(
      'Set EXPO_PUBLIC_CONNECTO_MOCK_MODE=false before device QA.',
    );
  }
  if (config.get(keys[1]) !== 'staging') {
    throw new Error(
      'Set EXPO_PUBLIC_CONNECTO_PROVIDER=staging for the local API suite.',
    );
  }
  const apiUrl = config.get(keys[2]);
  if (
    !apiUrl ||
    !/^http:\/\/(10\.0\.2\.2|localhost|127\.0\.0\.1):\d+\/api\/v1\/?$/.test(
      apiUrl,
    )
  ) {
    throw new Error(
      'Point EXPO_PUBLIC_CONNECTO_API_BASE_URL to a local development API /api/v1 URL.',
    );
  }
}
