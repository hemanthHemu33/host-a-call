import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { Mic } from 'lucide-react-native';
import { Pressable, StyleSheet, Text } from 'react-native';

import { isUnauthorized, samvadApi } from '@/samvad/api';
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

const recordingAudioMode = {
  allowsRecording: true,
  interruptionMode: 'doNotMix',
  playsInSilentMode: true,
  shouldPlayInBackground: false,
  shouldRouteThroughEarpiece: false,
} as const;

const playbackAudioMode = {
  allowsRecording: false,
  interruptionMode: 'mixWithOthers',
  playsInSilentMode: true,
  shouldPlayInBackground: false,
  shouldRouteThroughEarpiece: false,
} as const;

export default function VoiceUploadScreen() {
  const router = useRouter();
  // LOW_QUALITY produces 3GP/AMR on Android, which desktop browsers cannot
  // review. HIGH_QUALITY records AAC in an M4A/MP4 container.
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const session = useSamvadAuthStore((state) => state.session);
  const setSession = useSamvadAuthStore((state) => state.setSession);
  const onboarding = useSamvadAuthStore((state) => state.onboarding);
  const updateOnboarding = useSamvadAuthStore(
    (state) => state.updateOnboarding,
  );
  const [recording, setRecording] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [durationSeconds, setDurationSeconds] = useState(
    onboarding.voiceDurationSeconds ?? 0,
  );
  const [recordingUri, setRecordingUri] = useState(
    onboarding.voiceRecordingUri,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session === null) router.replace('/sign-in');
    else if (session.user.role === 'CALLER' && session.user.isProfileComplete) {
      router.replace('/account');
    } else if (
      !session.user.isProfileComplete &&
      onboarding.gender !== 'FEMALE'
    ) {
      router.replace('/permissions');
    } else if (session.profile?.voiceIntroSubmitted === true) {
      router.replace('/kyc');
    }
  }, [onboarding.gender, router, session]);

  useEffect(() => {
    if (!recording || startedAt === null) return;
    const timer = setInterval(() => {
      setDurationSeconds(Math.ceil((Date.now() - startedAt) / 1_000));
    }, 250);
    return () => {
      clearInterval(timer);
    };
  }, [recording, startedAt]);

  useEffect(
    () => () => {
      if (recording) void recorder.stop().catch(() => undefined);
      void setAudioModeAsync(playbackAudioMode).catch(() => undefined);
    },
    [recorder, recording],
  );

  const startRecording = async () => {
    setError(null);

    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        throw new Error('Microphone access is required to record your voice.');
      }
      await setAudioModeAsync(recordingAudioMode);
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
      setStartedAt(Date.now());
      setDurationSeconds(0);
      setRecordingUri(null);
      updateOnboarding({
        voiceDurationSeconds: null,
        voiceRecordingUri: null,
      });
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Microphone access is required to record your voice.',
      );
    }
  };

  const stopRecording = async () => {
    try {
      const finalDuration = Math.max(
        durationSeconds,
        startedAt === null ? 0 : Math.ceil((Date.now() - startedAt) / 1_000),
      );
      await recorder.stop();
      const uri = recorder.uri ?? recorder.getStatus().url;
      if (uri === null)
        throw new Error('Recording could not be saved. Try again.');
      setRecording(false);
      setStartedAt(null);
      setDurationSeconds(finalDuration);
      setRecordingUri(uri);
      updateOnboarding({
        voiceDurationSeconds: finalDuration,
        voiceRecordingUri: uri,
      });
    } catch (caught: unknown) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not save the recording.',
      );
    } finally {
      void setAudioModeAsync(playbackAudioMode).catch(() => undefined);
    }
  };

  const submitVoice = async () => {
    if (session === null || recordingUri === null) return;
    if (durationSeconds < 10 || durationSeconds > 30) {
      setError('Record between 10 and 30 seconds before submitting.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      let hostSession = session;

      if (!hostSession.user.isProfileComplete) {
        const registered = await withSamvadTokenRefresh(
          hostSession.tokens,
          (accessToken) =>
            samvadApi.registerHost(accessToken, {
              categories: onboarding.matchTags,
              displayName: onboarding.displayName,
              gender: 'FEMALE',
              languages: onboarding.languages,
            }),
        );
        hostSession = registered.result;
        await saveSamvadTokens(hostSession.tokens);
        setSession(hostSession);
      }

      if (hostSession.user.role !== 'HOST') {
        throw new Error('This account is not eligible for Host verification.');
      }

      const target = await withSamvadTokenRefresh(
        hostSession.tokens,
        (accessToken) => samvadApi.createVoiceUpload(accessToken),
      );
      await samvadApi.uploadVoiceRecording(
        recordingUri,
        target.result.uploadUrl,
      );
      const saved = await withSamvadTokenRefresh(target.tokens, (accessToken) =>
        samvadApi.saveVoiceIntro(accessToken, {
          voiceIntroDurationSeconds: durationSeconds,
          voiceIntroUrl: target.result.publicUrl,
        }),
      );
      await saveSamvadTokens(saved.tokens);
      setSession({
        ...hostSession,
        profile: {
          ...hostSession.profile,
          voiceIntroSubmitted: true,
          voiceIntroUrl: saved.result.voiceIntroUrl,
        },
        tokens: saved.tokens,
      });
      router.replace('/kyc');
    } catch (caught: unknown) {
      if (isUnauthorized(caught)) {
        setSession(null);
        router.replace('/sign-in');
        return;
      }
      setError(
        caught instanceof Error
          ? caught.message
          : 'Could not submit the voice introduction.',
      );
    } finally {
      setLoading(false);
    }
  };

  const profileDisplayName =
    typeof session?.profile?.displayName === 'string'
      ? session.profile.displayName
      : 'a Connecto Host';

  return (
    <SamvadScreen>
      <SetupProgress current={5} total={6} />
      <Title>Voice introduction</Title>
      <Body>
        Record a clear 10–30 second introduction. KYC document verification is
        the final setup step after this upload.
      </Body>
      <GlassCard>
        <Body>
          “Hello Connecto, I am {onboarding.displayName || profileDisplayName}.
          I will keep every conversation respectful, safe, and genuine.”
        </Body>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            void (recording ? stopRecording() : startRecording());
          }}
          style={({ pressed }) => [
            styles.recordButton,
            recording ? styles.recordButtonActive : null,
            pressed ? styles.recordButtonPressed : null,
          ]}
        >
          <Mic color="#fff" size={40} />
        </Pressable>
        <Text style={styles.duration}>
          {recording
            ? `Recording ${String(durationSeconds)}s`
            : recordingUri === null
              ? 'Tap to start recording'
              : `Recording saved · ${String(durationSeconds)}s`}
        </Text>
      </GlassCard>
      {error === null ? null : <Notice error>{error}</Notice>}
      <PrimaryButton
        disabled={recording || recordingUri === null}
        loading={loading}
        onPress={() => void submitVoice()}
      >
        Upload voice and continue
      </PrimaryButton>
    </SamvadScreen>
  );
}

const styles = StyleSheet.create({
  duration: {
    color: '#655764',
    fontSize: 15,
    textAlign: 'center',
  },
  recordButton: {
    alignItems: 'center',
    alignSelf: 'center',
    backgroundColor: '#c93674',
    borderRadius: 48,
    height: 88,
    justifyContent: 'center',
    width: 88,
  },
  recordButtonActive: {
    backgroundColor: '#a9255b',
  },
  recordButtonPressed: {
    opacity: 0.82,
    transform: [{ scale: 0.97 }],
  },
});
