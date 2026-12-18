import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const backend = vi.hoisted(() => ({
  withToken: vi.fn(),
  runtime: { providerMode: 'mock' },
  agreement: vi.fn(),
  accept: vi.fn(),
  upload: vi.fn(),
  submit: vi.fn(),
  version: 0,
}));
vi.mock('@/config/runtime', () => ({
  mobileRuntimeConfig: backend.runtime,
}));
vi.mock('./host-agreement.api', () => ({
  getHostAgreement: backend.agreement,
  acceptHostAgreement: backend.accept,
}));
vi.mock('../auth/samvad-auth.api', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  uploadSamvadKycDocument: backend.upload,
  submitSamvadHostApplication: backend.submit,
}));
vi.mock('@/samvad/device', () => ({
  getNativeNotificationToken: () => Promise.resolve('mock-device-token'),
}));
vi.mock('../auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: backend.withToken,
  getSamvadSessionVersion: () => backend.version,
  assertSamvadSessionVersion: (version: number) => {
    if (version !== backend.version) throw new Error('session changed');
  },
}));
vi.mock('./customer-onboarding.native', () => ({
  requestNativeCameraPermission: vi.fn(),
  requestNativeLocationPermission: vi.fn(),
  requestNativeMicrophonePermission: vi.fn(),
  requestNativeNotificationPermission: () =>
    Promise.resolve({
      requestedAtIso: '2026-11-16T00:00:00.000Z',
      status: 'granted',
    }),
  selectNativeOnboardingProfileImage: vi.fn(),
  updateNativeOnboardingProfileImageCrop: vi.fn(),
}));

import { customerOnboardingAdapter } from './customer-onboarding.adapters';
import { initialAuthStore, useAuthStore } from '@/store/auth.store';

beforeEach(() => {
  vi.clearAllMocks();
  backend.runtime.providerMode = 'mock';
});
afterEach(() => {
  useAuthStore.setState(initialAuthStore);
});

describe('default mock onboarding', () => {
  it('completes caller notification setup without backend tokens', async () => {
    backend.withToken.mockImplementation(() =>
      Promise.reject(new Error('backend used in mock mode')),
    );
    await expect(
      customerOnboardingAdapter.requestNotificationPermission(),
    ).resolves.toMatchObject({ status: 'granted' });
    expect(backend.withToken).not.toHaveBeenCalled();
  });

  it('completes host submission and approval without backend calls in mock mode', async () => {
    backend.withToken.mockImplementation(() =>
      Promise.reject(new Error('backend used in mock mode')),
    );
    const voice = await customerOnboardingAdapter.submitHostVoiceVerification({
      durationSeconds: 15,
      recordingUri: 'file:///voice.m4a',
      sentence: 'I am a host.',
    });
    await expect(
      customerOnboardingAdapter.submitHostKycDocument({
        document: {
          cropLabel: 'ID',
          localUri: 'file:///id.png',
          previewUri: 'file:///id.png',
          sourceName: 'id.png',
        },
      }),
    ).resolves.toHaveProperty('submittedAtIso');
    await expect(
      customerOnboardingAdapter.submitHostApplication({
        categories: ['Casual Conversation'],
        documentType: 'pan',
        languages: ['English'],
        voiceIntroDurationSeconds: 15,
        voiceIntroUrl: voice.voiceIntroUrl,
      }),
    ).resolves.toHaveProperty('submittedAtIso');
    await expect(
      customerOnboardingAdapter.getHostApplicationReview({
        submittedAtIso: '2026-11-16T00:00:00.000Z',
      }),
    ).resolves.toMatchObject({ status: 'approved' });
    expect(backend.withToken).not.toHaveBeenCalled();
  });
});

