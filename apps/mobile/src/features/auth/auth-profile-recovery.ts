import { languageSchema } from '@connecto/domain';

import type {
  AgeGateStatus,
  CustomerOnboardingDraft,
} from '@/store/auth.store';
import {
  calculateAgeFromDateOfBirthInput,
  customerOnboardingMatchTagOptions,
  dateOfBirthInputToIsoDate,
} from '../customer-onboarding/customer-onboarding.models';

const restoredDateOfBirthInput = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/.exec(value);
  if (match === null) return null;
  const input = `${match[3]}/${match[2]}/${match[1]}`;
  return dateOfBirthInputToIsoDate(input) === value.slice(0, 10) ? input : null;
};

export const restoredAgeGateStatus = (
  profile: Record<string, unknown> | null,
  referenceDate = new Date(),
): AgeGateStatus => {
  const input = restoredDateOfBirthInput(profile?.dateOfBirth);
  const age =
    input === null
      ? null
      : calculateAgeFromDateOfBirthInput(input, referenceDate);
  if (age === null || age < 0) return 'unknown';
  return age >= 18 ? 'confirmed' : 'underage-blocked';
};

export const recoverHostOnboardingProfile = (
  draft: CustomerOnboardingDraft,
  profile: Record<string, unknown> | null,
): CustomerOnboardingDraft => {
  if (profile === null) return { ...draft, gender: 'woman' };
  const languages = Array.isArray(profile.languages)
    ? [
        ...new Set(
          profile.languages.flatMap((value: unknown) => {
            const parsed = languageSchema.safeParse(value);
            return parsed.success ? [parsed.data] : [];
          }),
        ),
      ]
    : null;
  const matchTags = Array.isArray(profile.categories)
    ? customerOnboardingMatchTagOptions
        .filter((option) =>
          (profile.categories as unknown[]).some(
            (value) =>
              typeof value === 'string' &&
              [option.label.toLowerCase(), option.value].includes(
                value.trim().toLowerCase(),
              ),
          ),
        )
        .map((option) => option.value)
    : null;
  return {
    ...draft,
    gender: 'woman',
    dateOfBirthInput:
      restoredDateOfBirthInput(profile.dateOfBirth) ?? draft.dateOfBirthInput,
    displayName:
      typeof profile.displayName === 'string'
        ? profile.displayName
        : draft.displayName,
    ...(languages !== null && {
      primaryLanguage: languages[0] ?? null,
      secondaryLanguage: languages[1] ?? null,
    }),
    ...(matchTags !== null && { matchTags }),
    ...(typeof profile.avatarUrl === 'string' &&
      profile.avatarUrl.length > 0 && {
        profileImage: {
          cropLabel: 'Original',
          localUri: profile.avatarUrl,
          previewUri: profile.avatarUrl,
          sourceName: 'Saved avatar',
        },
      }),
  };
};
