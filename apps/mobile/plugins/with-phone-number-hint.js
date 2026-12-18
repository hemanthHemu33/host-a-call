const { copyFileSync, mkdirSync } = require('node:fs');
const { dirname, join } = require('node:path');
const {
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require('expo/config-plugins');

const dependency =
  'implementation("com.google.android.gms:play-services-auth:22.0.0")';
const packageRegistration = 'add(PhoneNumberHintPackage())';

module.exports = function withPhoneNumberHint(expoConfig) {
  let config = withAppBuildGradle(expoConfig, (androidConfig) => {
    if (!androidConfig.modResults.contents.includes(dependency)) {
      androidConfig.modResults.contents =
        androidConfig.modResults.contents.replace(
          'implementation("com.facebook.react:react-android")',
          `implementation("com.facebook.react:react-android")\n    ${dependency}`,
        );
    }

    return androidConfig;
  });

  config = withMainApplication(config, (androidConfig) => {
    if (!androidConfig.modResults.contents.includes(packageRegistration)) {
      androidConfig.modResults.contents =
        androidConfig.modResults.contents.replace(
          '// add(MyReactNativePackage())',
          packageRegistration,
        );
    }

    return androidConfig;
  });

  return withDangerousMod(config, [
    'android',
    async (androidConfig) => {
      const packageName =
        androidConfig.android?.package ?? 'com.connecto.mobile';
      const javaDirectory = join(
        androidConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        ...packageName.split('.'),
      );

      mkdirSync(javaDirectory, { recursive: true });
      for (const fileName of [
        'PhoneNumberHintModule.kt',
        'PhoneNumberHintPackage.kt',
      ]) {
        const destination = join(javaDirectory, fileName);
        mkdirSync(dirname(destination), { recursive: true });
        copyFileSync(
          join(__dirname, 'phone-number-hint', fileName),
          destination,
        );
      }

      return androidConfig;
    },
  ]);
};
