import { getSamvadSessionVersion } from '@/features/auth/samvad-session.storage';
import { useAuthStore } from '@/store/auth.store';
import { setLiveHostPresence } from './voice-call.api';

let queue: Promise<void> = Promise.resolve();
let queueOwner = '';
let desiredOnline = true;
const listeners = new Set<(accountId: string) => void>();

export const subscribeHostAvailability = (
  listener: (accountId: string) => void,
) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const updateHostAvailability = (accountId: string, choice?: boolean) => {
  const version = getSamvadSessionVersion();
  const owner = `${accountId}:${String(version)}`;
  const current = () => {
    const auth = useAuthStore.getState();
    return (
      auth.sessionId === accountId &&
      auth.role === 'host' &&
      getSamvadSessionVersion() === version
    );
  };
  if (!current()) return Promise.reject(new Error('The host session changed.'));
  if (queueOwner !== owner) {
    queueOwner = owner;
    queue = Promise.resolve();
    desiredOnline = true;
  }
  const run = async () => {
    if (!current()) throw new Error('The host session changed.');
    if (choice !== undefined) desiredOnline = choice;
    const result = await setLiveHostPresence(desiredOnline);
    if (!current()) throw new Error('The host session changed.');
    for (const listener of listeners) listener(accountId);
    return result;
  };
  const pending = queue.then(run, run);
  queue = pending.then(
    () => undefined,
    () => undefined,
  );
  return pending;
};
