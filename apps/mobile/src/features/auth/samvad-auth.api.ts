import { mobileRuntimeConfig } from '@/config/runtime';
import type { CustomerOnboardingImageDraft } from '@/store/auth.store';
import type { File, UploadOptions, UploadResult } from 'expo-file-system';
import { z } from 'zod';
import { assertOtpRequestActive } from './otp-request';
import type { SignInLegalConsent } from '@/features/legal/legal-documents.api';

export type SamvadMobileRole = 'CALLER' | 'HOST';
export type SamvadKycStatus = 'not-started' | 'pending' | 'verified';

export type SamvadTokens = {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
};

export type SamvadUser = {
  id: string;
  isNewUser: boolean;
  isProfileComplete: boolean;
  phoneNumber: string;
  role: SamvadMobileRole;
};

export type SamvadAuthResponse = {
  profile: Record<string, unknown> | null;
  tokens: SamvadTokens;
  user: SamvadUser;
};

export type SamvadKycResult = {
  age?: number;
  isDigilockerVerified: boolean;
  kycStatus: string;
  message?: string;
  verifiedAt?: string;
};

export type SamvadKycInitiation = {
  authUrl: string;
  expiresAt: string;
  instructions: string;
  isSandbox: boolean;
  state: string;
};

export type SamvadUploadTarget = {
  objectKey: string;
  publicUrl: string;
  uploadUrl: string;
};

export type SamvadHostApplicationSubmission = {
  message: string;
  status: string;
};

export type SamvadHostApplicationStatus = {
  rejectionReason: string | null;
  status:
    | 'APPROVED'
    | 'DRAFT'
    | 'KYC_PENDING'
    | 'KYC_VERIFIED'
    | 'REJECTED'
    | 'SUBMITTED'
    | 'SUSPENDED'
    | 'UNDER_REVIEW';
  submittedAt?: string | null;
  updatedAt: string | null;
};

const samvadOtpReservationSchema = z.object({
  provider: z.literal('firebase-client'),
  remainingResends: z.number().int().min(0).max(3),
  requestId: z.string().min(1).max(128),
  resendAfterSeconds: z.number().int().min(1).max(900),
  success: z.literal(true),
});
export type SamvadOtpReservation = z.infer<typeof samvadOtpReservationSchema>;

const samvadAppConfigSchema = z.object({
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  serverTimeIso: z.iso.datetime(),
  maintenance: z.object({
    active: z.boolean(),
    message: z.string().min(1).max(300).regex(/\S/),
  }),
  featureFlags: z.object({
    analyticsEnabled: z.boolean(),
    referrals: z.boolean(),
    videoCalls: z.boolean(),
  }),
  update: z.object({
    minimumVersion: z
      .string()
      .regex(/^(0|[1-9]\d{0,9})\.(0|[1-9]\d{0,9})\.(0|[1-9]\d{0,9})$/),
    minimumBuild: z
      .string()
      .regex(/^\d{1,10}(?:\.\d{1,10}){0,2}$/)
      .nullable(),
    required: z.boolean(),
    url: z.string().max(2048),
  }),
});

const validPolicyUpdate = (
  update: z.infer<typeof samvadAppConfigSchema>['update'],
  platform: 'android' | 'ios' | 'web',
) => {
  if (platform === 'web')
    return (
      !update.required && update.minimumBuild === null && update.url === ''
    );
  if (
    platform === 'android' &&
    update.minimumBuild !== null &&
    (!/^\d+$/.test(update.minimumBuild) ||
      Number(update.minimumBuild) < 1 ||
      Number(update.minimumBuild) > 2_100_000_000)
  )
    return false;
  if (update.url === '') return !update.required;
  let url: URL;
  try {
    url = new URL(update.url);
  } catch {
    return false;
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.hash
  )
    return false;
  if (platform === 'ios')
    return (
      url.hostname === 'apps.apple.com' &&
      /^\/(?:[a-z]{2}\/)?app\/(?:[^/]+\/)?id\d+\/?$/i.test(url.pathname) &&
      url.search === ''
    );
  const keys = [...url.searchParams.keys()];
  return (
    url.hostname === 'play.google.com' &&
    url.pathname === '/store/apps/details' &&
    /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(
      url.searchParams.get('id') ?? '',
    ) &&
    keys.every((key) => ['id', 'hl', 'gl'].includes(key)) &&
    new Set(keys).size === keys.length
  );
};

export type SamvadAppConfig = z.infer<typeof samvadAppConfigSchema>;

const samvadDiscoveryHostSchema = z.object({
  avatarUrl: z.string().trim().min(1).nullable(),
  bio: z.string().optional(),
  categories: z.array(z.string().trim().min(1)),
  displayName: z.string().trim().min(1),
  hostLevel: z.enum(['STARTER', 'ACTIVE', 'PRO', 'EXPERT', 'ELITE']),
  id: z.string().trim().min(1),
  languages: z.array(z.string().trim().min(1)),
  presence: z.enum(['ONLINE', 'BUSY', 'OFFLINE']),
  rating: z.number().min(0).max(5).nullable(),
  ratingCount: z.number().int().nonnegative(),
  videoRatePerMinInr: z.number().nonnegative(),
  voiceIntroDurationSeconds: z.number().nonnegative().optional(),
  voiceIntroUrl: z.string().trim().min(1).nullable().optional(),
  voiceRatePerMinInr: z.number().nonnegative(),
});

