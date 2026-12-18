const path = require('node:path');
const { createHash } = require('node:crypto');
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// Explicit build profiles must not reuse bundles with another public environment.
const publicEnvironment = Object.keys(process.env)
  .filter((name) => name.startsWith('EXPO_PUBLIC_'))
  .sort()
  .map((name) => [name, process.env[name]]);
const profileHash = createHash('sha256')
  .update(JSON.stringify(publicEnvironment))
  .digest('hex');
config.cacheVersion = `${config.cacheVersion ?? '1.0'}:${profileHash}`;

if (process.env.CONNECTO_METRO_FILE_CACHE === '0') {
  config.cacheStores = [];
} else if (process.env.CONNECTO_METRO_FILE_CACHE === '1') {
  config.cacheStores = ({ FileStore }) => [
    new FileStore({ root: path.join(__dirname, '.metro-cache') }),
  ];
}

const getDefaultTransformOptions = config.transformer.getTransformOptions;
config.transformer.getTransformOptions = async (...args) => {
  const options =
    typeof getDefaultTransformOptions === 'function'
      ? await getDefaultTransformOptions(...args)
      : { transform: {} };

  return {
    ...options,
    transform: {
      ...options.transform,
      inlineRequires: true,
    },
  };
};

for (const extension of ['lottie', 'riv']) {
  if (!config.resolver.assetExts.includes(extension)) {
    config.resolver.assetExts.push(extension);
  }
}

const nativeWindTypePath =
  path.relative(process.cwd(), path.join(__dirname, 'nativewind-env.d.ts')) ||
  'nativewind-env.d.ts';

/** @type {ReturnType<typeof getDefaultConfig>} */
const metroConfig = withNativeWind(config, {
  configPath: path.join(__dirname, 'tailwind.config.ts'),
  input: path.join(__dirname, 'global.css'),
  typescriptEnvPath: nativeWindTypePath,
});

module.exports = metroConfig;
