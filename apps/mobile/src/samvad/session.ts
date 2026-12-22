import {
  assertSamvadSessionVersion,
  clearSamvadTokens,
  getSamvadSessionVersion,
  isSamvadSessionTokensCurrent,
  loadSamvadTokens,
  refreshSamvadSessionTokens,
  saveSamvadTokens,
} from '@/features/auth/samvad-session.storage';

import { useSamvadAuthStore } from './auth-state';
import {
  isAccountStateError,
  isUnauthorized,
  samvadApi,
  SamvadApiError,
  type SamvadTokens,
} from './api';

export { clearSamvadTokens, loadSamvadTokens, saveSamvadTokens };

export const withSamvadTokenRefresh = async <T>(
  tokens: SamvadTokens,
  request: (accessToken: string) => Promise<T>,
) => {
  const version = getSamvadSessionVersion();
  const current = await loadSamvadTokens();
  assertSamvadSessionVersion(version);
  if (current === null)
    throw new SamvadApiError(
      'Your sign-in session expired. Please sign in again.',
      401,
    );
  if (!isSamvadSessionTokensCurrent(tokens)) {
    const error = new Error('The sign-in session changed. Please try again.');
    error.name = 'AbortError';
    throw error;
  }
  try {
    const result = await request(current.accessToken);
    const latest = await loadSamvadTokens();
    assertSamvadSessionVersion(version);
    return { result, tokens: latest ?? current };
  } catch (caught: unknown) {
    assertSamvadSessionVersion(version);
    if (isAccountStateError(caught)) {
      if (!(await clearSamvadTokens(version)))
        assertSamvadSessionVersion(version);
      useSamvadAuthStore.setState({
        accountState: caught.accountState,
        session: null,
      });
      throw caught;
    }
    if (!isUnauthorized(caught)) {
      throw caught;
    }

    let refreshedTokens: SamvadTokens;

    try {
      refreshedTokens = await refreshSamvadSessionTokens(
        current,
        version,
        undefined,
        samvadApi.refresh,
      );
    } catch (refreshError: unknown) {
      assertSamvadSessionVersion(version);
      if (isAccountStateError(refreshError)) {
        if (!(await clearSamvadTokens(version)))
          assertSamvadSessionVersion(version);
        useSamvadAuthStore.setState({
          accountState: refreshError.accountState,
          session: null,
        });
      } else if (isUnauthorized(refreshError)) {
        if (!(await clearSamvadTokens(version)))
          assertSamvadSessionVersion(version);
      }
      throw refreshError;
    }

    const result = await request(refreshedTokens.accessToken);
    const latest = await loadSamvadTokens();
    assertSamvadSessionVersion(version);
    return {
      result,
      tokens: latest ?? refreshedTokens,
    };
  }
};