const samvadHostProfileResponseSchema = z.object({
  user: z.object({ id: z.string().min(1), role: z.literal('HOST') }),
  profile: z.object({
    displayName: z.string().trim().min(1),
    avatarUrl: z.string(),
    gender: z.enum(['FEMALE', 'MALE']),
    stateCity: z.string(),
    payoutUpiId: z.string(),
    payoutUpiStatus: z.enum([
      'NOT_SET',
      'PENDING_VERIFICATION',
      'VERIFYING',
      'VERIFIED',
      'VERIFICATION_FAILED',
    ]),
    bio: z.string(),
    languages: z.array(z.string().trim().min(1)),
    categories: z.array(z.string().trim().min(1)),
    status: z.enum([
      'DRAFT',
      'SUBMITTED',
      'KYC_PENDING',
      'KYC_VERIFIED',
      'UNDER_REVIEW',
      'APPROVED',
      'REJECTED',
      'SUSPENDED',
    ]),
    currentLevel: z.enum(['STARTER', 'ACTIVE', 'PRO', 'EXPERT', 'ELITE']),
    joinedAt: z.iso.datetime().nullable(),
    rating: z.number().min(0).max(5).nullable(),
    ratingCount: z.number().int().nonnegative(),
    voiceRatePerMinInr: z.number().nonnegative(),
    videoRatePerMinInr: z.number().nonnegative(),
  }),
});
export type SamvadHostProfileResponse = z.infer<
  typeof samvadHostProfileResponseSchema
>;
const samvadCallerProfileResponseSchema = z.object({
  user: z.object({ id: z.string().min(1), role: z.literal('CALLER') }),
  profile: z.object({
    displayName: z.string().trim().min(1),
    avatarUrl: z.string(),
    gender: z.enum(['FEMALE', 'MALE']),
    ageConfirmed: z.boolean(),
    dateOfBirth: z
      .union([z.iso.date(), z.iso.datetime()])
      .nullable()
      .optional(),
    joinedAt: z.iso.datetime().nullable(),
    preferredLanguages: z.array(z.string().trim().min(1)),
    conversationIntents: z.array(z.string().trim().min(1)),
    stateCity: z.string(),
  }),
});
export type SamvadCallerProfileResponse = z.infer<
  typeof samvadCallerProfileResponseSchema
>;
const samvadHostProfileOptionsSchema = z.object({
  languages: z.array(z.string().trim().min(1)).min(1),
});
const samvadHostPayoutMethodsSchema = z.object({
  createdBankId: z.uuid().optional(),
  banks: z.array(
    z.object({
      id: z.uuid(),
      bankName: z.string().min(1),
      holderName: z.string().min(1),
      ifsc: z.string().min(1),
      accountNumberLast4: z.string().length(4),
      primary: z.boolean(),
      status: z.enum([
        'PENDING_VERIFICATION',
        'VERIFYING',
        'VERIFIED',
        'VERIFICATION_FAILED',
      ]),
      verificationSubmitted: z.boolean().optional(),
    }),
  ),
  upiId: z.string(),
  upiStatus: z.enum([
    'NOT_SET',
    'PENDING_VERIFICATION',
    'VERIFYING',
    'VERIFIED',
    'VERIFICATION_FAILED',
  ]),
  upiVerificationSubmitted: z.boolean().optional(),
});
const samvadHostSavedBankSchema = samvadHostPayoutMethodsSchema.extend({
  createdBankId: z.uuid(),
});
export type SamvadHostPayoutMethods = z.infer<
  typeof samvadHostPayoutMethodsSchema
>;

const samvadCallHistoryItemSchema = z.object({
  amountKind: z.literal('CALLER_CHARGE'),
  amountPaise: z.number().int().nonnegative(),
  endedAt: z.iso.datetime().nullable(),
  isRefunded: z.boolean(),
  peerDisplayName: z.string().nullable(),
  peerId: z.string().min(1),
  requestedAt: z.iso.datetime(),
  sessionId: z.string().min(1),
  state: z.enum(['ENDED', 'REJECTED', 'MISSED', 'FAILED']),
  videoSeconds: z.number().int().nonnegative(),
  voiceSeconds: z.number().int().nonnegative(),
});
const samvadCallHistoryPageSchema = z.object({
  items: samvadCallHistoryItemSchema.array().max(20),
  nextCursor: z
    .string()
    .regex(/^[a-f\d]{24}$/)
    .nullable(),
  previousCursor: z
    .string()
    .regex(/^[a-f\d]{24}$/)
    .nullable()
    .optional(),
});
const samvadHostCallHistoryItemSchema = samvadCallHistoryItemSchema.extend({
  amountKind: z.literal('HOST_EARNINGS'),
});
const samvadHostCallHistoryPageSchema = z.object({
  items: samvadHostCallHistoryItemSchema.array().max(20),
  nextCursor: z
    .string()
    .regex(/^[a-f\d]{24}$/)
    .nullable(),
  previousCursor: z
    .string()
    .regex(/^[a-f\d]{24}$/)
    .nullable()
    .optional(),
});

export type SamvadCallHistoryItem = z.infer<typeof samvadCallHistoryItemSchema>;
export type SamvadCallHistoryPage = z.infer<typeof samvadCallHistoryPageSchema>;
export type SamvadHostCallHistoryItem = z.infer<
  typeof samvadHostCallHistoryItemSchema
>;
export type SamvadHostCallHistoryPage = z.infer<
  typeof samvadHostCallHistoryPageSchema
