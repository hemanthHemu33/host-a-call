import {
  getAuth,
  signInWithPhoneNumber,
  signOut,
} from '@react-native-firebase/auth';

import { mobileRuntimeConfig } from '@/config/runtime';

type FirebasePhoneConfirmation = {
  confirm: (code: string) => Promise<{
    user: {
      getIdToken: (forceRefresh?: boolean) => Promise<string>;
    };
  }>;
};

let confirmation: FirebasePhoneConfirmation | null = null;

const developmentOtpToken = (phoneNumber: string, code: string) =>
  `connecto-dev-otp:${phoneNumber}:${code}`;

const developmentConfirmation = (
  phoneNumber: string,
): FirebasePhoneConfirmation => ({
  confirm: (code) => {
    if (code !== mobileRuntimeConfig.dummyOtp.code) {
      return Promise.reject(new Error('Enter the development OTP shown on this screen.'));
    }

    return Promise.resolve({
      user: {
        getIdToken: () =>
          Promise.resolve(developmentOtpToken(phoneNumber, code)),
      },
    });
  },
});

export const requestFirebasePhoneOtp = async (phoneNumber: string) => {
  if (mobileRuntimeConfig.dummyOtp.enabled) {
    confirmation = developmentConfirmation(phoneNumber);

    return {
      requestId: `development-${Date.now().toString(36)}`,
    };
  }

  confirmation = await signInWithPhoneNumber(getAuth(), phoneNumber);

  return {
    requestId: `firebase-${Date.now().toString(36)}`,
  };
};

export const confirmFirebasePhoneOtp = async (code: string) => {
  if (confirmation === null) {
    throw new Error('The verification session expired. Request a new code.');
  }

  const credential = await confirmation.confirm(code);
  confirmation = null;

  return credential.user.getIdToken(true);
};

export const clearFirebasePhoneSession = async () => {
  confirmation = null;

  if (mobileRuntimeConfig.dummyOtp.enabled) {
    return;
  }

  await signOut(getAuth());
};
