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

const tagOptions = [
  'Friendship',
  'Emotional support',
  'Advice',
  'Fun talk',
  'Relationships',
  'Need to vent',
];

export default function MatchTagsScreen() {
  const router = useRouter();
  const session = useSamvadAuthStore((state) => state.session);
  const onboarding = useSamvadAuthStore((state) => state.onboarding);
  const updateOnboarding = useSamvadAuthStore((state) => state.updateOnboarding);
  const [selected, setSelected] = useState(onboarding.matchTags);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session === null) router.replace('/sign-in');
    else if (onboarding.languages.length === 0) router.replace('/language');
  }, [onboarding.languages.length, router, session]);

  const toggle = (tag: string) => {
    setError(null);
    setSelected((current) =>
      current.includes(tag)
        ? current.filter((item) => item !== tag)
        : current.length < 4
          ? [...current, tag]
          : current,
    );
  };

  const continueSetup = () => {
    if (selected.length === 0) {
      setError('Choose at least one conversation tag.');
      return;
    }

    updateOnboarding({ matchTags: selected });
    router.replace('/permissions');
  };

  return (
    <SamvadScreen>
      <SetupProgress
        current={3}
        total={onboarding.gender === 'FEMALE' ? 6 : 4}
      />
      <Title>Choose match tags</Title>
      <Body>Select up to four topics that feel right for your conversations.</Body>
      <GlassCard>
        {tagOptions.map((tag) => (
          <OptionButton
            key={tag}
            onPress={() => {
              toggle(tag);
            }}
            selected={selected.includes(tag)}
          >
            {tag}
          </OptionButton>
        ))}
      </GlassCard>
      {error === null ? null : <Notice error>{error}</Notice>}
      <PrimaryButton onPress={continueSetup}>Continue</PrimaryButton>
    </SamvadScreen>
  );
}