>;
const samvadDiscoveryFiltersSchema = z.object({
  intents: z.array(z.string().min(1)),
  languages: z.array(z.string().min(1)),
});
const samvadDiscoveryFilterPageSchema = z.discriminatedUnion('mode', [
  samvadDiscoveryFiltersSchema.extend({
    mode: z.literal('legacy'),
    nextCursor: z.null(),
    previousCursor: z.null().optional(),
  }),
  samvadDiscoveryFiltersSchema
    .extend({
      mode: z.literal('catalog'),
      intents: z.array(z.string().min(1).max(240)).max(50),
      languages: z.array(z.string().min(1).max(40)).max(50),
      nextCursor: z
        .string()
        .max(1100)
        .regex(/^[A-Za-z0-9_-]+$/)
        .nullable(),
      previousCursor: z
        .string()
        .max(1100)
        .regex(/^[A-Za-z0-9_-]+$/)
        .nullable()
        .optional(),
    })
    .refine((page) => page.intents.length + page.languages.length <= 50),
]);
const samvadCallerWalletSchema = z.object({
  cashBalancePaise: z.number().int().nonnegative(),
  customerId: z.string().min(1),
  promotionalBalancePaise: z.number().int().nonnegative(),
  promotionalExpiresAt: z.string().nullable(),
  totalUsablePaise: z.number().int().nonnegative(),
  walletId: z.string().min(1),
  debtBalancePaise: z
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
    .optional(),
  pendingCashRestorationPaise: z
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
    .optional(),
});
const samvadWalletTransactionSchema = z
  .object({
    amountPaise: z.number().int(),
    metadata: z.record(z.string(), z.unknown()),
    referenceId: z.string().min(1),
    referenceType: z.string().min(1),
    status: z.string().min(1),
    timestamp: z.string().min(1),
    transactionId: z.string().min(1),
    type: z.enum([
      'RECHARGE',
      'RECHARGE_REFUND',
      'PAYMENT_REVERSAL',
      'CASH_RESTORATION',
      'CASH_RESTORATION_RELEASE',
      'DEBT_REPAYMENT',
      'DEBT_TRANSFER_IN',
      'DEBT_TRANSFER_OUT',
      'CALL_DEBIT',
      'CALL_REFUND',
      'PROMO_CREDIT',
      'PROMO_RECOVERY',
      'ACCOUNT_CLOSURE_FORFEITURE',
    ]),
  })
  .superRefine((v, ctx) => {
    if (v.type !== 'PROMO_RECOVERY') return;
    const recovered = v.metadata.recoveredPaise,
      review = v.metadata.reviewPaise;
    if (
      typeof recovered !== 'number' ||
      !Number.isSafeInteger(recovered) ||
      recovered < 0 ||
      typeof review !== 'number' ||
      !Number.isSafeInteger(review) ||
      review < 0 ||
      ![1000, 2000].includes(recovered + review) ||
      v.amountPaise !== -recovered ||
      v.referenceType !== 'REFERRAL_RECOVERY' ||
      v.status !== 'COMPLETED'
    )
      ctx.addIssue({
        code: 'custom',
        message: 'Referral recovery accounting could not be verified.',
      });
  });
const samvadPaymentOrderSchema = z.object({
  amountInr: z.number().int().min(20).max(10_000),
  amountPaise: z.number().int().min(2_000).max(1_000_000),
  currency: z.literal('INR'),
  customerId: z.string().min(1),
  orderId: z.string().min(1),
  paymentProvider: z.literal('RAZORPAY'),
  razorpayKeyId: z.string().min(1),
  status: z.literal('CREATED'),
});
const samvadPaymentVerificationSchema = z
  .object({
    amountInr: z.number().min(20).max(10_000),
    amountPaise: z.number().int().min(2_000).max(1_000_000),
    currency: z.literal('INR'),
    customerId: z.string().min(1),
    orderId: z.string().min(1),
    paymentId: z.string().min(1),
    paymentProvider: z.literal('RAZORPAY'),
    status: z.enum(['CAPTURED', 'REFUND_PENDING', 'REFUNDED']),
    refundReason: z
      .enum(['WALLET_OVERFLOW', 'CUSTOMER_REQUEST'])
      .nullable()
      .optional(),
    success: z.boolean(),
    walletCreditedPaise: z
      .number()
      .int()
      .nonnegative()
      .max(1_000_000)
      .optional(),
    debtRepaidPaise: z.number().int().nonnegative().max(1_000_000).optional(),
  })
  .refine((value) => value.success === (value.status === 'CAPTURED'))
  .refine(
    (value) =>
      (value.walletCreditedPaise === undefined &&
        value.debtRepaidPaise === undefined) ||
      (value.walletCreditedPaise !== undefined &&
        value.debtRepaidPaise !== undefined &&
        value.walletCreditedPaise + value.debtRepaidPaise <=
          value.amountPaise &&
        (value.status !== 'CAPTURED' ||
          value.walletCreditedPaise + value.debtRepaidPaise ===
            value.amountPaise)),
  );

export type SamvadDiscoveryHost = z.infer<typeof samvadDiscoveryHostSchema>;
export type SamvadDiscoveryFilterPage = z.infer<
  typeof samvadDiscoveryFilterPageSchema
>;
export type SamvadCallerWallet = z.infer<typeof samvadCallerWalletSchema>;
export type SamvadWalletTransaction = z.infer<
  typeof samvadWalletTransactionSchema
>;
const samvadWalletTransactionPageSchema = z.object({
  items: samvadWalletTransactionSchema.array(),
  nextCursor: z
    .string()
    .regex(/^[a-fA-F0-9]{24}$/)
    .nullable(),
});
export type SamvadWalletTransactionPage = z.infer<
  typeof samvadWalletTransactionPageSchema
>;
export type SamvadPaymentOrder = z.infer<typeof samvadPaymentOrderSchema>;
export type SamvadPaymentVerification = z.infer<
  typeof samvadPaymentVerificationSchema
