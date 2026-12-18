import type { Language } from '@connecto/domain';
import type { HostAgreementIntent } from './host-agreement.api';
import type {
  CustomerGender,
  CustomerOnboardingDraft,
  CustomerOnboardingImageDraft,
  CustomerOnboardingStep,
  CustomerMatchTag,
  CustomerPermissionStatus,
  HostVoiceVerificationStatus,
} from '@/store/auth.store';

export type LanguageOption = {
  aliases: readonly string[];
  description: string;
  label: string;
  language: Language;
};

export type MatchTagOption = {
  description: string;
  label: string;
  value: CustomerMatchTag;
};

export type OnboardingPermissionKind =
  'camera' | 'location' | 'microphone' | 'notifications';

export type OnboardingPermissionRequirement = {
  body: string;
  callout: string;
  kind: OnboardingPermissionKind;
  requestDuringOnboarding: boolean;
  title: string;
};

type CustomerOnboardingProfileResult = {
  dateOfBirthInput: string;
  displayName: string;
  gender: CustomerGender;
  profileImage: CustomerOnboardingImageDraft | null;
};

type CustomerOnboardingLanguageResult = {
  primaryLanguage: Language;
  secondaryLanguage: Language | null;
};

export type CustomerOnboardingNotificationPermissionResult = {
  requestedAtIso: string;
  status: Exclude<CustomerPermissionStatus, 'unknown'>;
};

export type CustomerOnboardingDevicePermissionResult =
  CustomerOnboardingNotificationPermissionResult;

export type CustomerOnboardingLocationPermissionResult = {
  accuracyMeters: number | null;
  latitude: number | null;
  longitude: number | null;
  placeLabel: string | null;
  requestedAtIso: string;
  status: Exclude<CustomerPermissionStatus, 'unknown'>;
};

type HostVoiceVerificationResult = {
  recordingUri: string;
  status: Extract<HostVoiceVerificationStatus, 'pending' | 'verified'>;
  submittedAtIso: string;
  voiceIntroDurationSeconds: number;
  voiceIntroUrl: string;
};

type HostVoiceVerificationApprovalResult = {
  rejectionReason: string | null;
  reviewedAtIso: string | null;
  status: 'approved' | 'pending' | 'rejected';
};

type HostAgreementSubmissionResult = {
  acceptedAtIso: string;
};

type HostApplicationSubmissionResult = {
  submittedAtIso: string;
};

type HostKycDocumentSubmissionResult = {
  submittedAtIso: string;
};

export interface CustomerOnboardingAdapter {
  getHostApplicationReview(input: {
    submittedAtIso: string;
  }): Promise<HostVoiceVerificationApprovalResult>;
  listLanguages(): Promise<LanguageOption[]>;
  listPermissionRequirements(): Promise<OnboardingPermissionRequirement[]>;
  requestCameraPermission(): Promise<CustomerOnboardingDevicePermissionResult>;
  requestLocationPermission(): Promise<CustomerOnboardingLocationPermissionResult>;
  requestMicrophonePermission(): Promise<CustomerOnboardingDevicePermissionResult>;
  requestNotificationPermission(): Promise<CustomerOnboardingNotificationPermissionResult>;
  submitHostAgreement(input: {
    accepted: boolean;
    intent?: HostAgreementIntent;
    signal?: AbortSignal;
  }): Promise<HostAgreementSubmissionResult>;
  submitHostApplication(input: {
    categories: string[];
    documentType: string;
    languages: string[];
    voiceIntroDurationSeconds: number;
    voiceIntroUrl: string;
  }): Promise<HostApplicationSubmissionResult>;
  submitHostKycDocument(input: {
    document: CustomerOnboardingImageDraft;
  }): Promise<HostKycDocumentSubmissionResult>;
  submitHostVoiceVerification(input: {
    durationSeconds: number;
    recordingUri: string;
    sentence: string;
  }): Promise<HostVoiceVerificationResult>;
  saveLanguages(input: {
    primaryLanguage: Language;
    secondaryLanguage: Language | null;
  }): Promise<CustomerOnboardingLanguageResult>;
  saveProfile(input: {
    dateOfBirthInput: string;
    displayName: string;
    gender: CustomerGender;
    profileImage: CustomerOnboardingImageDraft | null;
  }): Promise<CustomerOnboardingProfileResult>;
  selectProfileImage(): Promise<CustomerOnboardingImageDraft | null>;
  updateProfileImageCrop(input: {
    image: CustomerOnboardingImageDraft;
  }): Promise<CustomerOnboardingImageDraft | null>;
}

