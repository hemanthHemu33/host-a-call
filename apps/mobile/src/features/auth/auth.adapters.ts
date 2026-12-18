import { createApiError, FrontendApiError } from '@connecto/domain';

import { mobileRuntimeConfig } from '@/config/runtime';
import { resolveSamvadReferralInvitation } from '@/features/referrals/samvad-referrals.api';
import { getDeviceFingerprint, getSamvadDeviceContext } from '@/samvad/device';
import {
  registerNotificationDevice,
  unregisterNotificationDevice,
} from '@/features/notifications/notifications.api';
import {
  referralContractClient,
  type ReferralCodeValidationContract,
} from '@/services/referrals/referral-contract';

import { mockAuthFixtures, mockReferralFixtures } from './auth.fixtures';
import {
  clearFirebasePhoneSession,
  confirmFirebasePhoneOtp,
  requestFirebasePhoneOtp,
} from './firebase-phone-auth';
import { assertOtpRequestActive } from './otp-request';
import {
  getSamvadProfile,
  isSamvadUnauthorized,
  logoutSamvadSession,
  registerSamvadDevice,
  registerSamvadCaller,
  registerSamvadHost,
  requestSamvadPhoneOtp,
  verifyFirebasePhoneIdentity,
  type SamvadAuthResponse,
} from './samvad-auth.api';
import {
  clearSamvadTokens,
  assertSamvadSessionVersion,
  getSamvadSessionVersion,
  isSamvadSessionInvalidated,
  loadSamvadTokens,
  saveSamvadTokens,
  withSamvadTokenRefresh,
} from './samvad-session.storage';
import {
  authMockFixtureSchema,
  formatE164PhoneNumber,
  otpResendCooldownSeconds,
  parseAuthRuntimeConfig,
  type AuthMockFixture,
  type CustomerAuthAdapter,
  type OtpVerificationResult,
  type PhoneCountry,
  type ReferralValidationResult,
  type ReferralValidationOutcome,
} from './auth.models';
import type { AuthStoreSnapshot, MobileAuthRole } from '@/store/auth.store';
import {
  initialAuthStore,
  initialCustomerOnboardingDraft,
} from '@/store/auth.store';
import {
  dateOfBirthInputToIsoDate,
  validateDateOfBirthInput,
} from '../customer-onboarding/customer-onboarding.models';
import { getSamvadHostApplicationStatus } from './samvad-auth.api';
import { getHostAgreement } from '../customer-onboarding/host-agreement.api';
import {
  recoverHostOnboardingProfile,
  restoredAgeGateStatus,
} from './auth-profile-recovery';

const authRuntimeConfig = parseAuthRuntimeConfig(process.env);

const unavailable = () =>
  new FrontendApiError(
    createApiError({
      code: 'server',
      message:
        'Customer auth is only available through the mock provider in this stage.',
      retryable: false,
    }),
  );

const fixtureForPhoneNumber = (phoneNumber: string): AuthMockFixture =>
  authMockFixtureSchema.parse(
    mockAuthFixtures.find((fixture) => fixture.phoneNumber === phoneNumber) ?? {
      expectedCode: '246810',
      outcome: authRuntimeConfig.defaultAuthFixtureOutcome,
      phoneNumber,
    },
  );

const referralFixtureMap: Record<
  string,
  { message: string; outcome: Exclude<ReferralValidationOutcome, 'invalid'> }
> = mockReferralFixtures;

const referralResultForCode = (code: string): ReferralValidationResult => {
  const normalizedCode = code.trim().toUpperCase();
  const fixture = referralFixtureMap[normalizedCode];

  if (fixture !== undefined) {
    return {
      code: normalizedCode,
      message: fixture.message,
      outcome: fixture.outcome,
    };
  }

  if (authRuntimeConfig.defaultReferralOutcome === 'valid') {
    return {
      code: normalizedCode,
      message:
        'Referral applied. Rewards unlock after the first qualified call.',
      outcome: 'valid',
    };
  }

  return {
    code: normalizedCode,
    message: 'Enter a valid referral code or continue without one.',
    outcome: authRuntimeConfig.defaultReferralOutcome,
  };
};

