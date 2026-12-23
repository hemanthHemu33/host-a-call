import { z } from 'zod';

import type { HostKycStatus, MobileAuthRole } from '@/store/auth.store';

import type { SamvadTokens } from './samvad-auth.api';
import type { SignInLegalConsent } from '@/features/legal/legal-documents.api';

export type PhoneCountry = {
  dialCode: string;
  displayName: string;
  isoCode: string;
  nationalNumberLength: number;
};

const referralValidationOutcomeSchema = z.enum([
  'already-used',
  'invalid',
  'pending-qualification',
  'valid',
]);
export type ReferralValidationOutcome = z.infer<
  typeof referralValidationOutcomeSchema
>;

type CustomerRouteTarget = 'home' | 'onboarding';

const authMockFixtureOutcomeSchema = z.enum([
  'blocked',
  'existing',
  'expired',
  'invalid',
  'new',
  'suspended',
  'too-many-attempts',
]);

export const authMockFixtureSchema = z.object({
  expectedCode: z.string().regex(/^\d{6}$/),
  outcome: authMockFixtureOutcomeSchema,
  phoneNumber: z.string().min(1),
});
export type AuthMockFixture = z.infer<typeof authMockFixtureSchema>;

type OtpRequestResult = {
  requestId: string;
  resendAfterSeconds: number;
};

export type ReferralValidationResult = {
  code: string;
  message: string;
  outcome: ReferralValidationOutcome;
};

export type OtpVerificationResult =
  | {
      kind: 'account-status';
      phoneNumber: string;
      status: 'blocked' | 'suspended';
      supportMessage: string;
    }
  | {
      customerRouteTarget: CustomerRouteTarget;
      hostKycStatus?: HostKycStatus | null;
      kind: 'success';
      phoneNumber: string;
      role: MobileAuthRole;
      sessionId: string;
      tokens?: SamvadTokens;
    }
  | {
      attemptsRemaining: number;
      kind: 'failure';
      message: string;
      reason: 'expired' | 'invalid' | 'too-many-attempts';
      retryAfterSeconds?: number;
    };

export interface CustomerAuthAdapter {
  requestOtp(input: {
    phoneNumber: string;
    referralCode?: string | null;
    signal?: AbortSignal;
  }): Promise<OtpRequestResult>;
  validateReferralCode(input: {
    code: string;
    phoneNumber: string;
  }): Promise<ReferralValidationResult>;
  verifyOtp(input: {
    legalConsent?: SignInLegalConsent;
    code: string;
    phoneNumber: string;
    referralCode?: string | null;
    requestId: string;
    signal?: AbortSignal;
  }): Promise<OtpVerificationResult>;
}

const authRuntimeConfigSchema = z.object({
  defaultAuthFixtureOutcome: authMockFixtureOutcomeSchema,
  defaultReferralOutcome: referralValidationOutcomeSchema,
  mandatoryUpdateRequired: z.boolean(),
});
export type AuthRuntimeConfig = z.infer<typeof authRuntimeConfigSchema>;

const parseBoolean = (value: string | undefined, fallback: boolean) =>
  value === 'true' ? true : value === 'false' ? false : fallback;

export const parseAuthRuntimeConfig = (
  input: Record<string, string | undefined>,
): AuthRuntimeConfig =>
  authRuntimeConfigSchema.parse({
    defaultAuthFixtureOutcome: authMockFixtureOutcomeSchema
      .catch('new')
      .parse(input.EXPO_PUBLIC_CONNECTO_AUTH_DEFAULT_OTP_OUTCOME),
    defaultReferralOutcome: referralValidationOutcomeSchema
      .catch('invalid')
      .parse(input.EXPO_PUBLIC_CONNECTO_AUTH_DEFAULT_REFERRAL_OUTCOME),
    mandatoryUpdateRequired: parseBoolean(
      input.EXPO_PUBLIC_CONNECTO_FORCE_MANDATORY_UPDATE,
      false,
    ),
  });

export const formatE164PhoneNumber = (
  country: PhoneCountry,
  nationalNumber: string,
) => `${country.dialCode}${nationalNumber.replace(/\D/g, '')}`;

export const normalizePhoneDigits = (value: string) => value.replace(/\D/g, '');

