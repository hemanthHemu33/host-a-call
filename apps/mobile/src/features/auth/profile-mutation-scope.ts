import { useCallback, useMemo, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { mobileRuntimeConfig } from '@/config/runtime';
import { getSamvadSessionVersion } from './samvad-session.storage';
import { useAuthStore } from '@/store/auth.store';
import {
  assertProfileOwner as assertOwner,
  profileRequestCancelled as cancelled,
  requestProfileWithSession as requestForOwner,
  type ProfileOperation,
  type ProfileSessionOwner as ProfileOwner,
} from './profile-request';

export type ProfileMutationTask = {
  userId: string;
  signal: AbortSignal;
  assertCurrent: () => void;
  isCurrent: () => boolean;
  finish: () => void;
  request: <T>(operation: ProfileOperation<T>) => Promise<T>;
};

export function useProfileFormSession() {
  const userId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  // Editing a field must not adopt credentials that replaced this form's session.
  return useMemo(
    () => ({ userId, role, version: getSamvadSessionVersion() }),
    [userId, role],
  );
}

export function useProfileMutationScope(
  userId: string | null,
  role: ProfileOwner['role'],
  version: number,
) {
  const live = mobileRuntimeConfig.providerMode !== 'mock';
  const focus = useRef<{ active: boolean } | null>(null);
  const active = useRef<{
    controller: AbortController;
    finish: () => void;
  } | null>(null);
  useFocusEffect(
    useCallback(() => {
      const current = { active: true };
      focus.current = current;
      return () => {
        current.active = false;
        active.current?.finish();
      };
    }, [userId, role, version, live]),
  );
  return {
    begin(): ProfileMutationTask | null {
      const currentFocus = focus.current;
      if (!userId || !currentFocus?.active || active.current) return null;
      const owner = { userId, role, version };
      try {
        if (live) assertOwner(owner);
      } catch {
        return null;
      }
      const controller = new AbortController();
      let finished = false;
      const task: ProfileMutationTask = {
        userId,
        signal: controller.signal,
        assertCurrent: () => {
          if (
            finished ||
            controller.signal.aborted ||
            !currentFocus.active ||
            focus.current !== currentFocus
          )
            throw cancelled();
          if (live) assertOwner(owner);
        },
        isCurrent: () => {
          try {
            task.assertCurrent();
            return true;
          } catch {
            return false;
          }
        },
        finish: () => {
          finished = true;
          controller.abort();
          if (active.current?.controller === controller) active.current = null;
        },
        request: async (operation) => {
          task.assertCurrent();
          return requestForOwner(owner, operation, controller.signal);
        },
      };
      active.current = { controller, finish: task.finish };
      return task;
    },
  };
}
