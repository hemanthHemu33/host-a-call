import { secureStorage } from '@/platform/secure-storage';

import {
  isSamvadUnauthorized,
  refreshSamvadTokens,
  type SamvadTokens,
} from './samvad-auth.api';

const samvadTokensStorageKey = 'connecto.samvad.tokens';

let cachedTokens: SamvadTokens | null = null;

const isSamvadTokens = (value: unknown): value is SamvadTokens => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Partial<SamvadTokens>;
  return (
    typeof candidate.accessToken === 'string' &&
    candidate.accessToken.length > 0 &&
    typeof candidate.refreshToken === 'string' &&
    candidate.refreshToken.length > 0 &&
    candidate.tokenType === 'Bearer'
  );
};

export const loadSamvadTokens = async (): Promise<SamvadTokens | null> => {
  if (cachedTokens !== null) {
    return cachedTokens;
  }

  const raw = await secureStorage.getItemAsync(samvadTokensStorageKey);

  if (raw === null) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as unknown;

    if (!isSamvadTokens(parsed)) {
      throw new Error('Stored Samvad tokens are invalid.');
    }

    cachedTokens = parsed;
    return cachedTokens;
  } catch {
    await secureStorage.deleteItemAsync(samvadTokensStorageKey);
    return null;
  }
};

export const saveSamvadTokens = async (tokens: SamvadTokens) => {
  cachedTokens = tokens;
  await secureStorage.setItemAsync(
    samvadTokensStorageKey,
    JSON.stringify(tokens),
  );
  return tokens;
};

export const clearSamvadTokens = async () => {
  cachedTokens = null;
  await secureStorage.deleteItemAsync(samvadTokensStorageKey);
};

export const withSamvadTokenRefresh = async <T>(
  operation: (accessToken: string) => Promise<T>,
) => {
  let tokens = await loadSamvadTokens();

  if (tokens === null) {
    throw new Error('Your sign-in session expired. Please sign in again.');
  }

  try {
    return { result: await operation(tokens.accessToken), tokens };
  } catch (error: unknown) {
    if (!isSamvadUnauthorized(error)) {
      throw error;
    }

    tokens = await refreshSamvadTokens(tokens.refreshToken);
    await saveSamvadTokens(tokens);
    return { result: await operation(tokens.accessToken), tokens };
  }
};