export function nationalPhoneDraft(value: string, country: PhoneCountry) {
  const compact = value.replace(/[\s()-]/g, '');
  if (/^\d*$/.test(compact) && compact.length <= country.nationalNumberLength)
    return compact;
  const digits = compact.replace(/^\+/, '');
  const prefix = country.dialCode.slice(1);
  if (!/^\d+$/.test(digits)) return null;
  if (
    digits.startsWith(prefix) &&
    digits.length === prefix.length + country.nationalNumberLength
  )
    return digits.slice(prefix.length);
  if (
    compact.startsWith('0') &&
    !compact.startsWith('00') &&
    compact.length === country.nationalNumberLength + 1
  )
    return compact.slice(1);
  return null;
}

export const otpResendCooldownSeconds = 30;
export const otpMaxInvalidAttempts = 3;

export const getOtpResendRemainingSeconds = (
  sentAtMs: number,
  nowMs: number,
  cooldownSeconds: number = otpResendCooldownSeconds,
) =>
  Math.max(
    0,
    cooldownSeconds - Math.max(0, Math.floor((nowMs - sentAtMs) / 1000)),
  );

export const getNextInvalidAttemptCount = (
  currentAttempts: number,
  maxAttempts: number = otpMaxInvalidAttempts,
) => Math.min(maxAttempts, currentAttempts + 1);

export const isFirebaseOtpThrottle = (error: unknown): boolean =>
  error !== null &&
  typeof error === 'object' &&
  'code' in error &&
  error.code === 'auth/too-many-requests';

export const getOtpRetryAfterSeconds = (error: unknown): number | null => {
  // Firebase does not publish a retry deadline. Apply a short local pause to
  // discourage repeat requests; the provider may require a longer wait.
  const firebaseThrottle = isFirebaseOtpThrottle(error);
  if (
    error !== null &&
    typeof error === 'object' &&
    'status' in error &&
    error.status === 429 &&
    'retryAfterSeconds' in error
  ) {
    const value = error.retryAfterSeconds;
    if (
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value > 0 &&
      value <= 86_400
    )
      return firebaseThrottle ? Math.max(60, value) : value;
  }
  return firebaseThrottle ? 60 : null;
};

export const getOtpErrorMessage = (
  error: unknown,
  action: 'send' | 'verify',
) => {
  const code =
    error !== null && typeof error === 'object' && 'code' in error
      ? String(error.code)
      : '';
  const message = error instanceof Error ? error.message : '';
  const details = `${code} ${message}`.toLowerCase();

  if (code === 'OTP_PROOF_EXPIRED')
    return 'Your phone verification expired. Request a new code.';
  if (code === 'OTP_EXCHANGE_REPLAY')
    return 'This sign-in attempt was already processed. Please try Verify again.';

  if (
    error &&
    typeof error === 'object' &&
    'status' in error &&
    error.status === 429
  ) {
    const seconds = getOtpRetryAfterSeconds(error);
    return seconds === null
      ? 'Too many attempts. Please wait before trying again.'
      : `Too many attempts. Please try again in ${String(seconds)} seconds.`;
  }
  if (
    error &&
    typeof error === 'object' &&
    'status' in error &&
    error.status === 503
  )
    return 'Phone verification is temporarily unavailable. Please try again.';
  if (error instanceof Error && error.name === 'AbortError')
    return 'The connection timed out. Please try again.';

  if (details.includes('invalid-phone-number')) {
    return 'Enter a valid mobile number and try again.';
  }
  if (details.includes('invalid-verification-code')) {
    return 'That verification code is incorrect. Check the SMS and try again.';
  }
  if (
    details.includes('code-expired') ||
    details.includes('session-expired') ||
    details.includes('missing-verification') ||
    details.includes('invalid-verification-id')
  ) {
    return 'This verification code has expired. Request a new code.';
  }
  if (
    details.includes('too-many-requests') ||
    details.includes('quota-exceeded')
  ) {
    return action === 'send'
      ? 'Too many code requests. Please wait before trying again.'
      : 'Too many unsuccessful attempts. Please wait or request a new code.';
  }
  if (
    details.includes('network-request-failed') ||
    details.includes('network request failed') ||
    details.includes('failed to fetch')
  ) {
    return 'Check your internet connection and try again.';
  }
  if (details.includes('billing_not_enabled')) {
    return 'Phone verification is temporarily unavailable. Please contact support.';
  }
  if (
    details.includes('app-not-authorized') ||
    details.includes('operation-not-allowed')
  ) {
    return 'Phone verification is temporarily unavailable. Please try again later.';
  }

  return action === 'send'
    ? 'We could not send the verification code. Please try again.'
    : 'We could not verify the code. Please try again.';
};