const verificationResultForFixture = (
  fixture: AuthMockFixture,
  requestId: string,
): OtpVerificationResult => {
  if (fixture.outcome === 'existing') {
    return {
      customerRouteTarget: 'home',
      kind: 'success',
      phoneNumber: fixture.phoneNumber,
      role: 'customer',
      sessionId: `mock-session-${requestId}-existing`,
    };
  }

  if (fixture.outcome === 'new') {
    return {
      customerRouteTarget: 'onboarding',
      kind: 'success',
      phoneNumber: fixture.phoneNumber,
      role: 'customer',
      sessionId: `mock-session-${requestId}-new`,
    };
  }

  if (fixture.outcome === 'suspended' || fixture.outcome === 'blocked') {
    return {
      kind: 'account-status',
      phoneNumber: fixture.phoneNumber,
      status: fixture.outcome,
      supportMessage:
        fixture.outcome === 'suspended'
          ? 'Your account is temporarily suspended while we review recent activity.'
          : 'Your account has been blocked. Contact support if you think this is a mistake.',
    };
  }

  if (fixture.outcome === 'expired') {
    return {
      attemptsRemaining: 0,
      kind: 'failure',
      message: 'This OTP expired. Request a new code to continue.',
      reason: 'expired',
    };
  }

  if (fixture.outcome === 'too-many-attempts') {
    return {
      attemptsRemaining: 0,
      kind: 'failure',
      message: 'Too many invalid attempts. Please wait before trying again.',
      reason: 'too-many-attempts',
      retryAfterSeconds: otpResendCooldownSeconds,
    };
  }

  return {
    attemptsRemaining: 2,
    kind: 'failure',
    message: 'Enter the 6-digit code we sent to your phone.',
    reason: 'invalid',
  };
};

const mapReferralValidationContract = (
  validation: ReferralCodeValidationContract,
): ReferralValidationResult => ({
  code: validation.code,
  message: validation.message,
  outcome: validation.outcome,
});

export const isSamvadAuthEnabled = mobileRuntimeConfig.providerMode !== 'mock';

const toMobileRole = (
  role: SamvadAuthResponse['user']['role'],
): MobileAuthRole => (role === 'HOST' ? 'host' : 'customer');

const samvadResultFromAuthResponse = (
  response: SamvadAuthResponse,
): Extract<OtpVerificationResult, { kind: 'success' }> => {
  const backendRole = toMobileRole(response.user.role);
  const hostStatus =
    backendRole === 'host' &&
    response.profile !== null &&
    typeof response.profile.status === 'string'
      ? response.profile.status
      : null;
  const role =
    backendRole === 'host' && hostStatus !== 'APPROVED'
      ? ('customer' as const)
      : backendRole;
  // KYC is loaded by its own screen, not on the critical authentication path.
  const hostKycStatus = null;

  return {
    customerRouteTarget:
      backendRole === 'host' && hostStatus !== 'APPROVED'
        ? 'onboarding'
        : response.user.isProfileComplete
          ? 'home'
          : 'onboarding',
    hostKycStatus,
    kind: 'success',
    phoneNumber: response.user.phoneNumber,
    role,
    sessionId: response.user.id,
    tokens: response.tokens,
  };
};

const samvadRegistrationResult = (response: SamvadAuthResponse) => {
  const role = toMobileRole(response.user.role);
  // Registration has already succeeded; optional KYC must not make it fail.
  const hostKycStatus = null;

  return {
    customerRouteTarget: 'home' as const,
    hostKycStatus,
    phoneNumber: response.user.phoneNumber,
    role,
    sessionId: response.user.id,
    tokens: response.tokens,
  };
};

