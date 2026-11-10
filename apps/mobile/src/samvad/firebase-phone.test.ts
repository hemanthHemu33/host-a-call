import { beforeEach, describe, expect, it, vi } from 'vitest';

const { getAuthMock, requestOtpMock, signInWithPhoneNumberMock } = vi.hoisted(
  () => ({
    getAuthMock: vi.fn(() => ({ name: 'auth' })),
    requestOtpMock: vi.fn(),
    signInWithPhoneNumberMock: vi.fn(),
  }),
);

vi.mock('./api', () => ({
  samvadApi: { requestOtp: requestOtpMock },
}));

vi.mock('@react-native-firebase/auth', () => ({
  getAuth: getAuthMock,
  signInWithPhoneNumber: signInWithPhoneNumberMock,
}));

import {
  firebasePhoneErrorMessage,
  requestFirebasePhoneOtp,
} from './firebase-phone';

const reservation = {
  provider: 'firebase-client' as const,
  remainingResends: 2,
  requestId: 'otp-request-1',
  resendAfterSeconds: 30,
  success: true as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  requestOtpMock.mockResolvedValue(reservation);
  signInWithPhoneNumberMock.mockResolvedValue({
    confirm: vi.fn(),
  });
});

describe('Firebase phone error messages', () => {
  it.each([
    ['auth/app-not-authorized', 'not enabled'],
    ['auth/too-many-requests', 'Too many'],
    ['auth/network-request-failed', 'Check your connection'],
    ['auth/invalid-phone-number', 'valid Indian mobile number'],
  ])('maps %s to a user-safe message', (code, expected) => {
    expect(firebasePhoneErrorMessage({ code })).toContain(expected);
  });

  it('does not expose unknown provider errors', () => {
    expect(firebasePhoneErrorMessage(new Error('provider secret'))).not.toContain(
      'provider secret',
    );
  });

  it('reserves the backend OTP before asking Firebase to send the SMS', async () => {
    const result = await requestFirebasePhoneOtp('+919999999999');

    expect(requestOtpMock).toHaveBeenCalledWith('+919999999999');
    expect(signInWithPhoneNumberMock).toHaveBeenCalledWith(
      { name: 'auth' },
      '+919999999999',
    );
    expect(requestOtpMock.mock.invocationCallOrder[0]).toBeLessThan(
      signInWithPhoneNumberMock.mock.invocationCallOrder[0] ?? 0,
    );
    expect(result).toEqual(reservation);
  });

  it('does not call Firebase when the backend rejects the OTP request', async () => {
    requestOtpMock.mockRejectedValueOnce(new Error('rate limited'));

    await expect(
      requestFirebasePhoneOtp('+919999999999'),
    ).rejects.toThrow('Could not send the verification code. Please try again.');
    expect(signInWithPhoneNumberMock).not.toHaveBeenCalled();
  });
});
