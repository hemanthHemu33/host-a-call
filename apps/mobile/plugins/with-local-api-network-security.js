const { copyFileSync, mkdirSync } = require('node:fs');
const { dirname, join } = require('node:path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
} = require('expo/config-plugins');

module.exports = function withLocalApiNetworkSecurity(
  expoConfig,
  { enabled = false } = {},
) {
  let config = withAndroidManifest(expoConfig, (androidConfig) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      androidConfig.modResults,
    );
    if (enabled === true) {
      application.$['android:networkSecurityConfig'] =
        '@xml/network_security_config';
    } else if (
      application.$['android:networkSecurityConfig'] ===
      '@xml/network_security_config'
    ) {
      delete application.$['android:networkSecurityConfig'];
      application.$['android:usesCleartextTraffic'] = 'false';
    }
    return androidConfig;
  });

  if (enabled !== true) return config;

  config = withDangerousMod(config, [
    'android',
    async (androidConfig) => {
      const destination = join(
        androidConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml',
        'network_security_config.xml',
      );
      mkdirSync(dirname(destination), { recursive: true });
      copyFileSync(
        join(__dirname, 'local-api-network-security.xml'),
        destination,
      );
      return androidConfig;
    },
  ]);

  return config;
};