export const createSamvadCustomerAuthAdapter = (
  reserveOtp = requestSamvadPhoneOtp,
  sendOtp = requestFirebasePhoneOtp,
  getDeviceContext = getSamvadDeviceContext,
  verifyIdentity = verifyFirebasePhoneIdentity,
  resolveInvitation = resolveSamvadReferralInvitation,
): CustomerAuthAdapter => {
  let requestVersion = 0;
  let verificationAttempt = 0;
  const assertCurrent = (
    version: number,
    signal?: AbortSignal,
    attempt?: number,
  ) => {
    assertOtpRequestActive(signal);
    if (
      version !== requestVersion ||
      (attempt !== undefined && attempt !== verificationAttempt)
    ) {
      const error = new Error(
        'A newer verification request replaced this attempt.',
      );
      error.name = 'AbortError';
      throw error;
    }
  };
  return {
    requestOtp: async ({ phoneNumber, signal }) => {
      assertOtpRequestActive(signal);
      const version = ++requestVersion;
      const reservation = await reserveOtp(phoneNumber, signal);
      assertCurrent(version, signal);
      await sendOtp(phoneNumber, signal);
      assertCurrent(version, signal);
      verificationAttempt = 0;

      return {
        requestId: reservation.requestId,
        resendAfterSeconds: reservation.resendAfterSeconds,
      };
    },
    validateReferralCode: async ({ code }) => {
      const normalized = code.trim().toUpperCase();
      const invalid: ReferralValidationResult = {
        code: normalized,
        message:
          'This Caller invitation is unavailable. Check the code or continue without one.',
        outcome: 'invalid',
      };
      if (!/^SAMVAD-C-[A-Z0-9]{8}$/.test(normalized)) return invalid;
      const invitation = await resolveInvitation(normalized);
      return invitation.attributionStatus === 'resolved'
        ? {
            code: normalized,
            message:
              'Caller invitation checked. Eligibility is confirmed during signup; rewards remain pending until the qualifying activity is completed.',
            outcome: 'pending-qualification',
          }
        : invalid;
    },
    verifyOtp: async ({ code, phoneNumber, signal, legalConsent }) => {
      const version = requestVersion;
      const exchangeAttempt = ++verificationAttempt;
      assertCurrent(version, signal, exchangeAttempt);
      const idToken = await confirmFirebasePhoneOtp(code, signal);
      assertCurrent(version, signal, exchangeAttempt);
      const device = await getDeviceContext();
      assertCurrent(version, signal, exchangeAttempt);
      const response = await verifyIdentity(
        {
          ...device,
          exchangeAttempt,
          idToken,
          phoneNumber,
          ...(legalConsent === undefined ? {} : { legalConsent }),
        },
        signal,
      );
      assertCurrent(version, signal, exchangeAttempt);
      return samvadResultFromAuthResponse(response);
    },
  };
};

type OnboardingRegistration = {
  avatarUri?: string;
  dateOfBirthInput: string;
  displayName: string;
  gender: 'man' | 'non-binary' | 'prefer-not-to-say' | 'woman';
  matchTags?: string[];
  preferredLanguages?: string[];
  referralCode?: string | null;
};

export const registerOnboardingAccount = async (
  input: OnboardingRegistration,
) => (isSamvadAuthEnabled ? registerSamvadAccount(input) : null);

export const registerSamvadAccount = async (input: OnboardingRegistration) => {
  const version = getSamvadSessionVersion();
  if (input.gender !== 'man' && input.gender !== 'woman') {
    throw new Error(
      'The current account policy supports Male customer and Female Host registration only.',
    );
  }

  const dateOfBirthIso = dateOfBirthInputToIsoDate(input.dateOfBirthInput);
  const dateError = validateDateOfBirthInput(input.dateOfBirthInput);
  if (dateOfBirthIso === null || dateError !== null) {
    throw new Error(dateError ?? 'Enter a valid date of birth.');
  }

  const { result: response } = await withSamvadTokenRefresh(
    (accessToken) =>
      input.gender === 'woman'
        ? registerSamvadHost(accessToken, {
            avatarUri: input.avatarUri,
            categories: input.matchTags ?? ['Casual Conversation'],
            dateOfBirthIso,
            displayName: input.displayName.trim(),
            languages: input.preferredLanguages ?? ['English', 'Hindi'],
            referralCode: input.referralCode,
          })
        : registerSamvadCaller(accessToken, {
            avatarUri: input.avatarUri,
            conversationIntents: input.matchTags ?? ['Casual Conversation'],
            dateOfBirthIso,
            displayName: input.displayName.trim(),
            preferredLanguages: input.preferredLanguages ?? [
              'English',
              'Hindi',
            ],
            referralCode: input.referralCode,
          }),
    undefined,
    version,
  );

  const tokens = await saveSamvadTokens(response.tokens, version);
  return samvadRegistrationResult({ ...response, tokens });
};

