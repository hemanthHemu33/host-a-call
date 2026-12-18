import {
  getAuth,
  signInWithPhoneNumber,
  signOut,
} from '@react-native-firebase/auth';

import { mobileRuntimeConfig } from '@/config/runtime';
import { assertOtpRequestActive } from './otp-request';

type FirebasePhoneConfirmation = {
  confirm: (code: string) => Promise<{
    user: {
      getIdToken: (forceRefresh?: boolean) => Promise<string>;
    };
  }>;
};

let confirmation: FirebasePhoneConfirmation | null = null;
let confirmedUser: {
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
} | null = null;
let challengeVersion = 0;

const expiredChallenge = () =>
  Object.assign(
    new Error(
      'The verification session changed or expired. Request a new code.',
    ),
    { code: 'auth/session-expired' },
  );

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

export const requestFirebasePhoneOtp = async (
  phoneNumber: string,
  signal?: AbortSignal,
) => {
  assertOtpRequestActive(signal);
  const version = ++challengeVersion;
  confirmation = null;
  confirmedUser = null;
  if (mobileRuntimeConfig.dummyOtp.enabled) {
    confirmation = developmentConfirmation(phoneNumber);
    confirmedUser = null;

    return {
      requestId: `development-${Date.now().toString(36)}`,
    };
  }

  const nextConfirmation = await signInWithPhoneNumber(getAuth(), phoneNumber);
  assertOtpRequestActive(signal);
  if (version !== challengeVersion) throw expiredChallenge();
  confirmation = nextConfirmation;
  confirmedUser = null;

  return {
    requestId: `firebase-${Date.now().toString(36)}`,
  };
};

export const confirmFirebasePhoneOtp = async (
  code: string,
  signal?: AbortSignal,
) => {
  assertOtpRequestActive(signal);
  const version = challengeVersion;
  let user = confirmedUser;
  if (user === null) {
    const pending = confirmation;
    if (pending === null) throw expiredChallenge();
    const credential = await pending.confirm(code);
    assertOtpRequestActive(signal);
    if (version !== challengeVersion) throw expiredChallenge();
    user = credential.user;
    confirmedUser = user;
    confirmation = null;
  }
  const token = await user.getIdToken(true);
  assertOtpRequestActive(signal);
  if (version !== challengeVersion) throw expiredChallenge();
  return token;
};

export const clearFirebasePhoneSession = async () => {
  challengeVersion += 1;
  confirmation = null;
  confirmedUser = null;

  if (mobileRuntimeConfig.dummyOtp.enabled) {
    return;
  }

  await signOut(getAuth());
};
