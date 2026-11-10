import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';

import { useSamvadAuthStore } from '@/samvad/auth-state';
import {
  Body,
  GlassCard,
  Notice,
  OptionButton,
  PrimaryButton,
  SamvadScreen,
  SetupProgress,
  Title,
} from '@/samvad/ui';

const languageOptions = ['English', 'Hindi', 'Telugu', 'Tamil', 'Bangla'];

export default function LanguageScreen() {
  const router = useRouter();
  const session = useSamvadAuthStore((state) => state.session);
  const onboarding = useSamvadAuthStore((state) => state.onboarding);
  const updateOnboarding = useSamvadAuthStore((state) => state.updateOnboarding);
  const [selected, setSelected] = useState(onboarding.languages);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session === null) router.replace('/sign-in');
    else if (onboarding.gender === null) router.replace('/onboarding');
  }, [onboarding.gender, router, session]);

  const toggle = (language: string) => {
    setError(null);
    setSelected((current) =>
      current.includes(language)
        ? current.filter((item) => item !== language)
        : current.length < 2
          ? [...current, language]
          : current,
    );
  };

  const continueSetup = () => {
    if (selected.length === 0) {
      setError('Choose at least one language.');
      return;
    }

    updateOnboarding({ languages: selected });
    router.replace('/match-tags');
  };

  return (
    <SamvadScreen>
      <SetupProgress
        current={2}
        total={onboarding.gender === 'FEMALE' ? 6 : 4}
      />
      <Title>Set your languages</Title>
      <Body>Choose up to two languages for better conversation matching.</Body>
      <GlassCard>
        {languageOptions.map((language) => (
          <OptionButton
            key={language}
            onPress={() => {
              toggle(language);
            }}
            selected={selected.includes(language)}
          >
            {language}
          </OptionButton>
        ))}
      </GlassCard>
      {error === null ? null : <Notice error>{error}</Notice>}
      <PrimaryButton onPress={continueSetup}>Continue</PrimaryButton>
    </SamvadScreen>
  );
}