export const restoreSamvadAuthSession = async (
  snapshot: AuthStoreSnapshot,
  signal?: AbortSignal,
): Promise<AuthStoreSnapshot | null> => {
  assertOtpRequestActive(signal);
  const version = getSamvadSessionVersion();
  const tokens = await loadSamvadTokens();
  assertOtpRequestActive(signal);
  assertSamvadSessionVersion(version);

  if (tokens === null) {
    return null;
  }

  const controller = new AbortController();
  const abort = () => {
    controller.abort();
  };
  signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(() => {
    controller.abort();
  }, 10_000);
  try {
    const { result: profile } = await withSamvadTokenRefresh(
      (accessToken) => getSamvadProfile(accessToken, controller.signal),
      controller.signal,
      version,
    );
    assertOtpRequestActive(controller.signal);

    const backendRole = toMobileRole(profile.user.role);
    const hostStatus =
      backendRole === 'host' &&
      profile.profile !== null &&
      typeof profile.profile.status === 'string'
        ? profile.profile.status
        : null;
    const role =
      backendRole === 'host' && hostStatus !== 'APPROVED'
        ? ('customer' as const)
        : backendRole;

    const sameAccount = snapshot.sessionId === profile.user.id;
    let customerOnboarding = sameAccount
      ? snapshot.customerOnboarding
      : { ...initialCustomerOnboardingDraft };
    if (backendRole === 'host' && hostStatus !== 'APPROVED') {
      customerOnboarding = recoverHostOnboardingProfile(
        customerOnboarding,
        profile.profile,
      );
      if (!sameAccount && hostStatus === 'DRAFT') {
        customerOnboarding = {
          ...customerOnboarding,
          currentStep: 'permissions',
        };
      }
      const application = (
        await withSamvadTokenRefresh(
          (accessToken) =>
            getSamvadHostApplicationStatus(accessToken, controller.signal),
          controller.signal,
          version,
        )
      ).result;
      if (application.status === 'DRAFT') {
        const agreement = await getHostAgreement(
          profile.user.id,
          controller.signal,
        );
        // The application endpoint is authoritative, even when this account has
        // a cached submitted/approval route from an earlier session.
        customerOnboarding = {
          ...customerOnboarding,
          currentStep:
            customerOnboarding.currentStep === 'hostApproval'
              ? 'permissions'
              : customerOnboarding.currentStep,
          hostApplicationSubmittedAtIso: null,
          hostAgreementAcceptedAtIso: agreement.receipt?.acceptedAtIso ?? null,
        };
      } else if (application.status !== 'SUSPENDED') {
        customerOnboarding = {
          ...customerOnboarding,
          currentStep: 'hostApproval',
          displayName:
            typeof profile.profile?.displayName === 'string'
              ? profile.profile.displayName
              : customerOnboarding.displayName,
          gender: 'woman',
          hostApplicationSubmittedAtIso:
            application.submittedAt ??
            application.updatedAt ??
            new Date().toISOString(),
        };
      }
    }

    assertSamvadSessionVersion(version);
    assertOtpRequestActive(controller.signal);
    return {
      ...(sameAccount ? snapshot : initialAuthStore),
      accountStatus: hostStatus === 'SUSPENDED' ? 'suspended' : 'active',
      ageGateStatus: restoredAgeGateStatus(profile.profile),
      customerRouteTarget:
        backendRole === 'host' && hostStatus !== 'APPROVED'
          ? 'onboarding'
          : role === 'customer'
            ? profile.user.isProfileComplete
              ? 'home'
              : 'onboarding'
            : null,
      phoneNumber: profile.user.phoneNumber,
      role,
      sessionId: profile.user.id,
      customerOnboarding,
    };
  } catch (error: unknown) {
    assertOtpRequestActive(signal);
    if (controller.signal.aborted) {
      throw new Error(
        'The connection timed out. Try again when you are online.',
      );
    }
    if (isSamvadUnauthorized(error)) {
      if (isSamvadSessionInvalidated(version)) return null;
      if (await clearSamvadTokens(version)) return null;
      assertSamvadSessionVersion(version);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
};

export const logoutCurrentSamvadSession = async () => {
  const version = getSamvadSessionVersion();
  const tokens = await loadSamvadTokens();
  assertSamvadSessionVersion(version);
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, 8_000);
  try {
    if (tokens !== null) {
      try {
        await unregisterNotificationDevice(
          await getDeviceFingerprint(),
          controller.signal,
        );
      } catch {
        // Revoking the backend session still disables push for this installation.
      }
      await withSamvadTokenRefresh(
        (accessToken) => logoutSamvadSession(accessToken, controller.signal),
        controller.signal,
        version,
      );
    }
  } finally {
    clearTimeout(timeout);
    if (await clearSamvadTokens(version)) await clearFirebasePhoneSession();
  }
};

export const syncCurrentSamvadDevice = async () => {
  const device = await getSamvadDeviceContext();
  await withSamvadTokenRefresh((accessToken) =>
    registerSamvadDevice(accessToken, {
      deviceFingerprint: device.deviceFingerprint,
      deviceName: device.deviceName,
      platform: device.platform,
    }),
  );
  if (
    device.fcmToken &&
    (device.platform === 'android' || device.platform === 'ios')
  ) {
    await registerNotificationDevice({
      installationId: device.deviceFingerprint,
      token: device.fcmToken,
      platform: device.platform,
    });
  }
};

export const createMockCustomerAuthAdapter = (): CustomerAuthAdapter => ({
  requestOtp: ({ phoneNumber }) =>
    Promise.resolve({
      requestId: `mock-otp-${phoneNumber.replace(/\D/g, '')}`,
      resendAfterSeconds: otpResendCooldownSeconds,
    }),
  validateReferralCode: ({ code }) =>
    Promise.resolve(referralResultForCode(code)),
  verifyOtp: ({ code, phoneNumber, requestId }) => {
    const fixture = fixtureForPhoneNumber(phoneNumber);

    if (fixture.outcome !== 'invalid' && code !== fixture.expectedCode) {
      return Promise.resolve({
        attemptsRemaining: 2,
        kind: 'failure',
        message: 'Enter the 6-digit code we sent to your phone.',
        reason: 'invalid',
      });
    }

    return Promise.resolve(verificationResultForFixture(fixture, requestId));
  },
});

export const createContractBackedCustomerAuthAdapter = (
  validateReferralCode: (input: {
    code: string;
    phoneNumber: string;
  }) => Promise<ReferralCodeValidationContract> = (input) =>
    referralContractClient.validateCode(input),
): CustomerAuthAdapter => ({
  requestOtp: async () => Promise.reject(unavailable()),
  validateReferralCode: async ({ code, phoneNumber }) =>
    mapReferralValidationContract(
      await validateReferralCode({
        code,
        phoneNumber,
      }),
    ),
  verifyOtp: async () => Promise.reject(unavailable()),
});

export const customerAuthAdapter =
  mobileRuntimeConfig.providerMode === 'mock'
    ? createMockCustomerAuthAdapter()
    : createSamvadCustomerAuthAdapter();

export const buildPhoneNumberFromDraft = (
  country: PhoneCountry,
  nationalNumber: string,
) => formatE164PhoneNumber(country, nationalNumber);
