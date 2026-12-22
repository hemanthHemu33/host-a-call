import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  defaultReferralUiState,
  referralUiStateSchema,
  type ReferralUiState,
} from './referral.models';

const referralUiStorageKey = 'connecto.referrals.ui-state.v1';

type AsyncStorageLike = {
  getItem: (key: string) => Promise<string | null>;
  removeItem: (key: string) => Promise<void>;
  setItem: (key: string, value: string) => Promise<void>;
};

const storage: AsyncStorageLike = AsyncStorage;

let cachedReferralUiState: { key: string; state: ReferralUiState } | null =
  null;
let writes: Promise<unknown> = Promise.resolve();
const keyFor = (owner?: string) => {
  if (owner === undefined) return referralUiStorageKey;
  if (!/^[a-f\d]{24}$/.test(owner))
    throw new Error('Invalid referral account.');
  return `connecto.referrals.ui-state.v2:${owner}`;
};

export const loadReferralUiState = async (owner?: string) => {
  const key = keyFor(owner);
  if (cachedReferralUiState?.key === key) {
    return cachedReferralUiState.state;
  }

  const raw = await storage.getItem(key);

  if (raw === null) {
    cachedReferralUiState = { key, state: defaultReferralUiState };
    return cachedReferralUiState.state;
  }

  try {
    const parsed = referralUiStateSchema.parse(JSON.parse(raw) as unknown);
    cachedReferralUiState = { key, state: parsed };
    return parsed;
  } catch {
    await storage.removeItem(key);
    cachedReferralUiState = { key, state: defaultReferralUiState };
    return cachedReferralUiState.state;
  }
};

const persistReferralUiState = async (
  state: ReferralUiState,
  owner?: string,
) => {
  const key = keyFor(owner);
  const parsed = referralUiStateSchema.parse(state);
  await storage.setItem(key, JSON.stringify(parsed));
  cachedReferralUiState = { key, state: parsed };
  return parsed;
};

export const markReferralCelebrationSeen = (
  referralId: string,
  owner?: string,
) => {
  const work = writes.then(async () => {
    const current = await loadReferralUiState(owner);
    if (current.celebratedRewardIds.includes(referralId)) {
      return current;
    }

    return persistReferralUiState(
      {
        celebratedRewardIds: [...current.celebratedRewardIds, referralId],
      },
      owner,
    );
  });
  writes = work.catch(() => undefined);
  return work;
};

export const resetReferralUiStateCache = () => {
  cachedReferralUiState = null;
};
