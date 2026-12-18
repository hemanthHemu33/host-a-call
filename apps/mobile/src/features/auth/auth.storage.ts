import { languageSchema } from '@connecto/domain';

import { secureStorage } from '@/platform/secure-storage';
import { assertOtpRequestActive } from './otp-request';
import {
  assertSamvadSessionVersion,
  getSamvadSessionVersion,
} from './samvad-session.storage';
import {
  authStoreSnapshotSchema,
  hydrateAuthStore,
  initialAuthStore,
  initialCustomerOnboardingDraft,
  type AuthStoreSnapshot,
} from '@/store/auth.store';

const authStorageKey = 'connecto.auth.snapshot';
let writes: Promise<void> = Promise.resolve();
const writeInOrder = (work: () => Promise<void>) => {
  const result = writes.then(work);
  writes = result.catch(() => undefined);
  return result;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const normalizePersistedAuthSnapshot = (input: unknown): AuthStoreSnapshot => {
  if (!isRecord(input)) {
    return authStoreSnapshotSchema.parse(input);
  }

  const next = { ...input };
  const rawOnboarding = next.customerOnboarding;

  if (isRecord(rawOnboarding) && !('currentStep' in rawOnboarding)) {
    next.customerOnboarding = {
      ...initialCustomerOnboardingDraft,
      completedAtIso:
        typeof rawOnboarding.completedAtIso === 'string'
          ? rawOnboarding.completedAtIso
          : null,
      currentStep: 'profile',
      displayName:
        typeof rawOnboarding.displayName === 'string'
          ? rawOnboarding.displayName
          : '',
      microphoneEducationSeen: rawOnboarding.microphonePermission !== undefined,
      notificationsPermission:
        rawOnboarding.notificationsPermission === 'granted' ||
        rawOnboarding.notificationsPermission === 'not-now'
          ? rawOnboarding.notificationsPermission
          : 'unknown',
      primaryLanguage: languageSchema.safeParse(rawOnboarding.preferredLanguage)
        .success
        ? rawOnboarding.preferredLanguage
        : null,
    };
  } else if (isRecord(rawOnboarding)) {
    next.customerOnboarding = {
      ...initialCustomerOnboardingDraft,
      ...rawOnboarding,
    };
  }

  return authStoreSnapshotSchema.parse(next);
};

export const loadPersistedAuthSnapshot = async (
  hydrate = true,
): Promise<AuthStoreSnapshot> => {
  await writes;
  const version = getSamvadSessionVersion();
  const raw = await secureStorage.getItemAsync(authStorageKey);
  assertSamvadSessionVersion(version);

  if (raw === null) {
    return initialAuthStore;
  }

  try {
    const parsed = normalizePersistedAuthSnapshot(JSON.parse(raw) as unknown);
    return hydrate ? hydrateAuthStore(parsed) : parsed;
  } catch {
    await writeInOrder(async () => {
      assertSamvadSessionVersion(version);
      await secureStorage.deleteItemAsync(authStorageKey);
    });
    assertSamvadSessionVersion(version);
    return initialAuthStore;
  }
};

export const persistAuthSnapshot = async (
  snapshot: AuthStoreSnapshot,
  signal?: AbortSignal,
  expectedVersion = getSamvadSessionVersion(),
) => {
  await writeInOrder(async () => {
    assertOtpRequestActive(signal);
    assertSamvadSessionVersion(expectedVersion);
    await secureStorage.setItemAsync(authStorageKey, JSON.stringify(snapshot));
    try {
      assertOtpRequestActive(signal);
      assertSamvadSessionVersion(expectedVersion);
    } catch (error) {
      // This queue still owns the value; a newer snapshot cannot have written yet.
      await secureStorage.deleteItemAsync(authStorageKey);
      throw error;
    }
  });
  return snapshot;
};

export const clearPersistedAuthSnapshot = async () => {
  await writeInOrder(() => secureStorage.deleteItemAsync(authStorageKey));
};
