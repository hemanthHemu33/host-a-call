import {
  getAuth,
  signInWithPhoneNumber,
  signOut,
} from '@react-native-firebase/auth';

import { mobileRuntimeConfig } from './runtime';
import { samvadApi } from './api';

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
      return Promise.reject(
        new Error('Enter the development OTP shown on this screen.'),
      );
    }

    return Promise.resolve({
      user: {
        getIdToken: () =>
          Promise.resolve(developmentOtpToken(phoneNumber, code)),
      },
    });
  },
});

const firebasePhoneErrorCode = (error: unknown) =>
  error !== null && typeof error === 'object' && 'code' in error
    ? String(error.code)
    : 'unknown';

export const firebasePhoneErrorMessage = (error: unknown) => {
  const code = firebasePhoneErrorCode(error);

  if (code.includes('app-not-authorized')) {
    return 'Phone verification is not enabled for this app build. Please try again later.';
  }
  if (code.includes('too-many-requests') || code.includes('quota-exceeded')) {
    return 'Too many verification attempts. Please wait before trying again.';
  }
  if (code.includes('network-request-failed')) {
    return 'Could not reach phone verification. Check your connection and try again.';
  }
  if (code.includes('invalid-phone-number')) {
    return 'Enter a valid Indian mobile number.';
  }

  return 'Could not send the verification code. Please try again.';
};

export const requestFirebasePhoneOtp = async (phoneNumber: string) => {
  const startedAt = Date.now();
  if (__DEV__) console.info('[auth] Firebase OTP request started');

  if (mobileRuntimeConfig.dummyOtp.enabled) {
    confirmation = developmentConfirmation(phoneNumber);
    if (__DEV__) console.info('[auth] Development OTP enabled');
    return {
      provider: 'firebase-client' as const,
      remainingResends: 3,
      requestId: `development-${Date.now().toString(36)}`,
      resendAfterSeconds: 30,
      success: true as const,
    };
  }

  try {
    const reservation = await samvadApi.requestOtp(phoneNumber);
    const auth = getAuth();
    confirmation = await signInWithPhoneNumber(auth, phoneNumber);
    if (__DEV__) {
      console.info('[auth] Firebase OTP request accepted', {
        elapsedMs: Date.now() - startedAt,
      });
    }
    return reservation;
  } catch (error: unknown) {
    if (__DEV__) {
      console.warn('[auth] Firebase OTP request failed', {
        code: firebasePhoneErrorCode(error),
        elapsedMs: Date.now() - startedAt,
      });
    }
    throw new Error(firebasePhoneErrorMessage(error));
  }
};

export const confirmFirebasePhoneOtp = async (code: string) => {
  if (confirmation === null) {
    throw new Error('The verification session expired. Request a new code.');
  }

  const startedAt = Date.now();
  if (__DEV__) console.info('[auth] Firebase OTP confirmation started');
  const credential = await confirmation.confirm(code);
  confirmation = null;
  const idToken = await credential.user.getIdToken(true);
  if (__DEV__) {
    console.info('[auth] Firebase OTP confirmed', {
      elapsedMs: Date.now() - startedAt,
    });
  }
  return idToken;
};

export const clearFirebasePhoneSession = async () => {
  confirmation = null;
  await signOut(getAuth());
};