>;

export class SamvadApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfterSeconds: number | null = null,
    readonly code: string | null = null,
  ) {
    super(message);
    this.name = 'SamvadApiError';
  }
}

const apiBaseUrl = () => mobileRuntimeConfig.apiBaseUrl.replace(/\/$/, '');

const mediaUploadTimeoutMs = 60_000;

const getNativeFileSystem = () => import('expo-file-system');

const endpoint = (path: string) => `${apiBaseUrl()}/${path.replace(/^\//, '')}`;

const readPayload = async (response: Response): Promise<unknown> => {
  const text = await response.text();

  if (text.length === 0) {
    return null;
  }

  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
};

const messageFromPayload = (payload: unknown, fallback: string) => {
  if (typeof payload === 'object' && payload !== null && 'message' in payload) {
    const message = (payload as { message?: unknown }).message;

    if (Array.isArray(message)) {
      return message
        .filter((value): value is string => typeof value === 'string')
        .join(' ');
    }

    if (typeof message === 'string') {
      return message;
    }
  }

  return fallback;
};

const retryAfterFromResponse = (payload: unknown, response: Response) => {
  const bodyValue =
    payload !== null &&
    typeof payload === 'object' &&
    'retryAfterSeconds' in payload
      ? payload.retryAfterSeconds
      : undefined;
  const header = response.headers.get('Retry-After');
  const headerValue =
    header !== null && /^\d{1,5}$/.test(header) ? Number(header) : undefined;
  const valid = [bodyValue, headerValue].filter(
    (value): value is number =>
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 1 &&
      value <= 86_400,
  );
  return valid.length ? Math.max(...valid) : null;
};

const performRequest = async <T>(input: {
  accessToken?: string;
  body?: Record<string, unknown>;
  cache?: RequestCache;
  method: 'DELETE' | 'GET' | 'PATCH' | 'POST';
  path: string;
  signal?: AbortSignal;
}): Promise<T> => {
  const response = await fetch(endpoint(input.path), {
    body: input.body === undefined ? undefined : JSON.stringify(input.body),
    cache: input.cache,
    headers: {
      Accept: 'application/json',
      ...(input.body === undefined
        ? {}
        : { 'Content-Type': 'application/json' }),
      ...(input.accessToken === undefined
        ? {}
        : { Authorization: `Bearer ${input.accessToken}` }),
    },
    method: input.method,
    signal: input.signal,
  });
  if (input.method === 'GET' && input.signal?.aborted)
    throw Object.assign(new Error('The request was cancelled.'), {
      name: 'AbortError',
    });
  const payload = await readPayload(response);

  if (!response.ok) {
    throw new SamvadApiError(
      messageFromPayload(payload, 'The request could not be completed.'),
      response.status,
      retryAfterFromResponse(payload, response),
      payload !== null &&
        typeof payload === 'object' &&
        'code' in payload &&
        typeof payload.code === 'string' &&
        /^[A-Z][A-Z0-9_]{0,63}$/.test(payload.code)
        ? payload.code
        : null,
    );
  }

  return payload as T;
};

const request = async <T>(
  input: Parameters<typeof performRequest>[0],
): Promise<T> => {
  if (input.method !== 'GET') return performRequest<T>(input);
  const cancelled = () =>
    Object.assign(new Error('The request was cancelled.'), {
      name: 'AbortError',
    });
  if (input.signal?.aborted) throw cancelled();
  const controller = new AbortController();
  const abort = () => {
    controller.abort();
  };
  let timedOut = false;
  let rejectAborted!: (error: Error) => void;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectAborted = reject;
  });
  const onAbort = () => {
    rejectAborted(
      timedOut
        ? new Error(
            'The request timed out. Check your connection and try again.',
          )
        : cancelled(),
    );
  };
  controller.signal.addEventListener('abort', onAbort, { once: true });
  input.signal?.addEventListener('abort', abort, { once: true });
  const deadline = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 15_000);
  try {
    return await Promise.race([
      performRequest<T>({ ...input, signal: controller.signal }),
      aborted,
    ]);
  } finally {
    clearTimeout(deadline);
    input.signal?.removeEventListener('abort', abort);
    controller.signal.removeEventListener('abort', onAbort);
  }
};

export const requestSamvadApi = request;

export const getSamvadAppConfig = async (
  platform: 'android' | 'ios' | 'web',
  version: string,
  options: { build?: string; signal?: AbortSignal } = {},
): Promise<SamvadAppConfig> => {
  const payload = await request<unknown>({
    cache: 'no-store',
    method: 'GET',
    path: `auth/app-config?platform=${encodeURIComponent(platform)}&version=${encodeURIComponent(version)}${options.build === undefined ? '' : `&build=${encodeURIComponent(options.build)}`}`,
    signal: options.signal,
  });
  const parsed = samvadAppConfigSchema
    .refine((policy) => validPolicyUpdate(policy.update, platform))
    .safeParse(payload);
  if (!parsed.success)
    throw new SamvadApiError('Samvad returned an invalid response.', 502);
  return parsed.data;
};

const parseUploadPayload = (result: UploadResult): unknown => {
  if (result.body.length === 0) {
    return null;
  }

  try {
    return JSON.parse(result.body) as unknown;
  } catch {
    return result.body;
  }
};