export const customerOnboardingLanguageOptions = [
  {
    aliases: ['eng', 'global', 'support'],
    description: 'Best for broad host discovery and support follow-up.',
    label: 'English (India and global support)',
    language: 'English',
  },
  {
    aliases: ['bangla', 'bengali', 'kolkata'],
    description: 'Good for Bangla-speaking hosts and support.',
    label: 'Bangla (Bengali conversations)',
    language: 'Bangla',
  },
  {
    aliases: ['hin', 'north india', 'hindi'],
    description: 'Useful for wider India-language matching.',
    label: 'Hindi (wider India matching)',
    language: 'Hindi',
  },
  {
    aliases: ['telugu', 'andhra', 'tel'],
    description: 'Recommended for Telugu-first host discovery.',
    label: 'Telugu (Andhra Pradesh and Telangana)',
    language: 'Telugu',
  },
  {
    aliases: ['tamil', 'tn', 'tam'],
    description: 'Good for Tamil-speaking hosts and support.',
    label: 'Tamil (Tamil Nadu and diaspora support)',
    language: 'Tamil',
  },
  {
    aliases: ['kannada', 'ka', 'bengaluru'],
    description: 'Balances host discovery across Karnataka cities.',
    label: 'Kannada (Karnataka local conversations)',
    language: 'Kannada',
  },
  {
    aliases: ['punjabi', 'punjab', 'panjabi'],
    description: 'Useful for Punjabi-speaking hosts and support.',
    label: 'Punjabi (Punjab conversations)',
    language: 'Punjabi',
  },
  {
    aliases: ['odia', 'odisha', 'oriya'],
    description: 'Good for Odia-speaking hosts and support.',
    label: 'Odia (Odisha conversations)',
    language: 'Odia',
  },
  {
    aliases: ['gujarati', 'gujarat', 'guj'],
    description: 'Useful for Gujarati-speaking hosts and support.',
    label: 'Gujarati (Gujarat conversations)',
    language: 'Gujarati',
  },
  {
    aliases: ['malayalam', 'kerala', 'mal'],
    description: 'Useful for Malayalam-speaking support and hosts.',
    label: 'Malayalam (Kerala and long-form support)',
    language: 'Malayalam',
  },
] as const satisfies readonly LanguageOption[];

export const customerOnboardingMatchTagOptions = [
  {
    description: 'Easy everyday conversations and new social connections.',
    label: 'Friendship',
    value: 'friendship',
  },
  {
    description: 'Warm conversations about attraction, dating, and feelings.',
    label: 'Love',
    value: 'love',
  },
  {
    description:
      'Marriage-focused conversations, compatibility, and next steps.',
    label: 'Marriage',
    value: 'marriage',
  },
  {
    description: 'Light, casual chats when the goal is simply to pass time.',
    label: 'Time pass',
    value: 'time-pass',
  },
  {
    description: 'Relationship questions, clarity, and communication advice.',
    label: 'Relationship',
    value: 'relationship',
  },
  {
    description: 'A calmer listener for mood, loneliness, or personal stress.',
    label: 'Emotional support',
    value: 'emotional-support',
  },
  {
    description: 'Practical suggestions before making a personal decision.',
    label: 'Advice',
    value: 'advice',
  },
  {
    description:
      'Playful conversations, jokes, and low-pressure entertainment.',
    label: 'Fun talk',
    value: 'fun-talk',
  },
] as const satisfies readonly MatchTagOption[];

const customerMatchTagLabelByValue = new Map<CustomerMatchTag, string>(
  customerOnboardingMatchTagOptions.map((option) => [
    option.value,
    option.label,
  ]),
);

const normalizeSentenceValue = (value: string) =>
  value.trim().replace(/\s+/g, ' ');

const formatNaturalList = (values: readonly string[]) => {
  if (values.length === 0) {
    return '';
  }

  if (values.length === 1) {
    return values[0] ?? '';
  }

  if (values.length === 2) {
    return `${values[0] ?? ''} and ${values[1] ?? ''}`;
  }

  const last = values[values.length - 1] ?? '';

  return `${values.slice(0, -1).join(', ')}, and ${last}`;
};

export const getCustomerMatchTagLabel = (tag: CustomerMatchTag) =>
  customerMatchTagLabelByValue.get(tag) ?? tag;

export const formatCustomerMatchTags = (tags: readonly CustomerMatchTag[]) => {
  const labels = tags.map(getCustomerMatchTagLabel);

  return labels.length === 0
    ? 'general conversation'
    : formatNaturalList(labels);
};

