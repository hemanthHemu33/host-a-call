import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';

import { routeForSamvadSession } from '@/samvad/auth-flow';
import { useSamvadAuthStore } from '@/samvad/auth-state';
import {
  Body,
  GlassCard,
  Input,
  Notice,
  OptionButton,
  PrimaryButton,
  SamvadScreen,
  SetupProgress,
  Title,
} from '@/samvad/ui';

export default function OnboardingScreen() {
  const router = useRouter();
  const session = useSamvadAuthStore((state) => state.session);
  const dateOfBirth = useSamvadAuthStore((state) => state.dateOfBirth);
  const onboarding = useSamvadAuthStore((state) => state.onboarding);
  const updateOnboarding = useSamvadAuthStore((state) => state.updateOnboarding);
  const [displayName, setDisplayName] = useState(onboarding.displayName);
  const [gender, setGender] = useState(onboarding.gender);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session === null) {
      router.replace('/sign-in');
    } else if (session.user.isProfileComplete) {
      router.replace(routeForSamvadSession(session));
    } else if (dateOfBirth === null) {
      router.replace('/age-confirmation');
    }
  }, [dateOfBirth, router, session]);

  const continueSetup = () => {
    const name = displayName.trim();

    if (name.length < 2) {
      setError('Enter the name you want to show on Connecto.');
      return;
    }
    if (gender === null) {
      setError('Select your gender to continue.');
      return;
    }

    updateOnboarding({ displayName: name, gender });
    router.replace('/language');
  };

  return (
    <SamvadScreen>
      <SetupProgress current={1} total={4} />
      <Title>Complete your profile</Title>
      <Body>
        Add the details used for your Connecto profile. Host verification is
        shown only for eligible Host applicants after voice setup.
      </Body>
      <GlassCard>
        <Input
          accessibilityLabel="Display name"
          autoComplete="name"
          maxLength={60}
          onChangeText={(value) => {
            setDisplayName(value);
            setError(null);
          }}
          placeholder="Your display name"
          value={displayName}
        />
        <Body>Select your gender</Body>
        <OptionButton
          onPress={() => {
            setGender('MALE');
            setError(null);
          }}
          selected={gender === 'MALE'}
        >
          Man · continue as Caller
        </OptionButton>
        <OptionButton
          onPress={() => {
            setGender('FEMALE');
            setError(null);
          }}
          selected={gender === 'FEMALE'}
        >
          Woman · apply as Host
        </OptionButton>
      </GlassCard>
      {error === null ? null : <Notice error>{error}</Notice>}
      <PrimaryButton onPress={continueSetup}>Continue</PrimaryButton>
    </SamvadScreen>
  );
}
