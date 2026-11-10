import type { Language } from '@connecto/domain';

import type {
  CustomerGender,
  CustomerOnboardingImageDraft,
} from '@/store/auth.store';
import { getNativeNotificationToken } from '@/samvad/device';

import {
  createSamvadVoiceUpload,
  getSamvadHostApplicationStatus,
  registerSamvadDeviceToken,
  saveSamvadVoiceIntro,
  submitSamvadHostApplication,
  uploadSamvadKycDocument,
  uploadSamvadVoiceRecording,
} from '../auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '../auth/samvad-session.storage';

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

const saveProfile = async (input: {
  dateOfBirthInput: string;
  displayName: string;
  gender: CustomerGender;
  profileImage: CustomerOnboardingImageDraft | null;
}) => ({
  dateOfBirthInput: input.dateOfBirthInput.trim(),
  displayName: input.displayName.trim(),
  gender: input.gender,
  profileImage: input.profileImage,
});

const saveLanguages = async (
  primaryLanguage: Language,
  secondaryLanguage: Language | null,
) => ({ primaryLanguage, secondaryLanguage });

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

  const uploadTarget = await withSamvadTokenRefresh(createSamvadVoiceUpload);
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
  const upload = await withSamvadTokenRefresh((accessToken) =>
    uploadSamvadKycDocument(accessToken, input.document),
  );

  if (!upload.result.uploaded) {
    throw new Error(
      'The identity document could not be uploaded. Please try again.',
    );
  }

  return { submittedAtIso: new Date().toISOString() };
};

const submitHostAgreement = async (input: {
  accepted: boolean;
}) => {
  if (!input.accepted) {
    throw validationError('Accept the host agreement before continuing.');
  }

  return { acceptedAtIso: new Date().toISOString() };
};

const submitHostApplication = async (input: {
  categories: string[];
  documentType: string;
  languages: string[];
  voiceIntroDurationSeconds: number;
  voiceIntroUrl: string;
}) => {
  await withSamvadTokenRefresh((accessToken) =>
    submitSamvadHostApplication(accessToken, {
      categories: input.categories,
      idType:
        hostKycDocumentTypeForApi[input.documentType] ?? input.documentType,
      languages: input.languages,
      safetyGuidelinesAcknowledged: true,
      voiceIntroDurationSeconds: input.voiceIntroDurationSeconds,
      voiceIntroUrl: input.voiceIntroUrl,
    }),
  );

  return { submittedAtIso: new Date().toISOString() };
};

export const customerOnboardingAdapter: CustomerOnboardingAdapter = {
  getHostApplicationReview,
  listLanguages: async () => [...customerOnboardingLanguageOptions],
  listPermissionRequirements: async () => [
    ...customerOnboardingPermissionRequirements,
  ],
  requestCameraPermission:
    (): Promise<CustomerOnboardingDevicePermissionResult> =>
      requestNativeCameraPermission(),
  requestLocationPermission:
    (): Promise<CustomerOnboardingLocationPermissionResult> =>
      requestNativeLocationPermission(),
  requestMicrophonePermission:
    (): Promise<CustomerOnboardingDevicePermissionResult> =>
      requestNativeMicrophonePermission(),
  requestNotificationPermission: async (): Promise<CustomerOnboardingNotificationPermissionResult> => {
    const result = await requestNativeNotificationPermission();

    if (result.status === 'granted') {
      const token = await getNativeNotificationToken();

      if (token !== null) {
        await withSamvadTokenRefresh((accessToken) =>
          registerSamvadDeviceToken(accessToken, token),
        );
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
