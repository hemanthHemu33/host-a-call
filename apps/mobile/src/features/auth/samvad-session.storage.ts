import { secureStorage } from '@/platform/secure-storage';

import {
  isSamvadUnauthorized,
  refreshSamvadTokens,
  SamvadApiError,
  type SamvadTokens,
} from './samvad-auth.api';
import { assertOtpRequestActive } from './otp-request';

const samvadTokensStorageKey = 'connecto.samvad.tokens';

let cachedTokens: SamvadTokens | null | undefined;
let sessionVersion = 0;
let invalidatedFromVersion: number | null = null;
const invalidationListeners = new Set<() => void>();
let previousRefreshToken: string | null = null;
let pendingSessionChange: number | null = null;
let writes: Promise<void> = Promise.resolve();
let reading: { version: number; promise: Promise<SamvadTokens | null> } | null =
  null;
let refreshing: {
  version: number;
  controller: AbortController;
  promise: Promise<SamvadTokens>;
} | null = null;

const cancelled = () => {
  const error = new Error(
    'The sign-in session changed or the request was cancelled.',
  );
  error.name = 'AbortError';
  return error;
};

export const getSamvadSessionVersion = () => sessionVersion;

export const assertSamvadSessionVersion = (version: number) => {
  if (version !== sessionVersion) throw cancelled();
};

const nextSessionVersion = () => {
  sessionVersion += 1;
  invalidatedFromVersion = null;
  previousRefreshToken = null;
  reading = null;
  refreshing?.controller.abort();
  refreshing = null;
  return sessionVersion;
};

const writeInOrder = (work: () => Promise<void>) => {
  const result = writes.then(work);
  writes = result.catch(() => undefined);
  return result;
};

const isSamvadTokens = (value: unknown): value is SamvadTokens => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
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
  await writes;
  if (cachedTokens !== undefined) return cachedTokens;
  const version = sessionVersion;
  if (reading?.version === version) return reading.promise;
  const promise = (async () => {
    const raw = await secureStorage.getItemAsync(samvadTokensStorageKey);
    if (version !== sessionVersion) return loadSamvadTokens();
    let parsed: unknown = null;
    try {
      parsed = raw === null ? null : JSON.parse(raw);
    } catch {
      /* Invalid local data cannot authenticate. */
    }
    if (raw !== null && !isSamvadTokens(parsed)) {
      await writeInOrder(async () => {
        if (version === sessionVersion) {
          await secureStorage.deleteItemAsync(samvadTokensStorageKey);
          if (version === sessionVersion) cachedTokens = null;
        }
      });
      return version === sessionVersion ? null : loadSamvadTokens();
    }
    cachedTokens = isSamvadTokens(parsed) ? parsed : null;
    return cachedTokens;
  })();
  reading = { version, promise };
  try {
    return await promise;
  } finally {
    if (reading?.promise === promise) reading = null;
  }
};

export const saveSamvadTokens = async (
  tokens: SamvadTokens,
  expectedVersion?: number,
  signal?: AbortSignal,
) => {
  assertOtpRequestActive(signal);
  if (expectedVersion !== undefined)
    assertSamvadSessionVersion(expectedVersion);
  if (!isSamvadTokens(tokens))
    throw new SamvadApiError(
      'The sign-in session could not be saved. Please sign in again.',
      401,
    );
  if (cachedTokens != null && previousRefreshToken === tokens.refreshToken)
    return cachedTokens;
  if (
    cachedTokens?.accessToken === tokens.accessToken &&
    cachedTokens.refreshToken === tokens.refreshToken
  )
    return tokens;
  const version = nextSessionVersion();
  cachedTokens = null;
  pendingSessionChange = version;
  try {
    await writeInOrder(async () => {
      assertSamvadSessionVersion(version);
      assertOtpRequestActive(signal);
      await secureStorage.setItemAsync(
        samvadTokensStorageKey,
        JSON.stringify(tokens),
      );
      assertSamvadSessionVersion(version);
      assertOtpRequestActive(signal);
      cachedTokens = tokens;
    });
  } catch (error) {
    if (version === sessionVersion) await clearSamvadTokens(version);
    throw error;
  } finally {
    if (pendingSessionChange === version) pendingSessionChange = null;
  }
  assertSamvadSessionVersion(version);
  return tokens;
};

export const clearSamvadTokens = async (expectedVersion?: number) => {
  if (expectedVersion !== undefined && expectedVersion !== sessionVersion)
    return false;
  const version = nextSessionVersion();
  cachedTokens = null;
  pendingSessionChange = version;
  try {
    await writeInOrder(async () => {
      if (version === sessionVersion)
        await secureStorage.deleteItemAsync(samvadTokensStorageKey);
    });
  } finally {
    if (pendingSessionChange === version) pendingSessionChange = null;
  }
  return version === sessionVersion;
};

export const subscribeSamvadSessionInvalidation = (listener: () => void) => {
  invalidationListeners.add(listener);
  return () => {
    invalidationListeners.delete(listener);
  };
};

