import type { Language } from '@connecto/domain';
import { mobileRuntimeConfig } from '@/config/runtime';
import { getAuthSnapshot } from '@/store/auth.store';
import { acceptHostAgreement, getHostAgreement } from './host-agreement.api';
import { Platform } from 'react-native';
import { registerNotificationDevice } from '@/features/notifications/notifications.api';

import type {
  CustomerGender,
  CustomerOnboardingImageDraft,
} from '@/store/auth.store';
import {
  getDeviceFingerprint,
  getNativeNotificationToken,
} from '@/samvad/device';

import {
  createSamvadVoiceUpload,
  getSamvadHostApplicationStatus,
  registerSamvadDeviceToken,
  saveSamvadVoiceIntro,
  submitSamvadHostApplication,
  uploadSamvadKycDocument,
  uploadSamvadVoiceRecording,
  SamvadApiError,
} from '../auth/samvad-auth.api';
import {
  assertSamvadSessionVersion,
  getSamvadSessionVersion,
  withSamvadTokenRefresh,
} from '../auth/samvad-session.storage';

import {
  customerOnboardingLanguageOptions,
  customerOnboardingPermissionRequirements,
  type CustomerOnboardingAdapter,
  type CustomerOnboardingDevicePermissionResult,
  type CustomerOnboardingLocationPermissionResult,
  type CustomerOnboardingNotificationPermissionResult,
} from './customer-onboarding.models';
import {
  requestNativeCameraPermission,
  requestNativeLocationPermission,
  requestNativeMicrophonePermission,
  requestNativeNotificationPermission,
  selectNativeOnboardingProfileImage,
  updateNativeOnboardingProfileImageCrop,
} from './customer-onboarding.native';

const validationError = (message: string) => new Error(message);

const hostKycDocumentTypeForApi: Record<string, string> = {
  aadhaar: 'AADHAAR',
  'driving-licence': 'DRIVING_LICENCE',
  pan: 'PAN',
  passport: 'PASSPORT',
};

const saveProfile = (input: {
  dateOfBirthInput: string;
  displayName: string;
  gender: CustomerGender;
  profileImage: CustomerOnboardingImageDraft | null;
}) =>
  Promise.resolve({
    dateOfBirthInput: input.dateOfBirthInput.trim(),
    displayName: input.displayName.trim(),
    gender: input.gender,
    profileImage: input.profileImage,
  });

const saveLanguages = (
  primaryLanguage: Language,
  secondaryLanguage: Language | null,
) => Promise.resolve({ primaryLanguage, secondaryLanguage });

const submitHostVoiceVerification = async (input: {
  durationSeconds: number;
  recordingUri: string;
  sentence: string;
}) => {
  if (input.recordingUri.trim().length === 0) {
    throw validationError(
      'Record your verification sentence before submitting.',
    );
  }

  if (input.sentence.trim().length === 0) {
    throw validationError('Verification sentence is missing.');
  }

  if (input.durationSeconds < 10 || input.durationSeconds > 30) {
    throw validationError(
      'Record between 10 and 30 seconds before submitting.',
    );
  }

  if (mobileRuntimeConfig.providerMode === 'mock') {
    return {
      recordingUri: input.recordingUri,
      status: 'verified' as const,
      submittedAtIso: new Date().toISOString(),
      voiceIntroDurationSeconds: input.durationSeconds,
      voiceIntroUrl: input.recordingUri,
    };
  }

  const uploadTarget = await withSamvadTokenRefresh((accessToken) =>
    createSamvadVoiceUpload(accessToken, input.recordingUri),
  );
  await uploadSamvadVoiceRecording(
    input.recordingUri,
    uploadTarget.result.uploadUrl,
  );
  const savedVoice = await withSamvadTokenRefresh((accessToken) =>
    saveSamvadVoiceIntro(accessToken, {
      voiceIntroDurationSeconds: input.durationSeconds,
      voiceIntroUrl: uploadTarget.result.publicUrl,
    }),
  );

  return {
    recordingUri: input.recordingUri,
    status: savedVoice.result.approved
      ? ('verified' as const)
      : ('pending' as const),
    submittedAtIso: new Date().toISOString(),
    voiceIntroDurationSeconds: input.durationSeconds,
    voiceIntroUrl: savedVoice.result.voiceIntroUrl,
  };
};

const getHostApplicationReview = async () => {
  if (mobileRuntimeConfig.providerMode === 'mock') {
    return {
      rejectionReason: null,
      reviewedAtIso: new Date().toISOString(),
      status: 'approved' as const,
    };
  }
  const application = await withSamvadTokenRefresh(
    getSamvadHostApplicationStatus,
  );
  const status = application.result.status;

  return {
    rejectionReason: application.result.rejectionReason,
    reviewedAtIso:
      status === 'APPROVED' || status === 'REJECTED'
        ? application.result.updatedAt
        : null,
    status:
      status === 'APPROVED'
        ? ('approved' as const)
        : status === 'REJECTED'
          ? ('rejected' as const)
          : ('pending' as const),
  };
};

