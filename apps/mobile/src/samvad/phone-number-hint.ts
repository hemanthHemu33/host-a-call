import { NativeModules, Platform } from 'react-native';

type PhoneNumberHintNativeModule = {
  requestPhoneNumberHint: () => Promise<string | null>;
};

export const requestGooglePhoneNumberHint = async () => {
  if (Platform.OS !== 'android') {
    throw new Error('Google phone number suggestions are available on Android.');
  }

  const module = (
    NativeModules as { ConnectoPhoneNumberHint?: PhoneNumberHintNativeModule }
  ).ConnectoPhoneNumberHint;

  if (typeof module?.requestPhoneNumberHint !== 'function') {
    throw new Error(
      'Google Play Services phone number suggestions are unavailable on this device.',
    );
  }

  return module.requestPhoneNumberHint();
};