describe('live onboarding agreement boundary', () => {
  const userId = 'a'.repeat(24);
  const intent = {
    accepted: true as const,
    requestKey: '00000000-0000-4000-8000-000000000001',
    revision: 1,
    contentHash: 'b'.repeat(64),
  };
  const document = {
    cropLabel: 'ID',
    localUri: 'file:///id.png',
    previewUri: 'file:///id.png',
    sourceName: 'id.png',
  };
  beforeEach(() => {
    backend.runtime.providerMode = 'staging';
    backend.version = 0;
    useAuthStore.setState({ sessionId: userId });
    backend.withToken.mockImplementation(
      async (operation: (token: string) => Promise<unknown>) => ({
        result: await operation('synthetic-access'),
      }),
    );
    backend.accept
      .mockReset()
      .mockResolvedValue({ acceptedAtIso: '2026-01-01T00:00:01.000Z' });
    backend.agreement
      .mockReset()
      .mockResolvedValue({ receipt: { id: 'c'.repeat(24) } });
    backend.upload.mockReset().mockResolvedValue({ uploaded: true });
    backend.submit.mockReset().mockResolvedValue({ status: 'UNDER_REVIEW' });
  });
  it('uses the acknowledged server acceptance time and forwards the exact cancellable intent', async () => {
    const controller = new AbortController();
    expect(
      await customerOnboardingAdapter.submitHostAgreement({
        accepted: true,
        intent,
        signal: controller.signal,
      }),
    ).toEqual({ acceptedAtIso: '2026-01-01T00:00:01.000Z' });
    expect(backend.accept).toHaveBeenCalledWith(
      userId,
      intent,
      controller.signal,
    );
  });
  it('never manufactures live success without an explicit acceptance, intent and acknowledgement', async () => {
    await expect(
      customerOnboardingAdapter.submitHostAgreement({
        accepted: false,
        intent,
      }),
    ).rejects.toThrow('Accept');
    await expect(
      customerOnboardingAdapter.submitHostAgreement({ accepted: true }),
    ).rejects.toThrow('Load and review');
    expect(backend.accept).not.toHaveBeenCalled();
    backend.accept.mockRejectedValueOnce(new Error('Synthetic unavailable'));
    await expect(
      customerOnboardingAdapter.submitHostAgreement({ accepted: true, intent }),
    ).rejects.toThrow('Synthetic unavailable');
  });
  it('requires current server evidence before uploading private KYC data', async () => {
    backend.agreement.mockResolvedValueOnce({ receipt: null });
    await expect(
      customerOnboardingAdapter.submitHostKycDocument({ document }),
    ).rejects.toMatchObject({ code: 'HOST_AGREEMENT_REQUIRED', status: 409 });
    expect(backend.upload).not.toHaveBeenCalled();
    expect(backend.withToken).not.toHaveBeenCalled();
  });
  it('performs the existing KYC upload after the current receipt is confirmed', async () => {
    await expect(
      customerOnboardingAdapter.submitHostKycDocument({ document }),
    ).resolves.toHaveProperty('submittedAtIso');
    expect(backend.agreement).toHaveBeenCalledWith(userId);
    expect(backend.upload).toHaveBeenCalledWith('synthetic-access', document);
  });
  it('does not upload KYC if the session or account changes after consent preflight', async () => {
    backend.agreement.mockImplementationOnce(() => {
      backend.version++;
      return Promise.resolve({ receipt: { id: 'c'.repeat(24) } });
    });
    await expect(
      customerOnboardingAdapter.submitHostKycDocument({ document }),
    ).rejects.toThrow('session changed');
    expect(backend.upload).not.toHaveBeenCalled();
    backend.agreement.mockImplementationOnce(() => {
      useAuthStore.setState({ sessionId: 'd'.repeat(24) });
      return Promise.resolve({ receipt: { id: 'c'.repeat(24) } });
    });
    await expect(
      customerOnboardingAdapter.submitHostKycDocument({ document }),
    ).rejects.toThrow('account changed');
    expect(backend.upload).not.toHaveBeenCalled();
  });
  it('submits real application data without an unconditional guidelines assertion', async () => {
    await customerOnboardingAdapter.submitHostApplication({
      categories: ['Friendship'],
      languages: ['English'],
      documentType: 'pan',
      voiceIntroUrl: 'https://example.invalid/synthetic.m4a',
      voiceIntroDurationSeconds: 15,
    });
    const input = backend.submit.mock.calls[0]?.[1] as Record<string, unknown>;
    expect(input).not.toHaveProperty('safetyGuidelinesAcknowledged');
    expect(input).toMatchObject({
      idType: 'PAN',
      voiceIntroDurationSeconds: 15,
    });
  });
});
