import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CustomerOnboardingVoiceVerificationScreen } from '@/features/customer-onboarding/CustomerOnboardingScreens';
import {
  initialAuthStore,
  initialCustomerOnboardingDraft,
  useAuthStore,
} from '@/store/auth.store';

const { persistAuthSnapshot, recorder, replace, router } = vi.hoisted(() => {
  const replace = vi.fn();

  return {
    persistAuthSnapshot: vi.fn(() => Promise.resolve()),
    recorder: {
      getStatus: vi.fn(() => ({ url: 'file:///mock/voice-verification.m4a' })),
      prepareToRecordAsync: vi.fn(() => Promise.resolve()),
      record: vi.fn(),
      stop: vi.fn(() => Promise.resolve()),
      uri: 'file:///mock/voice-verification.m4a',
    },
    replace,
    router: { replace },
  };
});

vi.mock('expo-router', () => ({
  useRouter: () => router,
}));

vi.mock('expo-audio', () => ({
  RecordingPresets: { HIGH_QUALITY: {} },
  setAudioModeAsync: vi.fn(() => Promise.resolve()),
  useAudioRecorder: vi.fn(() => recorder),
}));

vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({
    lightImpact: () => undefined,
    mediumConfirm: () => undefined,
    selection: () => undefined,
  }),
  useReducedMotionEnabled: () => true,
}));

vi.mock('@/features/auth/auth.storage', () => ({ persistAuthSnapshot }));

vi.mock('@/features/customer-onboarding/customer-onboarding.adapters', () => ({
  customerOnboardingAdapter: {
    requestMicrophonePermission: vi.fn(() =>
      Promise.resolve({
        requestedAtIso: '2026-11-10T00:00:00.000Z',
        status: 'granted',
      }),
    ),
  },
}));

vi.mock('@react-native-firebase/auth', () => ({
  getAuth: vi.fn(),
  signInWithPhoneNumber: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock('@/samvad/device', () => ({
  getNativeNotificationToken: vi.fn(() => Promise.resolve(null)),
  getSamvadDeviceContext: vi.fn(() =>
    Promise.resolve({
      deviceFingerprint: 'install-test-device',
      platform: 'android',
    }),
  ),
}));

vi.mock('expo-location', () => ({
  Accuracy: { Balanced: 3 },
  getCurrentPositionAsync: vi.fn(),
  getForegroundPermissionsAsync: vi.fn(),
  requestForegroundPermissionsAsync: vi.fn(),
  reverseGeocodeAsync: vi.fn(),
}));

vi.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children, ...props }: Record<string, unknown>) =>
    React.createElement('LinearGradient', props, children as React.ReactNode),
}));

vi.mock('expo-blur', () => ({
  BlurView: ({ children, ...props }: Record<string, unknown>) =>
    React.createElement('BlurView', props, children as React.ReactNode),
}));

vi.mock('lucide-react-native', () => {
  const Icon = (props: Record<string, unknown>) =>
    React.createElement('Icon', props);

  return {
    Bell: Icon,
    Camera: Icon,
    CheckCircle2: Icon,
    Clock: Icon,
    FileText: Icon,
    IdCard: Icon,
    MapPin: Icon,
    Mic: Icon,
    ShieldCheck: Icon,
    Sparkles: Icon,
    UploadCloud: Icon,
    UserRound: Icon,
    XCircle: Icon,
  };
});

describe('Customer onboarding voice verification screen', () => {
  beforeEach(() => {
    persistAuthSnapshot.mockClear();
    recorder.prepareToRecordAsync.mockClear();
    recorder.record.mockClear();
    recorder.stop.mockClear();
    replace.mockReset();
    useAuthStore.setState({
      ...initialAuthStore,
      accountStatus: 'active',
      ageGateStatus: 'confirmed',
      customerOnboarding: {
        ...initialCustomerOnboardingDraft,
        currentStep: 'voiceVerification',
        dateOfBirthInput: '01/01/2000',
        displayName: 'Connecto Host',
        gender: 'woman',
        matchTags: ['friendship'],
        primaryLanguage: 'English',
      },
      customerRouteTarget: 'onboarding',
      phoneNumber: '+918522871775',
      role: 'customer',
      sessionId: 'voice-test-session',
    });
  });

  afterEach(() => {
    useAuthStore.setState(initialAuthStore);
  });

  it('stops the native recorder once when a recording is saved', async () => {
    const view = await render(<CustomerOnboardingVoiceVerificationScreen />);

    void fireEvent.press(screen.getByTestId('onboarding-record-voice'));
    await waitFor(() => {
      expect(recorder.record).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('onboarding-record-voice').props).toMatchObject(
        { disabled: false },
      );
    });

    void fireEvent.press(screen.getByTestId('onboarding-record-voice'));
    await waitFor(() => {
      expect(recorder.stop).toHaveBeenCalledTimes(1);
      expect(
        screen.getByText('Recording saved. Submit or record again.'),
      ).toBeDefined();
      expect(screen.getByTestId('onboarding-record-voice').props).toMatchObject(
        { disabled: false },
      );
    });

    await view.unmount();
    expect(recorder.stop).toHaveBeenCalledTimes(1);
  });
});