const uploadLocalFile = async (
  file: File,
  url: string,
  options: UploadOptions,
  timeoutMessage: string,
) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, mediaUploadTimeoutMs);

  try {
    return await file.upload(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(timeoutMessage);
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

const kycDocumentContentType = (file: File, sourceName?: string) => {
  if (file.type === 'image/png' || /\.png$/i.test(sourceName ?? '')) {
    return 'image/png';
  }

  return 'image/jpeg';
};

export const isSamvadUnauthorized = (error: unknown) =>
  error instanceof SamvadApiError && error.status === 401;

const requestOtpApi = async <T>(
  path: 'auth/otp/send' | 'auth/otp/verify',
  body: Record<string, unknown>,
  signal?: AbortSignal,
) => {
  assertOtpRequestActive(signal);
  const controller = new AbortController();
  const abort = () => {
    controller.abort();
  };
  signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(() => {
    controller.abort();
  }, 15_000);
  try {
    const result = await request<T>({
      body,
      method: 'POST',
      path,
      signal: controller.signal,
    });
    assertOtpRequestActive(controller.signal);
    return result;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
};

export const requestSamvadPhoneOtp = async (
  phoneNumber: string,
  signal?: AbortSignal,
) =>
  samvadOtpReservationSchema.parse(
    await requestOtpApi<unknown>('auth/otp/send', { phoneNumber }, signal),
  );

export const verifyFirebasePhoneIdentity = (
  input: {
    legalConsent?: SignInLegalConsent;
    deviceFingerprint: string;
    fcmToken?: string;
    deviceName?: string;
    platform?: 'android' | 'ios' | 'web' | 'unknown';
    exchangeAttempt?: number;
    idToken: string;
    phoneNumber: string;
  },
  signal?: AbortSignal,
) => requestOtpApi<SamvadAuthResponse>('auth/otp/verify', input, signal);

export const registerSamvadCaller = (
  accessToken: string,
  input: {
    avatarUri?: string;
    conversationIntents: string[];
    dateOfBirthIso: string;
    displayName: string;
    preferredLanguages: string[];
    referralCode?: string | null;
    stateCity?: string;
  },
) =>
  request<SamvadAuthResponse>({
    accessToken,
    body: {
      ...input,
      ageConfirmed: true,
      gender: 'MALE',
    },
    method: 'POST',
    path: 'auth/register/caller',
  });

export const registerSamvadHost = (
  accessToken: string,
  input: {
    avatarUri?: string;
    categories: string[];
    dateOfBirthIso: string;
    displayName: string;
    languages: string[];
    referralCode?: string | null;
  },
) =>
  request<SamvadAuthResponse>({
    accessToken,
    body: {
      ...input,
      ageConfirmed: true,
      gender: 'FEMALE',
      referralCode: input.referralCode?.trim() || undefined,
    },
    method: 'POST',
    path: 'auth/register/host',
  });

export const refreshSamvadTokens = (
  refreshToken: string,
  signal?: AbortSignal,
) =>
  request<SamvadTokens>({
    body: { refreshToken },
    method: 'POST',
    path: 'auth/refresh-token',
    signal,
  });

export const getSamvadProfile = (accessToken: string, signal?: AbortSignal) =>
  request<{ profile: Record<string, unknown> | null; user: SamvadUser }>({
    accessToken,
    cache: 'no-store',
    method: 'GET',
    path: 'auth/me',
    signal,
  });

export const getSamvadHostProfile = async (
  accessToken: string,
  signal?: AbortSignal,
) =>
  samvadHostProfileResponseSchema.parse(
    await getSamvadProfile(accessToken, signal),
  );

export const getSamvadCallerProfile = async (
  accessToken: string,
  signal?: AbortSignal,
) =>
  samvadCallerProfileResponseSchema.parse(
    await getSamvadProfile(accessToken, signal),
  );

export const updateSamvadCallerProfile = async (
  accessToken: string,
  input: {
    displayName: string;
    avatarUri: string;
    preferredLanguages: string[];
  },
  signal?: AbortSignal,
) =>
  samvadCallerProfileResponseSchema.parse(
    await request<unknown>({
      accessToken,
      body: {
        displayName: input.displayName,
        avatarUri: input.avatarUri,
        preferredLanguages: input.preferredLanguages,
      },
      method: 'PATCH',
      path: 'auth/me',
      cache: 'no-store',
      signal,
    }),
  );

export const updateSamvadHostProfile = async (
  accessToken: string,
  input: {
    displayName: string;
    avatarUri?: string;
    bio?: string;
    stateCity?: string;
    languages: string[];
    categories?: string[];
  },
  signal?: AbortSignal,
) =>
  samvadHostProfileResponseSchema.parse(
    await request<unknown>({
      accessToken,
      body: {
        displayName: input.displayName,
        avatarUri: input.avatarUri,
        hostBio: input.bio,
        hostCity: input.stateCity,
        hostLanguages: input.languages,
        hostCategories: input.categories,
      },
      method: 'PATCH',
      path: 'auth/me',
      cache: 'no-store',
      signal,
    }),
  );

export const getSamvadHostPayoutMethods = async (
  accessToken: string,
  signal?: AbortSignal,
) =>
  samvadHostPayoutMethodsSchema.parse(
    await request<unknown>({
      accessToken,
      cache: 'no-store',
      method: 'GET',
      path: 'hosts/profile/payout-methods',
      signal,
    }),
  );

export const addSamvadHostPendingBank = async (
  accessToken: string,
  input: {
    bankName: string;
    holderName: string;
    ifsc: string;
    accountNumber: string;
  },
  signal?: AbortSignal,
) =>
  samvadHostSavedBankSchema.parse(
    await request<unknown>({
      accessToken,
      body: input,
      method: 'POST',
      path: 'hosts/profile/payout-methods',
      cache: 'no-store',
      signal,
    }),
  );

export const setSamvadHostPrimaryBank = async (
  accessToken: string,
  id: string,
  signal?: AbortSignal,
) =>
  samvadHostPayoutMethodsSchema.parse(
    await request<unknown>({
      accessToken,
      method: 'PATCH',
      path: `hosts/profile/payout-methods/${encodeURIComponent(id)}/primary`,
      cache: 'no-store',
      signal,
    }),
  );

export const removeSamvadHostUnverifiedBank = async (
  accessToken: string,
  id: string,
  signal?: AbortSignal,
) =>
  samvadHostPayoutMethodsSchema.parse(
    await request<unknown>({
      accessToken,
      method: 'DELETE',
      path: `hosts/profile/payout-methods/${encodeURIComponent(id)}`,
      cache: 'no-store',
      signal,
    }),
  );

export const saveSamvadHostPendingUpi = async (
  accessToken: string,
  upiId: string,
  signal?: AbortSignal,
) =>
  samvadHostPayoutMethodsSchema.parse(
    await request<unknown>({
      accessToken,
      body: { upiId },
      method: 'PATCH',
      path: 'hosts/profile/upi',
      cache: 'no-store',
      signal,
    }),
  );

const payoutVerificationResultSchema = z.object({
  status: z.enum([
    'PENDING_VERIFICATION',
    'VERIFYING',
    'VERIFIED',
    'VERIFICATION_FAILED',
    'NOT_SET',
  ]),
});

export const verifySamvadHostBank = async (
  accessToken: string,
  id: string,
  accountNumber: string,
  signal?: AbortSignal,
) =>
  payoutVerificationResultSchema.parse(
    await request<unknown>({
      accessToken,
      body: { accountNumber },
      method: 'POST',
      path: `hosts/profile/payout-methods/${encodeURIComponent(id)}/verify`,
      cache: 'no-store',
      signal,
    }),
  );

export const refreshSamvadHostBankVerification = async (
  accessToken: string,
  id: string,
  signal?: AbortSignal,
) =>
  payoutVerificationResultSchema.parse(
    await request<unknown>({
      accessToken,
      method: 'POST',
      path: `hosts/profile/payout-methods/${encodeURIComponent(id)}/refresh-verification`,
      cache: 'no-store',
      signal,
    }),
  );

export const verifySamvadHostUpi = async (
  accessToken: string,
  signal?: AbortSignal,
) =>
  payoutVerificationResultSchema.parse(
    await request<unknown>({
      accessToken,
      method: 'POST',
      path: 'hosts/profile/upi/verify',
      cache: 'no-store',
      signal,
    }),
  );

export const refreshSamvadHostUpiVerification = async (
  accessToken: string,
  signal?: AbortSignal,
) =>
  payoutVerificationResultSchema.parse(
    await request<unknown>({
      accessToken,
      method: 'POST',
      path: 'hosts/profile/upi/refresh-verification',
      cache: 'no-store',
      signal,
    }),
  );

export const getSamvadHostProfileOptions = async (
  accessToken: string,
  signal?: AbortSignal,
) =>
  samvadHostProfileOptionsSchema.parse(
    await request<unknown>({
      accessToken,
      method: 'GET',
      path: 'hosts/profile/options',
      signal,
    }),
  );

export const getSamvadDiscoveryHosts = async (
  accessToken: string,
  signal?: AbortSignal,
) =>
  samvadDiscoveryHostSchema.array().parse(
    await request<unknown>({
      accessToken,
      cache: 'no-store',
      method: 'GET',
      path: 'discovery/hosts',
      signal,
    }),
  );

export type SamvadDiscoveryQuery = {
  intent?: string;
  language?: string;
  onlineOnly?: boolean;
  minRating?: number;
  hostLevel?: SamvadDiscoveryHost['hostLevel'];
  newHostsOnly?: boolean;
};

export const getSamvadDiscoveryHost = async (
  accessToken: string,
  hostId: string,
  signal?: AbortSignal,
) =>
  samvadDiscoveryHostSchema.parse(
    await request<unknown>({
      accessToken,
      cache: 'no-store',
      method: 'GET',
      path: `discovery/hosts/${encodeURIComponent(hostId)}`,
      signal,
    }),
  );

export const getSamvadDiscoveryHostsPage = async (
  accessToken: string,
  filters: SamvadDiscoveryQuery = {},
  after?: string,
  signal?: AbortSignal,
  before?: string,
) => {
  const cursor = z.string().regex(/^[a-f0-9]{24}$/);
  if (after !== undefined) cursor.parse(after);
  if (before !== undefined) cursor.parse(before);
  if (after !== undefined && before !== undefined)
    throw new Error('Choose one Host page direction.');
  const query = new URLSearchParams({ limit: '50' });
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) query.set(key, String(value));
  }
  if (after !== undefined) query.set('after', after);
  if (before !== undefined) query.set('before', before);
  return z
    .object({
      hosts: samvadDiscoveryHostSchema.array().max(50),
      nextCursor: z
        .string()
        .regex(/^[a-f0-9]{24}$/)
        .nullable(),
      previousCursor: cursor.nullable().optional(),
    })
    .refine(
      (page) =>
        page.nextCursor === null ||
        after === undefined ||
        page.nextCursor > after,
    )
    .refine(
      (page) =>
        before === undefined ||
        (page.previousCursor !== undefined &&
          (page.previousCursor === null || page.previousCursor < before)),
    )
    .parse(
      await request<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: `discovery/hosts/page?${query.toString()}`,
        signal,
      }),
    );
};