const submitHostKycDocument = async (input: {
  document: CustomerOnboardingImageDraft;
}) => {
  if (mobileRuntimeConfig.providerMode === 'mock') {
    return { submittedAtIso: new Date().toISOString() };
  }
  const version = getSamvadSessionVersion();
  const userId = getAuthSnapshot().sessionId;
  if (!userId)
    throw validationError(
      'Sign in again before submitting identity verification.',
    );
  const agreement = await getHostAgreement(userId);
  assertSamvadSessionVersion(version);
  if (getAuthSnapshot().sessionId !== userId)
    throw validationError('The account changed. Please sign in again.');
  if (!agreement.receipt)
    throw new SamvadApiError(
      'Review and accept the current Host Agreement before submitting your application.',
      409,
      null,
      'HOST_AGREEMENT_REQUIRED',
    );
  const upload = await withSamvadTokenRefresh(
    (accessToken) => uploadSamvadKycDocument(accessToken, input.document),
    undefined,
    version,
  );

  if (!upload.result.uploaded) {
    throw new Error(
      'The identity document could not be uploaded. Please try again.',
    );
  }

  return { submittedAtIso: new Date().toISOString() };
};

const submitHostAgreement: CustomerOnboardingAdapter['submitHostAgreement'] =
  async (input) => {
    if (!input.accepted) {
      throw validationError('Accept the host agreement before continuing.');
    }

    if (mobileRuntimeConfig.providerMode === 'mock')
      return { acceptedAtIso: new Date().toISOString() };
    const userId = getAuthSnapshot().sessionId;
    if (!userId || !input.intent)
      throw validationError(
        'Load and review the Host Agreement before continuing.',
      );
    const receipt = await acceptHostAgreement(
      userId,
      input.intent,
      input.signal,
    );
    return { acceptedAtIso: receipt.acceptedAtIso };
  };

const submitHostApplication = async (input: {
  categories: string[];
  documentType: string;
  languages: string[];
  voiceIntroDurationSeconds: number;
  voiceIntroUrl: string;
}) => {
  if (mobileRuntimeConfig.providerMode === 'mock') {
    return { submittedAtIso: new Date().toISOString() };
  }
  await withSamvadTokenRefresh((accessToken) =>
    submitSamvadHostApplication(accessToken, {
      categories: input.categories,
      idType:
        hostKycDocumentTypeForApi[input.documentType] ?? input.documentType,
      languages: input.languages,
      voiceIntroDurationSeconds: input.voiceIntroDurationSeconds,
      voiceIntroUrl: input.voiceIntroUrl,
    }),
  );

  return { submittedAtIso: new Date().toISOString() };
};

export const customerOnboardingAdapter: CustomerOnboardingAdapter = {
  getHostApplicationReview,
  listLanguages: () => Promise.resolve([...customerOnboardingLanguageOptions]),
  listPermissionRequirements: () =>
    Promise.resolve([...customerOnboardingPermissionRequirements]),
  requestCameraPermission:
    (): Promise<CustomerOnboardingDevicePermissionResult> =>
      requestNativeCameraPermission(),
  requestLocationPermission:
    (): Promise<CustomerOnboardingLocationPermissionResult> =>
      requestNativeLocationPermission(),
  requestMicrophonePermission:
    (): Promise<CustomerOnboardingDevicePermissionResult> =>
      requestNativeMicrophonePermission(),
  requestNotificationPermission:
    async (): Promise<CustomerOnboardingNotificationPermissionResult> => {
      const result = await requestNativeNotificationPermission();

      if (result.status === 'granted') {
        const token = await getNativeNotificationToken();

        if (token !== null && mobileRuntimeConfig.providerMode !== 'mock') {
          await withSamvadTokenRefresh((accessToken) =>
            registerSamvadDeviceToken(accessToken, token),
          );
          if (Platform.OS === 'android' || Platform.OS === 'ios') {
            await registerNotificationDevice({
              installationId: await getDeviceFingerprint(),
              token,
              platform: Platform.OS,
            });
          }
        }
      }

      return result;
    },
  saveLanguages: ({ primaryLanguage, secondaryLanguage }) =>
    saveLanguages(primaryLanguage, secondaryLanguage),
  saveProfile,
  selectProfileImage: selectNativeOnboardingProfileImage,
  submitHostAgreement,
  submitHostApplication,
  submitHostKycDocument,
  submitHostVoiceVerification,
  updateProfileImageCrop: () => updateNativeOnboardingProfileImageCrop(),
};
