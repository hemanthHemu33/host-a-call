import { useAuthStore } from '@/store/auth.store';
import {
  assertSamvadSessionVersion,
  getSamvadSessionVersion,
  withSamvadTokenRefresh,
} from './samvad-session.storage';

export type ProfileSessionOwner = {
  userId: string;
  role: 'customer' | 'host';
  version: number;
};
export type ProfileOperation<T> = (
  token: string,
  signal: AbortSignal,
) => Promise<T>;
export const profileRequestCancelled = () =>
  Object.assign(
    new Error('The profile session changed or the request was cancelled.'),
    { name: 'AbortError' },
  );
export const isProfileMutationCancelled = (error: unknown) =>
  error instanceof Error && error.name === 'AbortError';

export function assertProfileOwner(owner: ProfileSessionOwner) {
  assertSamvadSessionVersion(owner.version);
  const current = useAuthStore.getState();
  if (
    !owner.userId ||
    current.sessionId !== owner.userId ||
    current.role !== owner.role
  )
    throw profileRequestCancelled();
}

export async function requestProfileWithSession<T>(
  owner: ProfileSessionOwner,
  operation: ProfileOperation<T>,
  signal?: AbortSignal,
  timeoutMessage = 'The profile request timed out. Check your connection and try again.',
): Promise<T> {
  assertProfileOwner(owner);
  if (signal?.aborted) throw profileRequestCancelled();
  const controller = new AbortController();
  const abort = () => {
    controller.abort();
  };
  let timedOut = false;
  const timeoutError = () => new Error(timeoutMessage);
  let rejectAborted!: (error: Error) => void;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectAborted = reject;
  });
  const onAbort = () => {
    rejectAborted(timedOut ? timeoutError() : profileRequestCancelled());
  };
  controller.signal.addEventListener('abort', onAbort, { once: true });
  signal?.addEventListener('abort', abort, { once: true });
  const deadline = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 15_000);
  try {
    const { result } = await Promise.race([
      withSamvadTokenRefresh(
        (token) => operation(token, controller.signal),
        controller.signal,
        owner.version,
      ),
      aborted,
    ]);
    assertProfileOwner(owner);
    if (controller.signal.aborted)
      throw timedOut ? timeoutError() : profileRequestCancelled();
    return result;
  } catch (error) {
    assertProfileOwner(owner);
    if (timedOut) throw timeoutError();
    throw error;
  } finally {
    clearTimeout(deadline);
    signal?.removeEventListener('abort', abort);
    controller.signal.removeEventListener('abort', onAbort);
  }
}

export function requestProfileForAccount<T>(
  userId: string | null,
  role: ProfileSessionOwner['role'],
  operation: ProfileOperation<T>,
  signal?: AbortSignal,
  timeoutMessage?: string,
) {
  if (!userId) return Promise.reject<T>(profileRequestCancelled());
  return requestProfileWithSession(
    { userId, role, version: getSamvadSessionVersion() },
    operation,
    signal,
    timeoutMessage,
  );
}