export const isSamvadSessionInvalidated = (version: number) =>
  invalidatedFromVersion === version &&
  cachedTokens === null &&
  pendingSessionChange === null;

export const invalidateSamvadSession = async (version: number) => {
  if (version !== sessionVersion) return false;
  try {
    return await clearSamvadTokens(version);
  } finally {
    if (
      sessionVersion === version + 1 &&
      cachedTokens === null &&
      pendingSessionChange === null
    ) {
      invalidatedFromVersion = version;
      for (const listener of invalidationListeners) listener();
    }
  }
};

export const isSamvadSessionTokensCurrent = (tokens: SamvadTokens) =>
  cachedTokens != null &&
  (cachedTokens.refreshToken === tokens.refreshToken ||
    previousRefreshToken === tokens.refreshToken);

const waitForRefresh = (
  promise: Promise<SamvadTokens>,
  signal?: AbortSignal,
) => {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject<SamvadTokens>(cancelled());
  return new Promise<SamvadTokens>((resolve, reject) => {
    const onAbort = () => {
      reject(cancelled());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    void promise.then(
      (tokens) => {
        signal.removeEventListener('abort', onAbort);
        resolve(tokens);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(
          error instanceof Error ? error : new Error('Session refresh failed.'),
        );
      },
    );
  });
};

export const refreshSamvadSessionTokens = async (
  tokens: SamvadTokens,
  version: number,
  signal?: AbortSignal,
  refresh: typeof refreshSamvadTokens = refreshSamvadTokens,
) => {
  assertSamvadSessionVersion(version);
  if (signal?.aborted) throw cancelled();
  await writes;
  assertSamvadSessionVersion(version);
  if (cachedTokens == null)
    throw new SamvadApiError(
      'Your sign-in session expired. Please sign in again.',
      401,
    );
  if (cachedTokens.refreshToken !== tokens.refreshToken) return cachedTokens;
  if (refreshing?.version !== version) {
    const controller = new AbortController();
    const promise = (async () => {
      let timedOut = false;
      const deadline = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 15_000);
      let rotated: SamvadTokens;
      try {
        rotated = await waitForRefresh(
          refresh(tokens.refreshToken, controller.signal),
          controller.signal,
        );
      } catch (error) {
        if (timedOut)
          throw new SamvadApiError(
            'The connection timed out. Please try again.',
            504,
          );
        if (isSamvadUnauthorized(error)) await invalidateSamvadSession(version);
        throw error;
      } finally {
        clearTimeout(deadline);
      }
      assertSamvadSessionVersion(version);
      if (!isSamvadTokens(rotated))
        throw new SamvadApiError(
          'The backend returned an invalid sign-in session.',
          502,
        );
      try {
        await writeInOrder(async () => {
          assertSamvadSessionVersion(version);
          await secureStorage.setItemAsync(
            samvadTokensStorageKey,
            JSON.stringify(rotated),
          );
          assertSamvadSessionVersion(version);
          previousRefreshToken = tokens.refreshToken;
          cachedTokens = rotated;
        });
      } catch (error) {
        if (version === sessionVersion) await invalidateSamvadSession(version);
        throw error;
      }
      return rotated;
    })();
    const entry = { version, controller, promise };
    refreshing = entry;
    const cleanup = () => {
      if (refreshing === entry) refreshing = null;
    };
    void promise.then(cleanup, cleanup);
  }
  const result = await waitForRefresh(refreshing.promise, signal);
  assertSamvadSessionVersion(version);
  if (signal?.aborted) throw cancelled();
  return result;
};

export const withSamvadTokenRefresh = async <T>(
  operation: (accessToken: string) => Promise<T>,
  signal?: AbortSignal,
  expectedVersion?: number,
) => {
  const version = expectedVersion ?? sessionVersion;
  const checkCurrent = () => {
    assertSamvadSessionVersion(version);
    if (signal?.aborted) throw cancelled();
  };
  checkCurrent();
  if (pendingSessionChange !== null) throw cancelled();
  let tokens = await loadSamvadTokens();
  checkCurrent();

  if (tokens === null) {
    throw new SamvadApiError(
      'Your sign-in session expired. Please sign in again.',
      401,
    );
  }

  try {
    const result = await operation(tokens.accessToken);
    checkCurrent();
    return { result, tokens: cachedTokens ?? tokens };
  } catch (error: unknown) {
    checkCurrent();
    if (!isSamvadUnauthorized(error)) {
      throw error;
    }

    tokens = await refreshSamvadSessionTokens(tokens, version, signal);
    try {
      const result = await operation(tokens.accessToken);
      checkCurrent();
      return { result, tokens: cachedTokens ?? tokens };
    } catch (retryError) {
      checkCurrent();
      if (isSamvadUnauthorized(retryError))
        await invalidateSamvadSession(version);
      throw retryError;
    }
  }
};
