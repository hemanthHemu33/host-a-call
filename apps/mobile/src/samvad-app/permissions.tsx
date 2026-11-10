import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';

import { isUnauthorized, samvadApi } from '@/samvad/api';
import { routeForSamvadSession } from '@/samvad/auth-flow';
import { useSamvadAuthStore } from '@/samvad/auth-state';
import { saveSamvadTokens, withSamvadTokenRefresh } from '@/samvad/session';
import {
  Body,
  GlassCard,
  Notice,
  PrimaryButton,
  SamvadScreen,
  SetupProgress,
  Title,
} from '@/samvad/ui';

export default function PermissionsScreen() {
  const router = useRouter();
  const session = useSamvadAuthStore((state) => state.session);
  const setSession = useSamvadAuthStore((state) => state.setSession);
  const onboarding = useSamvadAuthStore((state) => state.onboarding);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session === null) router.replace('/sign-in');
    else if (session.user.isProfileComplete) {
      router.replace(routeForSamvadSession(session));
    } else if (onboarding.matchTags.length === 0) {
      router.replace('/match-tags');
    }
  }, [onboarding.matchTags.length, router, session]);

  const continueSetup = async () => {
    if (session === null || onboarding.gender === null) return;

    setLoading(true);
    setError(null);

    try {
      await Notifications.requestPermissionsAsync().catch(() => undefined);

      if (onboarding.gender === 'FEMALE') {
        router.replace('/voice-upload');
        return;
      }

      const { result: callerSession } = await withSamvadTokenRefresh(
        session.tokens,
        (accessToken) =>
          samvadApi.registerCaller(accessToken, {
            displayName: onboarding.displayName,
            gender: 'MALE',
            matchTags: onboarding.matchTags,
            preferredLanguages: onboarding.languages,
          }),
      );
      await saveSamvadTokens(callerSession.tokens);
      setSession(callerSession);
      router.replace('/account');
    } catch (caught: unknown) {
      if (isUnauthorized(caught)) {
        setSession(null);
        router.replace('/sign-in');
        return;
      }
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not finish your profile.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SamvadScreen>
      <SetupProgress
        current={4}
        total={onboarding.gender === 'FEMALE' ? 6 : 4}
      />
      <Title>Review permissions</Title>
      <Body>
        Connecto asks only for access needed for calls, safety, and account
        updates. You can change device permissions later.
      </Body>
      <GlassCard>
        <Notice>Notifications · incoming calls and account updates</Notice>
        <Notice>Microphone · requested when you record or join a call</Notice>
        <Notice>Camera · requested only when you choose video</Notice>
      </GlassCard>
      {error === null ? null : <Notice error>{error}</Notice>}
      <PrimaryButton loading={loading} onPress={() => void continueSetup()}>
        Continue setup
      </PrimaryButton>
    </SamvadScreen>
  );
}