const callHistoryPagePath = (before?: string, after?: string) => {
  const id = z
    .string()
    .regex(/^[a-f\d]{24}$/i)
    .transform((value) => value.toLowerCase());
  const older = before === undefined ? undefined : id.parse(before);
  const newer = after === undefined ? undefined : id.parse(after);
  if (older !== undefined && newer !== undefined)
    throw new Error('Choose one history page direction.');
  return `calls/history?limit=20${older ? `&before=${older}` : ''}${newer ? `&after=${newer}` : ''}`;
};
const callHistoryPageAdvances = (
  page: { nextCursor: string | null; previousCursor?: string | null },
  before?: string,
  after?: string,
) =>
  (before === undefined ||
    page.nextCursor === null ||
    page.nextCursor < before.toLowerCase()) &&
  (after === undefined ||
    (page.previousCursor !== undefined &&
      (page.previousCursor === null ||
        page.previousCursor > after.toLowerCase())));

export const getSamvadCallHistory = async (
  accessToken: string,
  before?: string,
  signal?: AbortSignal,
  after?: string,
) =>
  samvadCallHistoryPageSchema
    .refine((page) => callHistoryPageAdvances(page, before, after))
    .parse(
      await request<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: callHistoryPagePath(before, after),
        signal,
      }),
    );