export const customerOnboardingPermissionRequirements = [
  {
    body: 'Microphone access lets your voice connect during calls.',
    callout: 'Allow now or we will ask again before your first voice call.',
    kind: 'microphone',
    requestDuringOnboarding: true,
    title: 'Microphone',
  },
  {
    body: 'Camera access is needed when you switch from voice to video.',
    callout: 'Allow now or we will ask again before your first video call.',
    kind: 'camera',
    requestDuringOnboarding: true,
    title: 'Camera',
  },
  {
    body: 'Location lets Connecto detect your city or region from this phone for safer matching.',
    callout:
      'Allow once so users and hosts do not need to type a place manually.',
    kind: 'location',
    requestDuringOnboarding: true,
    title: 'Location',
  },
  {
    body: 'Notifications help with OTP reminders, call invitations, wallet updates, and support replies.',
    callout: 'You can allow now or continue without it.',
    kind: 'notifications',
    requestDuringOnboarding: true,
    title: 'Notifications',
  },
] as const satisfies readonly OnboardingPermissionRequirement[];

export const calculateAgeFromDateOfBirthInput = (
  value: string,
  referenceDate: Date = new Date(),
) => {
  const parsed = parseDateOfBirthInput(value);

  if (parsed === null) {
    return null;
  }

  let age = referenceDate.getUTCFullYear() - parsed.year;
  const referenceMonth = referenceDate.getUTCMonth() + 1;
  const referenceDay = referenceDate.getUTCDate();

  if (
    referenceMonth < parsed.month ||
    (referenceMonth === parsed.month && referenceDay < parsed.day)
  ) {
    age -= 1;
  }

  return age >= 0 ? age : null;
};

export const buildHostVoiceVerificationSentence = (
  draft: Pick<
    CustomerOnboardingDraft,
    | 'dateOfBirthInput'
    | 'displayName'
    | 'location'
    | 'matchTags'
    | 'primaryLanguage'
    | 'secondaryLanguage'
  >,
  referenceDate: Date = new Date(),
) => {
  const name = normalizeSentenceValue(draft.displayName) || 'Connecto host';
  const age = calculateAgeFromDateOfBirthInput(
    draft.dateOfBirthInput,
    referenceDate,
  );
  const tags = formatCustomerMatchTags(draft.matchTags);
  const languageLabels =
    draft.primaryLanguage === null
      ? ['my selected language']
      : buildCustomerPreferredLanguages(
          draft.primaryLanguage,
          draft.secondaryLanguage,
        );
  const ageText =
    age === null ? 'at least 18 years old' : `${String(age)} years old`;
  const placeText =
    draft.location.placeLabel ??
    (draft.location.latitude === null || draft.location.longitude === null
      ? 'the location I allow Connecto to detect'
      : 'my phone-detected location');

  return `Hello Connecto, my name is ${name}. I am ${ageText} from ${placeText}. I am new to Connecto. My tags are ${tags}. I can host in ${formatNaturalList(languageLabels)} and will keep every call respectful, safe, and genuine.`;
};

type ParsedDateParts = {
  day: number;
  month: number;
  year: number;
};

const parseDateOfBirthInput = (value: string): ParsedDateParts | null => {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());

  if (match === null) {
    return null;
  }

  const day = Number.parseInt(match[1] ?? '', 10);
  const month = Number.parseInt(match[2] ?? '', 10);
  const year = Number.parseInt(match[3] ?? '', 10);

  if (
    !Number.isFinite(day) ||
    !Number.isFinite(month) ||
    !Number.isFinite(year)
  ) {
    return null;
  }

  const candidate = new Date(Date.UTC(year, month - 1, day));

  if (
    candidate.getUTCFullYear() !== year ||
    candidate.getUTCMonth() !== month - 1 ||
    candidate.getUTCDate() !== day
  ) {
    return null;
  }

  return { day, month, year };
};

export const dateOfBirthInputToIsoDate = (value: string) => {
  const parsed = parseDateOfBirthInput(value);

  if (parsed === null) {
    return null;
  }

  return `${String(parsed.year).padStart(4, '0')}-${String(parsed.month).padStart(2, '0')}-${String(parsed.day).padStart(2, '0')}`;
};

export const validateDateOfBirthInput = (
  value: string,
  referenceDate: Date = new Date(),
) => {
  const parsed = parseDateOfBirthInput(value);

  if (parsed === null) {
    return 'Use the date format DD/MM/YYYY.';
  }

  const candidate = new Date(
    Date.UTC(parsed.year, parsed.month - 1, parsed.day),
  );

  if (candidate.getTime() > referenceDate.getTime()) {
    return 'Date of birth cannot be in the future.';
  }

  if ((calculateAgeFromDateOfBirthInput(value, referenceDate) ?? 0) < 18) {
    return 'You must be at least 18 years old.';
  }

  return null;
};

const validateDisplayName = (value: string) => {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return 'Enter the name you want hosts and support to use.';
  }

  if (trimmed.length < 2) {
    return 'Use at least 2 characters.';
  }

  return null;
};

