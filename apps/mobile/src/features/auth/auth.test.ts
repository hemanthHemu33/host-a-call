import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-firebase/auth', () => ({
  getAuth: vi.fn(),
  signInWithPhoneNumber: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('@/samvad/device', () => ({
  getSamvadDeviceContext: vi.fn(() =>
    Promise.resolve({
      deviceFingerprint: 'install-test-device',
      platform: 'android',
    }),
  ),
}));

import {
  createContractBackedCustomerAuthAdapter,
  createMockCustomerAuthAdapter,
  createSamvadCustomerAuthAdapter,
} from './auth.adapters';
import {
  getNextInvalidAttemptCount,
  getOtpErrorMessage,
  getOtpResendRemainingSeconds,
  parseAuthRuntimeConfig,
} from './auth.models';

describe('customer auth fixtures', () => {
  it('returns too-many-attempts and invalid fixture outcomes deterministically', async () => {
    const adapter = createMockCustomerAuthAdapter();

    await expect(
      adapter.verifyOtp({
        code: '246810',
        phoneNumber: '+919000000007',
        requestId: 'mock-otp-919000000007',
      }),
    ).resolves.toMatchObject({
      kind: 'failure',
      reason: 'too-many-attempts',
    });

    await expect(
      adapter.verifyOtp({
        code: '246810',
        phoneNumber: '+919000000005',
        requestId: 'mock-otp-919000000005',
      }),
    ).resolves.toMatchObject({
      kind: 'failure',
      reason: 'invalid',
    });
  });

  it('computes resend timing and invalid attempt counts', () => {
    expect(getOtpResendRemainingSeconds(10_000, 20_000, 30)).toBe(20);
    expect(getOtpResendRemainingSeconds(10_000, 41_000, 30)).toBe(0);
    expect(getNextInvalidAttemptCount(0)).toBe(1);
    expect(getNextInvalidAttemptCount(2)).toBe(3);
    expect(getNextInvalidAttemptCount(3)).toBe(3);
  });

  it.each([
    [
      { code: 'auth/invalid-verification-code' },
      'That verification code is incorrect. Check the SMS and try again.',
    ],
    [
      { code: 'auth/code-expired' },
      'This verification code has expired. Request a new code.',
    ],
    [
      { code: 'auth/network-request-failed' },
      'Check your internet connection and try again.',
    ],
  ])('maps OTP provider failures to friendly messages', (error, expected) => {
    expect(getOtpErrorMessage(error, 'verify')).toBe(expected);
  });

  it('does not expose unknown OTP provider failures', () => {
    expect(
      getOtpErrorMessage(
        new Error('[auth/internal-error] provider detail'),
        'verify',
      ),
    ).toBe('We could not verify the code. Please try again.');
  });

  it('treats unknown mock phone numbers as new users by default', () => {
    expect(parseAuthRuntimeConfig({}).defaultAuthFixtureOutcome).toBe('new');
  });

  it('routes unknown mock phone numbers into onboarding after OTP verification', async () => {
    const adapter = createMockCustomerAuthAdapter();

    await expect(
      adapter.verifyOtp({
        code: '246810',
        phoneNumber: '+919876543210',
        requestId: 'mock-otp-919876543210',
      }),
    ).resolves.toMatchObject({
      customerRouteTarget: 'onboarding',
      kind: 'success',
      phoneNumber: '+919876543210',
      role: 'customer',
    });
  });

  it('maps backend referral validation contracts into the auth flow shape', async () => {
    const adapter = createContractBackedCustomerAuthAdapter(() =>
      Promise.resolve({
        campaignLabel: 'Founding referral',
        code: 'CONNECTO100',
        inviterDisplayName: 'Anjali',
        message: 'Referral applied.',
        outcome: 'valid' as const,
      }),
    );

    await expect(
      adapter.validateReferralCode({
        code: 'connecto100',
        phoneNumber: '+919000000001',
      }),
    ).resolves.toEqual({
      code: 'CONNECTO100',
      message: 'Referral applied.',
      outcome: 'valid',
    });
  });

  it('reserves the OTP with Samvad before asking Firebase to send it', async () => {
    const calls: string[] = [];
    const adapter = createSamvadCustomerAuthAdapter(
      (phoneNumber) => {
        calls.push(`api:${phoneNumber}`);
        return Promise.resolve({
          provider: 'firebase-client',
          remainingResends: 3,
          requestId: 'otp-request-1',
          resendAfterSeconds: 30,
          success: true,
        });
      },
      (phoneNumber) => {
        calls.push(`firebase:${phoneNumber}`);
        return Promise.resolve({ requestId: 'firebase-request-1' });
      },
    );

    await expect(
      adapter.requestOtp({ phoneNumber: '+919876543210' }),
    ).resolves.toEqual({
      requestId: 'otp-request-1',
      resendAfterSeconds: 30,
    });
    expect(calls).toEqual(['api:+919876543210', 'firebase:+919876543210']);
  });
});
