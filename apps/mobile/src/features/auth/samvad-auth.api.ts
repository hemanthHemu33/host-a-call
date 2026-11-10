import { mobileRuntimeConfig } from '@/config/runtime';
import type { CustomerOnboardingImageDraft } from '@/store/auth.store';
import type { File, UploadOptions, UploadResult } from 'expo-file-system';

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
  status: 'APPROVED' | 'DRAFT' | 'REJECTED' | 'UNDER_REVIEW';
  updatedAt: string | null;
};

export type SamvadOtpReservation = {
  provider: 'firebase-client';
  remainingResends: number;
  requestId: string;
  resendAfterSeconds: number;
  success: true;
};

export class SamvadApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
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

const request = async <T>(input: {
  accessToken?: string;
  body?: Record<string, unknown>;
  cache?: RequestCache;
  method: 'GET' | 'PATCH' | 'POST';
  path: string;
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
  });
  const payload = await readPayload(response);

  if (!response.ok) {
    throw new SamvadApiError(
      messageFromPayload(payload, 'The request could not be completed.'),
      response.status,
    );
  }

  return payload as T;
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

export const requestSamvadPhoneOtp = (phoneNumber: string) =>
  request<SamvadOtpReservation>({
    body: { phoneNumber },
    method: 'POST',
    path: 'auth/otp/send',
  });

export const verifyFirebasePhoneIdentity = (input: {
  deviceFingerprint: string;
  fcmToken?: string;
  idToken: string;
  phoneNumber: string;
}) =>
  request<SamvadAuthResponse>({
    body: input,
    method: 'POST',
    path: 'auth/otp/verify',
  });

export const registerSamvadCaller = (
  accessToken: string,
  input: {
    conversationIntents: string[];
    displayName: string;
    preferredLanguages: string[];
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
    categories: string[];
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

export const refreshSamvadTokens = (refreshToken: string) =>
  request<SamvadTokens>({
    body: { refreshToken },
    method: 'POST',
    path: 'auth/refresh-token',
  });

export const getSamvadProfile = (accessToken: string) =>
  request<{ profile: Record<string, unknown> | null; user: SamvadUser }>({
    accessToken,
    method: 'GET',
    path: 'auth/me',
  });

export const registerSamvadDeviceToken = (
  accessToken: string,
  token: string,
) =>
  request<{ registered: boolean }>({
    accessToken,
    body: { token },
    method: 'POST',
    path: 'auth/device-token',
  });

export const registerSamvadDevice = (
  accessToken: string,
  input: { deviceFingerprint: string; fcmToken?: string },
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

export const logoutSamvadSession = (accessToken: string) =>
  request<{ success: boolean }>({
    accessToken,
    method: 'POST',
    path: 'auth/logout',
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

export const createSamvadVoiceUpload = (accessToken: string) =>
  request<SamvadUploadTarget>({
    accessToken,
    body: {
      contentType: 'audio/mp4',
      prefix: 'voice-intro',
    },
    method: 'POST',
    path: 'storage/presigned-upload-url',
  });

export const uploadSamvadVoiceRecording = async (
  recordingUri: string,
  uploadUrl: string,
) => {
  const { File, UploadType } = await getNativeFileSystem();
  const recording = new File(recordingUri);

  if (!recording.exists || recording.size === 0) {
    throw new Error(
      'The saved voice recording could not be read. Record it again.',
    );
  }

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
      messageFromPayload(payload, 'The identity document could not be uploaded.'),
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
    safetyGuidelinesAcknowledged: boolean;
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

export const getSamvadHostApplicationStatus = (accessToken: string) =>
  request<SamvadHostApplicationStatus>({
    accessToken,
    cache: 'no-store',
    method: 'GET',
    path: 'hosts/application/status',
  });
