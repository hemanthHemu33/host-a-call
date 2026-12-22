import { useRouter } from 'expo-router';
import { useMemo } from 'react';

import { useSamvadAuthStore } from '@/samvad/auth-state';

import { resolveLegacySamvadHref } from './navigation.routes';

// These screens are retained for legacy test coverage, but are not mounted by
// src/app. Keep their navigation on declared routes if they are rendered.
export const useLegacySamvadRouter = () => {
  const router = useRouter();
  return useMemo(() => {
    const resolve = (path: string) =>
      resolveLegacySamvadHref(
        path,
        useSamvadAuthStore.getState().session?.user.role ?? null,
      );
    return {
      back: router.back,
      push: (path: string) => {
        router.push(resolve(path));
      },
      replace: (path: string) => {
        router.replace(resolve(path));
      },
    };
  }, [router.back, router.push, router.replace]);
};