export const getSamvadCallHistoryDetail = async (
  accessToken: string,
  sessionId: string,
  signal?: AbortSignal,
) => {
  samvadCallHistoryItemSchema.shape.sessionId.max(100).parse(sessionId);
  return samvadCallHistoryItemSchema
    .refine((detail) => detail.sessionId === sessionId)
    .parse(
      await request<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: `calls/history/${encodeURIComponent(sessionId)}`,
        signal,
      }),
    );
};

export const getSamvadHostCallHistory = async (
  accessToken: string,
  before?: string,
  signal?: AbortSignal,
  after?: string,
) =>
  samvadHostCallHistoryPageSchema
    .refine((page) => callHistoryPageAdvances(page, before, after))
    .parse(
      await request<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: callHistoryPagePath(before, after),
        signal,
      }),
    );

export const getSamvadHostCallHistoryDetail = async (
  accessToken: string,
  sessionId: string,
  signal?: AbortSignal,
) => {
  samvadHostCallHistoryItemSchema.shape.sessionId.max(100).parse(sessionId);
  return samvadHostCallHistoryItemSchema
    .refine((detail) => detail.sessionId === sessionId)
    .parse(
      await request<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: `calls/history/${encodeURIComponent(sessionId)}`,
        signal,
      }),
    );
};

export const requestSamvadCallFromHistory = async (
  accessToken: string,
  sessionId: string,
  signal?: AbortSignal,
) => {
  samvadHostCallHistoryItemSchema.shape.sessionId.max(100).parse(sessionId);
  return z.object({ success: z.literal(true) }).parse(
    await request<unknown>({
      accessToken,
      method: 'POST',
      path: `calls/history/${encodeURIComponent(sessionId)}/request-call`,
      signal,
    }),
  );
};

export const getSamvadDiscoveryFilterPage = async (
  accessToken: string,
  after?: string,
  signal?: AbortSignal,
  before?: string,
) => {
  if (after !== undefined && before !== undefined)
    throw new Error('Choose one metadata page direction.');
  const params = new URLSearchParams({ limit: '50' });
  if (after !== undefined) params.set('after', after);
  if (before !== undefined) params.set('before', before);
  return samvadDiscoveryFilterPageSchema
    .refine((page) => after === undefined || page.nextCursor !== after)
    .refine(
      (page) =>
        before === undefined ||
        (page.mode === 'catalog' &&
          page.previousCursor !== undefined &&
          page.previousCursor !== before),
    )
    .parse(
      await request<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: `discovery/filters/page?${params.toString()}`,
        signal,
      }),
    );
};

export const getSamvadCallerWallet = async (
  accessToken: string,
  signal?: AbortSignal,
) =>
  samvadCallerWalletSchema.parse(
    await request<unknown>({
      accessToken,
      cache: 'no-store',
      method: 'GET',
      path: 'wallet',
      signal,
    }),
  );

export const getSamvadWalletTransactions = async (
  accessToken: string,
  signal?: AbortSignal,
) =>
  samvadWalletTransactionSchema.array().parse(
    await request<unknown>({
      accessToken,
      cache: 'no-store',
      method: 'GET',
      path: 'wallet/transactions?limit=100&skip=0',
      signal,
    }),
  );

export const getSamvadWalletTransactionPage = async (
  accessToken: string,
  before?: string,
  signal?: AbortSignal,
) =>
  samvadWalletTransactionPageSchema.parse(
    await request<unknown>({
      accessToken,
      cache: 'no-store',
      method: 'GET',
      path: `wallet/transactions/page?limit=20${before === undefined ? '' : `&before=${encodeURIComponent(before)}`}`,
      signal,
    }),
  );

export const getSamvadWalletTransactionDetail = async (
  accessToken: string,
  transactionId: string,
  signal?: AbortSignal,
) =>
  samvadWalletTransactionSchema.parse(
    await request<unknown>({
      accessToken,
      cache: 'no-store',
      method: 'GET',
      path: `wallet/transactions/${encodeURIComponent(transactionId)}`,
      signal,
    }),
  );

export const createSamvadPaymentOrder = async (
  accessToken: string,
  amountInr: number,
  requestId?: string,
  signal?: AbortSignal,
) =>
  samvadPaymentOrderSchema.parse(
    await request<unknown>({
      accessToken,
      body: { amountInr, ...(requestId ? { requestId } : {}) },
      method: 'POST',
      path: 'payments/create-order',
      cache: 'no-store',
      signal,
    }),
  );

