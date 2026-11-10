import React from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CustomerOnboardingHostApprovalScreen } from '@/features/customer-onboarding/CustomerOnboardingScreens';
import { appRoutes } from '@/navigation/routes';
import {
  initialAuthStore,
  initialCustomerOnboardingDraft,
  useAuthStore,
} from '@/store/auth.store';

const { getHostApplicationReview, persistAuthSnapshot, replace, router } =
  vi.hoisted(() => {
    const replace = vi.fn();

    return {
      getHostApplicationReview: vi.fn(),
      persistAuthSnapshot: vi.fn(() => Promise.resolve()),
      replace,
      router: { replace },
    };
  });

vi.mock('expo-router', () => ({
  useRouter: () => router,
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
  customerOnboardingAdapter: { getHostApplicationReview },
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

describe('Host approval screen', () => {
  beforeEach(() => {
    getHostApplicationReview.mockReset();
    persistAuthSnapshot.mockClear();
    replace.mockReset();
    getHostApplicationReview.mockResolvedValue({
      rejectionReason: 'Identity image is unclear.',
      reviewedAtIso: '2026-11-09T14:42:35.401Z',
      status: 'rejected',
    });
    useAuthStore.setState({
      ...initialAuthStore,
      accountStatus: 'active',
      ageGateStatus: 'confirmed',
      customerOnboarding: {
        ...initialCustomerOnboardingDraft,
        currentStep: 'hostApproval',
        dateOfBirthInput: '01/01/2000',
        displayName: 'Connecto Host',
        gender: 'woman',
        hostAgreementAcceptedAtIso: '2026-11-09T14:30:00.000Z',
        hostApplicationSubmittedAtIso: '2026-11-09T14:32:00.000Z',
        hostKycSubmittedAtIso: '2026-11-09T14:31:00.000Z',
        hostVoiceIntroUrl: 'https://example.test/voice.m4a',
        hostVoiceVerificationDurationSeconds: 15,
        hostVoiceVerificationRecordingUri: 'file:///voice.m4a',
        hostVoiceVerificationStatus: 'pending',
        hostVoiceVerificationSubmittedAtIso: '2026-11-09T14:29:00.000Z',
        matchTags: ['friendship'],
        primaryLanguage: 'English',
      },
      customerRouteTarget: 'onboarding',
      phoneNumber: '+918522871775',
      role: 'customer',
      sessionId: 'approval-test-session',
    });
  });

  afterEach(() => {
    useAuthStore.setState(initialAuthStore);
  });

  it('shows the rejection reason and starts a corrected resubmission', async () => {
    const view = await render(<CustomerOnboardingHostApprovalScreen />);

    void fireEvent.press(screen.getByText('Check approval status'));

    await waitFor(() => {
      expect(screen.getByText('Application needs changes')).toBeDefined();
      expect(screen.getByText('Identity image is unclear.')).toBeDefined();
      expect(
        screen.getByTestId('onboarding-check-host-approval').props,
      ).toMatchObject({ accessibilityState: { busy: false } });
    });

    expect(getHostApplicationReview).toHaveBeenCalledTimes(1);

    void fireEvent.press(screen.getByTestId('onboarding-check-host-approval'));

    await waitFor(() => {
      expect(persistAuthSnapshot).toHaveBeenCalled();
      expect(replace).toHaveBeenCalledWith(
        appRoutes.customerOnboardingVoiceVerification.path,
      );
    });
    expect(
      useAuthStore.getState().customerOnboarding.hostApplicationSubmittedAtIso,
    ).toBeNull();
    expect(
      useAuthStore.getState().customerOnboarding.hostVoiceVerificationStatus,
    ).toBe('not-started');

    await view.unmount();
  });
});
