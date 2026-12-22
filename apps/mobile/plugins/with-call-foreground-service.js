const { copyFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

module.exports = function withCallForegroundService(expoConfig) {
  let config = withAndroidManifest(expoConfig, (androidConfig) => {
    const manifest = androidConfig.modResults.manifest;
    manifest['uses-permission'] ??= [];
    for (const permission of [
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_MICROPHONE',
      'FOREGROUND_SERVICE_CAMERA',
    ]) {
      const name = `android.permission.${permission}`;
      if (
        !manifest['uses-permission'].some(
          (entry) => entry.$['android:name'] === name,
        )
      )
        manifest['uses-permission'].push({ $: { 'android:name': name } });
    }
    const application = manifest.application[0];
    application.service ??= [];
    if (
      !application.service.some(
        (entry) => entry.$['android:name'] === '.CallForegroundService',
      )
    ) {
      application.service.push({
        $: {
          'android:name': '.CallForegroundService',
          'android:exported': 'false',
          'android:foregroundServiceType': 'microphone|camera',
          'android:stopWithTask': 'true',
        },
      });
    }
    return androidConfig;
  });
  config = withMainApplication(config, (androidConfig) => {
    if (
      !androidConfig.modResults.contents.includes(
        'add(CallForegroundPackage())',
      )
    ) {
      androidConfig.modResults.contents =
        androidConfig.modResults.contents.replace(
          'add(PhoneNumberHintPackage())',
          'add(PhoneNumberHintPackage())\n          add(CallForegroundPackage())',
        );
    }
    return androidConfig;
  });
  return withDangerousMod(config, [
    'android',
    async (androidConfig) => {
      const dir = join(
        androidConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        ...androidConfig.android.package.split('.'),
      );
      mkdirSync(dir, { recursive: true });
      for (const name of [
        'CallForegroundService.kt',
        'CallForegroundPackage.kt',
      ])
        copyFileSync(
          join(__dirname, 'call-foreground-service', name),
          join(dir, name),
        );
      return androidConfig;
    },
  ]);
};