export const verifySamvadPayment = async (
  accessToken: string,
  input: { orderId: string; paymentId: string; signature: string },
  signal?: AbortSignal,
) =>
  samvadPaymentVerificationSchema.parse(
    await request<unknown>({
      accessToken,
      body: input,
      method: 'POST',
      path: 'payments/verify',
      cache: 'no-store',
      signal,
    }),
  );

export const registerSamvadDeviceToken = (accessToken: string, token: string) =>
  request<{ registered: boolean }>({
    accessToken,
    body: { token },
    method: 'POST',
    path: 'auth/device-token',
  });

export const registerSamvadDevice = (
  accessToken: string,
  input: {
    deviceFingerprint: string;
    fcmToken?: string;
    deviceName?: string;
    platform?: 'android' | 'ios' | 'web' | 'unknown';
  },
) =>
  request<{
    deviceTokenRegistered: boolean;
    trustedDeviceRegistered: boolean;
  }>({
    accessToken,
    body: input,
    method: 'POST',
    path: 'auth/device',
  });

export const logoutSamvadSession = (
  accessToken: string,
  signal?: AbortSignal,
) =>
  request<{ success: boolean }>({
    accessToken,
    method: 'POST',
    path: 'auth/logout',
    signal,
  });

export const getSamvadKycStatus = (accessToken: string) =>
  request<SamvadKycResult>({
    accessToken,
    method: 'GET',
    path: 'verification/digilocker/status',
  });

export const initiateSamvadKyc = (accessToken: string) =>
  request<SamvadKycInitiation>({
    accessToken,
    method: 'POST',
    path: 'verification/digilocker/initiate',
  });

export const simulateSamvadKyc = (accessToken: string) =>
  request<unknown>({
    accessToken,
    body: { scenario: 'VALID_FEMALE' },
    method: 'POST',
    path: 'verification/digilocker/simulate',
  });

const voiceRecordingFile = async (recordingUri: string) => {
  const { File } = await getNativeFileSystem();
  const recording = new File(recordingUri);
  if (!recording.exists || recording.size === 0) {
    throw new Error(
      'The saved voice recording could not be read. Record it again.',
    );
  }
  if (
    !Number.isSafeInteger(recording.size) ||
    recording.size < 1 ||
    recording.size > 10 * 1024 * 1024
  ) {
    throw new Error(
      'The voice recording is larger than 10 MB. Record it again.',
    );
  }
  return recording;
};

export const createSamvadVoiceUpload = async (
  accessToken: string,
  recordingUri: string,
) => {
  const recording = await voiceRecordingFile(recordingUri);
  return request<SamvadUploadTarget>({
    accessToken,
    body: {
      contentType: 'audio/mp4',
      byteLength: recording.size,
      prefix: 'voice-intro',
    },
    method: 'POST',
    path: 'storage/presigned-upload-url',
  });
};

export const uploadSamvadVoiceRecording = async (
  recordingUri: string,
  uploadUrl: string,
) => {
  const { UploadType } = await getNativeFileSystem();
  const recording = await voiceRecordingFile(recordingUri);

  const upload = await uploadLocalFile(
    recording,
    uploadUrl,
    {
      headers: { 'Content-Type': 'audio/mp4' },
      httpMethod: 'PUT',
      mimeType: 'audio/mp4',
      uploadType: UploadType.BINARY_CONTENT,
    },
    'The voice recording upload timed out. Please try again.',
  );

  if (upload.status < 200 || upload.status >= 300) {
    throw new Error(
      'The voice recording could not be uploaded. Please try again.',
    );
  }
};

export const saveSamvadVoiceIntro = (
  accessToken: string,
  input: {
    voiceIntroDurationSeconds: number;
    voiceIntroUrl: string;
  },
) =>
  request<{
    approved: boolean;
    message: string;
    voiceIntroUrl: string;
  }>({
    accessToken,
    body: input,
    method: 'POST',
    path: 'hosts/voice-intro',
  });

export const uploadSamvadKycDocument = async (
  accessToken: string,
  image: CustomerOnboardingImageDraft,
) => {
  const { File, UploadType } = await getNativeFileSystem();
  const document = new File(image.localUri);

  if (!document.exists || document.size === 0) {
    throw new Error(
      'The selected identity document could not be read. Choose it again.',
    );
  }

  const upload = await uploadLocalFile(
    document,
    endpoint('hosts/application/id-document'),
    {
      fieldName: 'document',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      httpMethod: 'POST',
      mimeType: kycDocumentContentType(document, image.sourceName),
      parameters: { consent: 'true' },
      uploadType: UploadType.MULTIPART,
    },
    'The identity document upload timed out. Please try again.',
  );
  const payload = parseUploadPayload(upload);

  if (upload.status < 200 || upload.status >= 300) {
    throw new SamvadApiError(
      messageFromPayload(
        payload,
        'The identity document could not be uploaded.',
      ),
      upload.status,
    );
  }

  return payload as { uploaded: boolean };
};

export const submitSamvadHostApplication = (
  accessToken: string,
  input: {
    categories: string[];
    idType: string;
    languages: string[];
    voiceIntroDurationSeconds: number;
    voiceIntroUrl: string;
  },
) =>
  request<SamvadHostApplicationSubmission>({
    accessToken,
    body: input,
    method: 'POST',
    path: 'hosts/application/submit',
  });

export const getSamvadHostApplicationStatus = (
  accessToken: string,
  signal?: AbortSignal,
) =>
  request<SamvadHostApplicationStatus>({
    accessToken,
    cache: 'no-store',
    method: 'GET',
    path: 'hosts/application/status',
    signal,
  });
