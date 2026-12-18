import { describe, expect, it, vi } from 'vitest';

import { createSamvadApi, SamvadApiError } from './api';

const device = {
  deviceFingerprint: 'install-fingerprint-1234',
  deviceName: 'Connecto test phone',
  platform: 'android' as const,
};

describe('Samvad API client', () => {
  it('exchanges a Firebase token at the canonical Samvad endpoint', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            profile: null,
            tokens: {
              accessToken: 'access-token',
              refreshToken: 'refresh-token',
              tokenType: 'Bearer',
            },
            user: {
              id: 'user-1',
              isNewUser: true,
              isProfileComplete: false,
              phoneNumber: '+919999999999',
              role: 'CALLER',
            },
          }),
          { status: 200 },
        ),
      ),
    );
    const api = createSamvadApi('https://samvad.example/api/v1', fetchMock);

    const session = await api.verifyFirebasePhone(
      '+919999999999',
      'firebase-id-token',
      device,
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'https://samvad.example/api/v1/auth/otp/verify',
      expect.objectContaining({
        body: JSON.stringify({
          deviceFingerprint: device.deviceFingerprint,
          deviceName: device.deviceName,
          platform: device.platform,
          exchangeAttempt: 1,
          idToken: 'firebase-id-token',
          phoneNumber: '+919999999999',
        }),
        method: 'POST',
      }),
    );
    expect(session.tokens.accessToken).toBe('access-token');
  });

  it('preserves a backend validation message', async () => {
    const api = createSamvadApi(
      'https://samvad.example/api/v1',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ message: ['idToken must be valid'] }), {
            status: 401,
          }),
        ),
      ),
    );

    await expect(
      api.verifyFirebasePhone('+919999999999', 'bad-token', device),
    ).rejects.toMatchObject({
      code: null,
      message: 'idToken must be valid',
      status: 401,
    });
  });

  it('preserves stable rate-limit metadata from the backend', async () => {
    const api = createSamvadApi(
      'https://samvad.example/api/v1',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              code: 'OTP_RESEND_LIMIT_REACHED',
              message: 'Try again later.',
              retryAfterSeconds: 120,
            }),
            { status: 429 },
          ),
        ),
      ),
    );

    await expect(api.requestOtp('+919999999999')).rejects.toMatchObject({
      code: 'OTP_RESEND_LIMIT_REACHED',
      retryAfterSeconds: 120,
      status: 429,
    });
  });

  it('loads the Caller home data from the canonical Samvad endpoints', async () => {
    const responses = [
      [
        {
          avatarUrl: null,
          categories: ['Friendship'],
          displayName: 'Ananya',
          hostLevel: 'SILVER',
          id: 'host-1',
          languages: ['English', 'Hindi'],
          presence: 'ONLINE',
          rating: 4.8,
          ratingCount: 42,
          videoRatePerMinInr: 10,
          voiceRatePerMinInr: 5,
        },
      ],
      {
        cashBalanceInr: 100,
        cashBalancePaise: 10_000,
        promotionalBalanceInr: 25,
        promotionalBalancePaise: 2_500,
        totalUsableInr: 125,
        totalUsablePaise: 12_500,
        walletId: 'wallet-1',
      },
    ];
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(responses.shift()), { status: 200 }),
      ),
    );
    const api = createSamvadApi('https://samvad.example/api/v1', fetchMock);

    const [hosts, wallet] = await Promise.all([
      api.getDiscoveryHosts('access-token'),
      api.getWallet('access-token'),
    ]);

    expect(hosts[0]?.displayName).toBe('Ananya');
    expect(wallet.totalUsableInr).toBe(125);
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://samvad.example/api/v1/discovery/hosts',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://samvad.example/api/v1/wallet',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('rejects a successful HTTP response with an invalid auth payload', async () => {
    const api = createSamvadApi(
      'https://samvad.example/api/v1',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ accessToken: 'missing-fields' }), {
            status: 200,
          }),
        ),
      ),
    );

    await expect(api.refresh('refresh-token')).rejects.toEqual(
      new SamvadApiError('Samvad returned an invalid response.', 502),
    );
  });

  it('uses the canonical auth and KYC contracts for a complete Host flow', async () => {
    const tokens = {
      accessToken: 'access-token',
      refreshToken: 'refresh-token',
      tokenType: 'Bearer' as const,
    };
    const responses = [
      {
        profile: null,
        tokens,
        user: {
          id: 'host-1',
          isNewUser: true,
          isProfileComplete: false,
          phoneNumber: '+919999999999',
          role: 'CALLER',
        },
      },
      {
        profile: { displayName: 'Ananya' },
        tokens,
        user: {
          id: 'host-1',
          phoneNumber: '+919999999999',
          role: 'HOST',
        },
      },
      {
        objectKey: 'voice-intro/voice-1',
        publicUrl: 'https://media.example/voice-intro/voice-1',
        uploadUrl: 'https://uploads.example/voice-intro/voice-1',
      },
      {
        approved: false,
        message: 'Voice introduction submitted.',
        voiceIntroUrl: 'https://media.example/voice-intro/voice-1',
      },
      {
        isDigilockerVerified: false,
        kycStatus: 'DRAFT',
        message: 'DigiLocker KYC has not yet been initiated or completed.',
      },
      {
        authUrl: 'https://digilocker.example/authorize',
        expiresAt: '2026-10-29T14:00:00.000Z',
        instructions: 'Open DigiLocker.',
        isSandbox: true,
        state: 'state-1',
      },
      { verified: true },
      {
        isDigilockerVerified: true,
        kycStatus: 'KYC_VERIFIED',
        verifiedAt: '2026-10-29T13:45:00.000Z',
      },
      { success: true },
    ];
    const requests: { init?: RequestInit; url: string }[] = [];
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : input.url;
      requests.push({ init, url });
      if (url === 'file:///voice.m4a') {
        return Promise.resolve(new Response('voice-bytes', { status: 200 }));
      }
      if (url.startsWith('https://uploads.example/')) {
        return Promise.resolve(new Response(null, { status: 200 }));
      }
      return Promise.resolve(
        new Response(JSON.stringify(responses.shift()), { status: 200 }),
      );
    });
    const api = createSamvadApi('https://samvad.example/api/v1/', fetchMock);

    const provisional = await api.verifyFirebasePhone(
      '+919999999999',
      'firebase-id-token',
      device,
    );
    const registered = await api.registerHost(provisional.tokens.accessToken, {
      categories: ['Friendship'],
      displayName: 'Ananya',
      gender: 'FEMALE',
      languages: ['English', 'Hindi'],
    });
    const voiceUpload = await api.createVoiceUpload(
      registered.tokens.accessToken,
      'file:///voice.m4a',
    );
    await api.uploadVoiceRecording('file:///voice.m4a', voiceUpload.uploadUrl);
    await api.saveVoiceIntro(registered.tokens.accessToken, {
      voiceIntroDurationSeconds: 15,
      voiceIntroUrl: voiceUpload.publicUrl,
    });
    const initialKyc = await api.getKycStatus(registered.tokens.accessToken);
    const initiation = await api.initiateKyc(registered.tokens.accessToken);
    await api.simulateKyc(registered.tokens.accessToken);
    const verifiedKyc = await api.getKycStatus(registered.tokens.accessToken);
    await api.logout(registered.tokens.accessToken);

    expect(registered.user).toMatchObject({
      isNewUser: false,
      isProfileComplete: true,
      role: 'HOST',
    });
    expect(initialKyc.isDigilockerVerified).toBe(false);
    expect(initiation.isSandbox).toBe(true);
    expect(verifiedKyc.isDigilockerVerified).toBe(true);
    expect(
      requests
        .map(({ url }) => url.replace('https://samvad.example/api/v1/', ''))
        .filter(
          (url) =>
            !url.startsWith('file:') &&
            !url.startsWith('https://uploads.example/'),
        ),
    ).toEqual([
      'auth/otp/verify',
      'auth/register/host',
      'storage/presigned-upload-url',
      'hosts/voice-intro',
      'verification/digilocker/status',
      'verification/digilocker/initiate',
      'verification/digilocker/simulate',
      'verification/digilocker/status',
      'auth/logout',
    ]);
    expect(new Headers(requests[1]?.init?.headers).get('Authorization')).toBe(
      'Bearer access-token',
    );
    const registrationBody = requests[1]?.init?.body;
    const issuance = requests.find(({ url }) =>
      url.endsWith('/storage/presigned-upload-url'),
    );
    const issuanceBody = issuance?.init?.body;
    if (typeof issuanceBody !== 'string')
      throw new Error('Expected a JSON issuance body');
    expect(JSON.parse(issuanceBody)).toEqual({
      prefix: 'voice-intro',
      contentType: 'audio/mp4',
      byteLength: 11,
    });
    if (typeof registrationBody !== 'string') {
      throw new Error('Expected a JSON registration request body.');
    }
    expect(JSON.parse(registrationBody)).toEqual({
      ageConfirmed: true,
      categories: ['Friendship'],
      displayName: 'Ananya',
      gender: 'FEMALE',
      languages: ['English', 'Hindi'],
    });
  });
});
