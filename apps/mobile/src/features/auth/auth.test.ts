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
  registerOnboardingAccount,
} from './auth.adapters';
import {
  getNextInvalidAttemptCount,
  getOtpErrorMessage,
  getOtpResendRemainingSeconds,
  parseAuthRuntimeConfig,
} from './auth.models';

describe('customer auth fixtures', () => {
  const invitation = (attributionStatus: 'resolved' | 'invalid') => ({
    code: 'SAMVAD-C-12345678' as const,
    attributionStatus,
    campaignLabel: attributionStatus === 'resolved' ? 'Caller rewards' : null,
    inviterDisplayName: null,
    landingMessage: 'Invitation status',
    shareLink:
      attributionStatus === 'resolved'
        ? 'https://example.com/referral/SAMVAD-C-12345678'
        : null,
  });
  it('checks a Caller invitation before retaining it as pending qualification', async () => {
    const resolve = vi.fn(() => Promise.resolve(invitation('resolved')));
    const adapter = createSamvadCustomerAuthAdapter(
      undefined,
      undefined,
      undefined,
      undefined,
      resolve,
    );
    const result = await adapter.validateReferralCode({
      code: ' samvad-c-12345678 ',
      phoneNumber: '',
    });
    expect(result).toMatchObject({
      code: 'SAMVAD-C-12345678',
      outcome: 'pending-qualification',
    });
    expect(result.message).toContain('Eligibility is confirmed during signup');
    expect(resolve).toHaveBeenCalledExactlyOnceWith('SAMVAD-C-12345678');
  });
  it('does not accept a disabled or invalid invitation', async () => {
    const adapter = createSamvadCustomerAuthAdapter(
      undefined,
      undefined,
      undefined,
      undefined,
      () => Promise.resolve(invitation('invalid')),
    );
    await expect(
      adapter.validateReferralCode({
        code: 'SAMVAD-C-12345678',
        phoneNumber: '',
      }),
    ).resolves.toMatchObject({ outcome: 'invalid' });
  });
  it.each(['SAMVAD-123456', 'invalid', 'SAMVAD-C-12345678/extra'])(
    'rejects unsupported code %s without a lookup',
    async (code) => {
      const resolve = vi.fn(() => Promise.resolve(invitation('resolved')));
      const adapter = createSamvadCustomerAuthAdapter(
        undefined,
        undefined,
        undefined,
        undefined,
        resolve,
      );
      await expect(
        adapter.validateReferralCode({ code, phoneNumber: '' }),
      ).resolves.toMatchObject({ outcome: 'invalid' });
      expect(resolve).not.toHaveBeenCalled();
    },
  );
  it('does not report a successful check when invitation service fails', async () => {
    const error = new Error('Invitation service unavailable');
    const adapter = createSamvadCustomerAuthAdapter(
      undefined,
      undefined,
      undefined,
      undefined,
      () => Promise.reject(error),
    );
    await expect(
      adapter.validateReferralCode({
        code: 'SAMVAD-C-12345678',
        phoneNumber: '',
      }),
    ).rejects.toBe(error);
  });
  it('completes default mock onboarding without a backend registration request', async () => {
    await expect(
      registerOnboardingAccount({
        dateOfBirthInput: '01/01/2000',
        displayName: 'Caller',
        gender: 'man',
      }),
    ).resolves.toBeNull();
  });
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

  it('does not ask Firebase to send when backend admission fails', async () => {
    const send = vi.fn(() => Promise.resolve({ requestId: 'unused' }));
    const failure = Object.assign(new Error('Please wait'), {
      status: 429,
      retryAfterSeconds: 30,
    });
    const adapter = createSamvadCustomerAuthAdapter(
      () => Promise.reject(failure),
      send,
    );
    await expect(
      adapter.requestOtp({ phoneNumber: '+919876543210' }),
    ).rejects.toBe(failure);
    expect(send).not.toHaveBeenCalled();
  });
});
