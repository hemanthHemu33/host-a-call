const { copyFileSync, mkdirSync } = require('node:fs');
const { dirname, join } = require('node:path');
const {
  AndroidConfig,
  withAndroidManifest,
  withDangerousMod,
} = require('expo/config-plugins');

module.exports = function withLocalApiNetworkSecurity(expoConfig) {
  let config = withAndroidManifest(expoConfig, (androidConfig) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      androidConfig.modResults,
    );
    application.$['android:networkSecurityConfig'] =
      '@xml/network_security_config';
    return androidConfig;
  });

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