export const validateCustomerOnboardingProfileDraft = (
  draft: Pick<
    CustomerOnboardingDraft,
    'dateOfBirthInput' | 'displayName' | 'gender'
  >,
  referenceDate: Date = new Date(),
) => ({
  dateOfBirthInput: validateDateOfBirthInput(
    draft.dateOfBirthInput,
    referenceDate,
  ),
  displayName: validateDisplayName(draft.displayName),
  gender: draft.gender === null ? 'Choose a gender option.' : null,
});

const isCustomerOnboardingProfileComplete = (
  draft: Pick<
    CustomerOnboardingDraft,
    'dateOfBirthInput' | 'displayName' | 'gender'
  >,
  referenceDate: Date = new Date(),
) => {
  const validation = validateCustomerOnboardingProfileDraft(
    draft,
    referenceDate,
  );

  return Object.values(validation).every((value) => value === null);
};

const isCustomerOnboardingLanguageComplete = (
  draft: Pick<CustomerOnboardingDraft, 'primaryLanguage'>,
) => draft.primaryLanguage !== null;

const isCustomerOnboardingMatchTagsComplete = (
  draft: Pick<CustomerOnboardingDraft, 'matchTags'>,
) => draft.matchTags.length > 0;

export const isHostApplicantDraft = (
  draft: Pick<CustomerOnboardingDraft, 'gender'>,
) => draft.gender === 'woman';

export const customerOnboardingStepsForDraft = (
  draft: Pick<CustomerOnboardingDraft, 'gender'>,
) =>
  isHostApplicantDraft(draft)
    ? ([
        'profile',
        'language',
        'matchTags',
        'permissions',
        'voiceVerification',
        'hostAgreement',
        'kycVerification',
        'hostApproval',
      ] as const satisfies readonly CustomerOnboardingStep[])
    : ([
        'profile',
        'language',
        'matchTags',
        'permissions',
      ] as const satisfies readonly CustomerOnboardingStep[]);

const isHostVoiceVerificationSubmitted = (
  draft: Pick<
    CustomerOnboardingDraft,
    | 'hostVoiceVerificationRecordingUri'
    | 'hostVoiceVerificationStatus'
    | 'hostVoiceVerificationSubmittedAtIso'
  >,
) =>
  draft.hostVoiceVerificationRecordingUri !== null &&
  draft.hostVoiceVerificationSubmittedAtIso !== null &&
  (draft.hostVoiceVerificationStatus === 'pending' ||
    draft.hostVoiceVerificationStatus === 'verified');

export const resolveCustomerOnboardingStep = (
  draft: CustomerOnboardingDraft,
  referenceDate: Date = new Date(),
): CustomerOnboardingStep => {
  if (
    draft.gender === 'woman' &&
    draft.currentStep === 'hostApproval' &&
    draft.hostApplicationSubmittedAtIso !== null
  ) {
    return 'hostApproval';
  }
  if (!isCustomerOnboardingProfileComplete(draft, referenceDate)) {
    return 'profile';
  }

  if (draft.currentStep === 'profile') {
    return 'profile';
  }

  if (!isCustomerOnboardingLanguageComplete(draft)) {
    return 'language';
  }

  if (draft.currentStep === 'language') {
    return 'language';
  }

  if (!isCustomerOnboardingMatchTagsComplete(draft)) {
    return 'matchTags';
  }

  if (draft.currentStep === 'matchTags') {
    return 'matchTags';
  }

  if (!isHostApplicantDraft(draft)) {
    return 'permissions';
  }

  if (draft.currentStep === 'permissions') {
    return 'permissions';
  }

  if (
    draft.currentStep === 'voiceVerification' ||
    !isHostVoiceVerificationSubmitted(draft)
  ) {
    return 'voiceVerification';
  }

  if (
    draft.currentStep === 'hostAgreement' ||
    draft.hostAgreementAcceptedAtIso === null
  ) {
    return 'hostAgreement';
  }

  if (
    draft.currentStep === 'kycVerification' ||
    draft.hostKycSubmittedAtIso === null ||
    draft.hostApplicationSubmittedAtIso === null
  ) {
    return 'kycVerification';
  }

  return 'hostApproval';
};

export const filterCustomerOnboardingLanguages = (
  options: readonly LanguageOption[],
  query: string,
) => {
  const normalizedQuery = query.trim().toLowerCase();

  if (normalizedQuery.length === 0) {
    return [...options];
  }

  return options.filter((option) => {
    const haystacks = [option.label, option.description, ...option.aliases];

    return haystacks.some((value) =>
      value.toLowerCase().includes(normalizedQuery),
    );
  });
};

export const buildCustomerPreferredLanguages = (
  primaryLanguage: Language,
  secondaryLanguage: Language | null,
) =>
  secondaryLanguage === null || secondaryLanguage === primaryLanguage
    ? [primaryLanguage]
    : [primaryLanguage, secondaryLanguage];
