import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CustomerOnboardingKycScreen } from '@/features/customer-onboarding/CustomerOnboardingScreens';
import {
  initialAuthStore,
  initialCustomerOnboardingDraft,
  useAuthStore,
} from '@/store/auth.store';

const { replace, submitHostKycDocument } = vi.hoisted(() => ({
  replace: vi.fn(),
  submitHostKycDocument: vi.fn(),
}));

vi.mock('expo-router', () => ({
  useRouter: () => ({ replace }),
}));

vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({
    lightImpact: () => undefined,
    mediumConfirm: () => undefined,
    selection: () => undefined,
  }),
  useReducedMotionEnabled: () => true,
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

vi.mock('@/features/customer-onboarding/customer-onboarding.adapters', () => ({
  customerOnboardingAdapter: { submitHostKycDocument },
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
  };
});

describe('Customer onboarding KYC screen', () => {
  beforeEach(() => {
    replace.mockReset();
    submitHostKycDocument.mockReset();
    submitHostKycDocument.mockResolvedValue({
      submittedAtIso: '2026-11-08T00:00:00.000Z',
    });
    useAuthStore.setState({
      ...initialAuthStore,
      accountStatus: 'active',
      ageGateStatus: 'confirmed',
      customerOnboarding: {
        ...initialCustomerOnboardingDraft,
        currentStep: 'kycVerification',
        dateOfBirthInput: '01/01/2000',
        displayName: 'Connecto Host',
        gender: 'woman',
        hostAgreementAcceptedAtIso: '2026-11-07T00:01:00.000Z',
        hostVoiceVerificationRecordingUri: 'file:///voice.m4a',
        hostVoiceVerificationStatus: 'pending',
        hostVoiceVerificationSubmittedAtIso: '2026-11-07T00:00:00.000Z',
        matchTags: ['friendship'],
        primaryLanguage: 'English',
      },
      customerRouteTarget: 'onboarding',
      phoneNumber: '+918522871775',
      role: 'customer',
      sessionId: 'kyc-test-session',
    });
  });

  afterEach(() => {
    useAuthStore.setState(initialAuthStore);
  });

  it('shows document-only KYC with no selfie upload control', async () => {
    const view = await render(<CustomerOnboardingKycScreen />);

    expect(screen.getByTestId('onboarding-kyc-document-photo')).toBeDefined();
    expect(() => screen.getByTestId('onboarding-kyc-selfie')).toThrow();
    await view.unmount();
  });
});
