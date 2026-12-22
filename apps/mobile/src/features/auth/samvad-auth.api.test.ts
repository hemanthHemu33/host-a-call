import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type UploadCallOptions = {
  fieldName?: string;
  headers?: Record<string, string>;
  httpMethod?: string;
  mimeType?: string;
  parameters?: Record<string, string>;
  signal?: AbortSignal;
  uploadType?: number;
};

type UploadResultStub = {
  body: string;
  headers: Record<string, string>;
  status: number;
};

const fileUploadMock = vi.hoisted(() =>
  vi.fn<
    (url: string, options: UploadCallOptions) => Promise<UploadResultStub>
  >(),
);

vi.mock('expo-file-system', () => ({
  File: class MockFile {
    exists: boolean;
    name: string;
    size: number;
    type: string;
    uri: string;

    constructor(uri: string) {
      this.uri = uri;
      this.exists = !uri.includes('missing');
      this.name = uri.split('/').pop() ?? '';
      this.size = uri.includes('oversized')
        ? 10 * 1024 * 1024 + 1
        : this.exists
          ? 8
          : 0;
      this.type = uri.endsWith('.png') ? 'image/png' : 'audio/mp4';
    }

    upload(url: string, options: UploadCallOptions) {
      return fileUploadMock(url, options);
    }
  },
  UploadType: {
    BINARY_CONTENT: 0,
    MULTIPART: 1,
  },
}));

import {
  createSamvadVoiceUpload,
  createSamvadPaymentOrder,
  getSamvadCallHistory,
  getSamvadCallHistoryDetail,
  getSamvadCallerWallet,
  getSamvadDiscoveryHosts,
  getSamvadDiscoveryHostsPage,
  getSamvadHostApplicationStatus,
  registerSamvadCaller,
  registerSamvadHost,
  getSamvadHostCallHistory,
  getSamvadHostCallHistoryDetail,
  getSamvadHostProfile,
  getSamvadHostPayoutMethods,
  getSamvadCallerProfile,
  updateSamvadCallerProfile,
  addSamvadHostPendingBank,
  removeSamvadHostUnverifiedBank,
  verifySamvadHostBank,
  getSamvadHostProfileOptions,
  getSamvadWalletTransactions,
  getSamvadWalletTransactionPage,
  getSamvadWalletTransactionDetail,
  logoutSamvadSession,
  uploadSamvadKycDocument,
  uploadSamvadVoiceRecording,
  verifySamvadPayment,
  verifyFirebasePhoneIdentity,
  updateSamvadHostProfile,
  setSamvadHostPrimaryBank,
  saveSamvadHostPendingUpi,
  refreshSamvadHostBankVerification,
  verifySamvadHostUpi,
  refreshSamvadHostUpiVerification,
  requestSamvadApi,
  requestSamvadCallFromHistory,
} from './samvad-auth.api';

describe('Samvad read request lifecycle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('posts an authenticated request for the selected call and validates the result', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(new Response('{"success":true}'));
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      requestSamvadCallFromHistory('host-token', 'call/one'),
    ).resolves.toEqual({ success: true });
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      '/calls/history/call%2Fone/request-call',
    );
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(
      (fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>)
        .Authorization,
    ).toBe('Bearer host-token');
    await expect(
      requestSamvadCallFromHistory('host-token', ''),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(['fetch', 'body'])(
    'bounds a stalled %s and aborts the read',
    async (stage) => {
      let transportSignal: AbortSignal | null | undefined;
      const pending = new Promise<Response>(() => undefined);
      const response = new Response('{}');
      if (stage === 'body')
        vi.spyOn(response, 'text').mockReturnValue(
          new Promise(() => undefined),
        );
      const fetchMock = vi.fn((_url: unknown, init?: RequestInit) => {
        transportSignal = init?.signal;
        return stage === 'fetch' ? pending : Promise.resolve(response);
      });
      vi.stubGlobal('fetch', fetchMock);
      const result = requestSamvadApi({
        method: 'GET',
        path: 'calls/history',
      }).then(
        () => 'unexpected success',
        (error: unknown) => error,
      );
      await vi.advanceTimersByTimeAsync(15_000);
      expect(
        await Promise.race([result, Promise.resolve('still pending')]),
      ).toMatchObject({
        message: 'The request timed out. Check your connection and try again.',
      });
      expect(transportSignal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('rejects cancellation promptly even when fetch ignores its signal', async () => {
    let transportSignal: AbortSignal | null | undefined;
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: unknown, init?: RequestInit) => {
        transportSignal = init?.signal;
        return new Promise<Response>(() => undefined);
      }),
    );
    const result = requestSamvadApi({
      method: 'GET',
      path: 'hosts/rank',
      signal: controller.signal,
    }).then(
      () => 'unexpected success',
      (error: unknown) => error,
    );
    controller.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(
      await Promise.race([result, Promise.resolve('still pending')]),
    ).toMatchObject({ name: 'AbortError' });
    expect(transportSignal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not begin transport for an already cancelled read', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    controller.abort();
    await expect(
      requestSamvadApi({
        method: 'GET',
        path: 'hosts/rank',
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores a late success after timeout and allows an independent retry', async () => {
    let complete!: (response: Response) => void;
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            complete = resolve;
          }),
      )
      .mockImplementationOnce(() =>
        Promise.resolve(new Response('{"retried":true}')),
      );
    vi.stubGlobal('fetch', fetchMock);
    const result = requestSamvadApi({
      method: 'GET',
      path: 'calls/history',
    }).then(
      () => 'unexpected success',
      (error: unknown) => error,
    );
    await vi.advanceTimersByTimeAsync(15_000);
    expect(
      await Promise.race([result, Promise.resolve('still pending')]),
    ).toBeInstanceOf(Error);
    const late = new Response('{"late":true}');
    const readLateBody = vi.spyOn(late, 'text');
    complete(late);
    await vi.advanceTimersByTimeAsync(0);
    expect(readLateBody).not.toHaveBeenCalled();
    await expect(
      requestSamvadApi({ method: 'GET', path: 'calls/history' }),
    ).resolves.toEqual({ retried: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([200, 503])(
    'releases timers and caller listeners after status %s',
    async (status) => {
      const controller = new AbortController();
      const remove = vi.spyOn(controller.signal, 'removeEventListener');
      vi.stubGlobal(
        'fetch',
        vi.fn(() =>
          Promise.resolve(
            new Response('{"message":"Synthetic result"}', { status }),
          ),
        ),
      );
      const result = requestSamvadApi({
        method: 'GET',
        path: 'calls/history',
        signal: controller.signal,
      });
      if (status === 200)
        await expect(result).resolves.toEqual({ message: 'Synthetic result' });
      else
        await expect(result).rejects.toMatchObject({
          status: 503,
          message: 'Synthetic result',
        });
      expect(vi.getTimerCount()).toBe(0);
      expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
    },
  );

  it.each([
    {
      name: 'Caller history',
      load: (signal: AbortSignal) =>
        getSamvadCallHistory('synthetic-token', undefined, signal),
    },
    {
      name: 'Host history',
      load: (signal: AbortSignal) =>
        getSamvadHostCallHistory('synthetic-token', undefined, signal),
    },
    {
      name: 'Caller detail',
      load: (signal: AbortSignal) =>
        getSamvadCallHistoryDetail('synthetic-token', 'legacy-call', signal),
    },
    {
      name: 'Host detail',
      load: (signal: AbortSignal) =>
        getSamvadHostCallHistoryDetail(
          'synthetic-token',
          'legacy-call',
          signal,
        ),
    },
    {
      name: 'Discovery hosts',
      load: (signal: AbortSignal) =>
        getSamvadDiscoveryHosts('synthetic-token', signal),
    },
    {
      name: 'Discovery page',
      load: (signal: AbortSignal) =>
        getSamvadDiscoveryHostsPage('synthetic-token', {}, undefined, signal),
    },
  ])(
    'preserves caller cancellation through $name and its child signal',
    async ({ load }) => {
      const controller = new AbortController();
      let transportSignal: AbortSignal | null | undefined;
      vi.stubGlobal(
        'fetch',
        vi.fn((_url: unknown, init?: RequestInit) => {
          transportSignal = init?.signal;
          return new Promise<Response>(() => undefined);
        }),
      );
      const result = load(controller.signal).then(
        () => 'unexpected success',
        (error: unknown) => error,
      );
      expect(transportSignal?.aborted).toBe(false);
      controller.abort();
      await vi.advanceTimersByTimeAsync(0);
      expect(
        await Promise.race([result, Promise.resolve('still pending')]),
      ).toMatchObject({ name: 'AbortError' });
      expect(transportSignal?.aborted).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each(['POST', 'PATCH', 'DELETE'] as const)(
    'preserves %s transport and mutation timing',
    async (method) => {
      const controller = new AbortController();
      let complete!: (response: Response) => void;
      const fetchMock = vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            complete = resolve;
          }),
      );
      vi.stubGlobal('fetch', fetchMock);
      const result = requestSamvadApi({
        method,
        path: 'synthetic-mutation',
        body: { unchanged: true },
        signal: controller.signal,
      });
      await vi.advanceTimersByTimeAsync(15_001);
      expect(controller.signal.aborted).toBe(false);
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/synthetic-mutation'),
        expect.objectContaining({
          method,
          signal: controller.signal,
          body: JSON.stringify({ unchanged: true }),
        }),
      );
      expect(vi.getTimerCount()).toBe(0);
      complete(new Response('{"completed":true}'));
      await expect(result).resolves.toEqual({ completed: true });
    },
  );
});

describe('Samvad Host profile contract', () => {
  it.each([
    'add',
    'remove',
    'bank-verify',
    'bank-refresh',
    'upi-verify',
    'upi-refresh',
  ])(
    'forwards private cache policy and cancellation for %s',
    async (action) => {
      const controller = new AbortController();
      const body =
        action === 'add' || action === 'remove'
          ? {
              banks: [],
              upiId: '',
              upiStatus: 'NOT_SET',
              ...(action === 'add'
                ? { createdBankId: '11111111-1111-4111-8111-111111111111' }
                : {}),
            }
          : { status: 'PENDING_VERIFICATION' };
      const fetchMock = vi
        .fn<
          (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
        >()
        .mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      if (action === 'add')
        await addSamvadHostPendingBank(
          'host-token',
          {
            holderName: 'Synthetic Host',
            bankName: 'Test Bank',
            accountNumber: '123456789012',
            ifsc: 'TEST0001234',
          },
          controller.signal,
        );
      if (action === 'remove')
        await removeSamvadHostUnverifiedBank(
          'host-token',
          'saved-bank',
          controller.signal,
        );
      if (action === 'bank-verify')
        await verifySamvadHostBank(
          'host-token',
          'saved-bank',
          '123456789012',
          controller.signal,
        );
      if (action === 'bank-refresh')
        await refreshSamvadHostBankVerification(
          'host-token',
          'saved-bank',
          controller.signal,
        );
      if (action === 'upi-verify')
        await verifySamvadHostUpi('host-token', controller.signal);
      if (action === 'upi-refresh')
        await refreshSamvadHostUpiVerification('host-token', controller.signal);
      expect(fetchMock.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
      expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe('no-store');
    },
  );
  const response = {
    user: { id: 'host-1', role: 'HOST' },
    profile: {
      displayName: 'Asha',
      avatarUrl: 'asset://connecto/customer-avatar/female/01',
      gender: 'FEMALE',
      stateCity: 'Pune',
      payoutUpiId: '',
      payoutUpiStatus: 'NOT_SET',
      bio: 'Hello',
      languages: ['Telugu'],
      categories: ['Friendship'],
      status: 'APPROVED',
      currentLevel: 'STARTER',
      joinedAt: '2026-11-01T00:00:00.000Z',
      rating: null,
      ratingCount: 0,
      voiceRatePerMinInr: 5,
      videoRatePerMinInr: 10,
    },
  };
  afterEach(() => vi.unstubAllGlobals());

  it('loads and validates the authenticated Host profile', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(
        new Response(JSON.stringify(response), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(getSamvadHostProfile('host-token')).resolves.toMatchObject(
      response,
    );
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/auth/me');
    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe('no-store');
  });

  it('rejects a Caller payload and does not treat it as a Host', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ...response,
            user: { id: 'caller-1', role: 'CALLER' },
          }),
          { status: 200 },
        ),
      ),
    );
    await expect(getSamvadHostProfile('caller-token')).rejects.toThrow();
  });

  it('writes the Host fields through the authenticated profile API', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValue(
        new Response(JSON.stringify(response), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    await updateSamvadHostProfile('host-token', {
      displayName: 'Asha',
      bio: 'Hello',
      languages: ['Telugu'],
      categories: ['Friendship'],
    });
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toContain('/auth/me');
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(init?.body as string)).toMatchObject({
      hostBio: 'Hello',
      hostLanguages: ['Telugu'],
      hostCategories: ['Friendship'],
    });
  });

  it('loads allowed languages from the backend', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ languages: ['English', 'Telugu'] }), {
          status: 200,
        }),
      ),
    );
    await expect(getSamvadHostProfileOptions('host-token')).resolves.toEqual({
      languages: ['English', 'Telugu'],
    });
  });
  it('forwards cancellation and private caching for Host profile writes', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(response), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    await updateSamvadHostProfile(
      'host-token',
      { displayName: 'Asha', languages: ['Telugu'] },
      controller.signal,
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/me'),
      expect.objectContaining({
        method: 'PATCH',
        signal: controller.signal,
        cache: 'no-store',
      }),
    );
  });
  it.each(['primary', 'upi'] as const)(
    'forwards cancellation for the profile payout %s operation',
    async (action) => {
      const payout = {
        banks: [],
        upiId: 'synthetic@bank',
        upiStatus: 'PENDING_VERIFICATION',
      };
      const fetchMock = vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify(payout), { status: 200 }),
        );
      vi.stubGlobal('fetch', fetchMock);
      const controller = new AbortController();
      if (action === 'primary')
        await setSamvadHostPrimaryBank(
          'host-token',
          '11111111-1111-4111-8111-111111111111',
          controller.signal,
        );
      else
        await saveSamvadHostPendingUpi(
          'host-token',
          'synthetic@bank',
          controller.signal,
        );
      expect(fetchMock).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          method: 'PATCH',
          signal: controller.signal,
          cache: 'no-store',
        }),
      );
    },
  );
});

describe('Samvad KYC document upload', () => {
  beforeEach(() => {
    fileUploadMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('streams the selected image with the native multipart uploader', async () => {
    fileUploadMock.mockResolvedValue({
      body: JSON.stringify({ uploaded: true }),
      headers: {},
      status: 200,
    });

    await expect(
      uploadSamvadKycDocument('access-token', {
        cropLabel: 'Identity photo ready',
        localUri: 'file:///mock/978.png',
        previewUri: 'file:///mock/978.png',
        sourceName: '978.png',
      }),
    ).resolves.toEqual({ uploaded: true });

    const [url, options] = fileUploadMock.mock.calls[0] ?? [];

    expect(url).toContain('/hosts/application/id-document');
    expect(options).toMatchObject({
      fieldName: 'document',
      headers: { Authorization: 'Bearer access-token' },
      httpMethod: 'POST',
      mimeType: 'image/png',
      parameters: { consent: 'true' },
      uploadType: 1,
    });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it('fails clearly when the selected local image cannot be read', async () => {
    await expect(
      uploadSamvadKycDocument('access-token', {
        cropLabel: 'Identity photo ready',
        localUri: 'file:///mock/missing.jpg',
        previewUri: 'file:///mock/missing.jpg',
        sourceName: 'missing.jpg',
      }),
    ).rejects.toThrow(
      'The selected identity document could not be read. Choose it again.',
    );
    expect(fileUploadMock).not.toHaveBeenCalled();
  });

  it('streams a voice recording directly to its presigned URL', async () => {
    fileUploadMock.mockResolvedValue({ body: '', headers: {}, status: 200 });

    await expect(
      uploadSamvadVoiceRecording(
        'file:///mock/voice-intro.m4a',
        'https://storage.example.test/signed-upload',
      ),
    ).resolves.toBeUndefined();

    const [url, options] = fileUploadMock.mock.calls[0] ?? [];

    expect(url).toBe('https://storage.example.test/signed-upload');
    expect(options).toMatchObject({
      headers: { 'Content-Type': 'audio/mp4' },
      httpMethod: 'PUT',
      mimeType: 'audio/mp4',
      uploadType: 0,
    });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends the exact local recording size before requesting a signed upload', async () => {
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            uploadUrl: 'https://storage.example.test/signed',
            publicUrl: 'https://media.example.test/voice',
            objectKey: 'owned',
          }),
          { status: 201 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await createSamvadVoiceUpload('access-token', 'file:///voice.m4a');
    const options = fetchMock.mock.calls[0] as unknown as [
      RequestInfo,
      RequestInit,
    ];
    const body = options[1].body;
    if (typeof body !== 'string')
      throw new Error('Expected a JSON issuance body');
    expect(JSON.parse(body)).toEqual({
      prefix: 'voice-intro',
      contentType: 'audio/mp4',
      byteLength: 8,
    });
  });

  it.each(['file:///missing.m4a', 'file:///oversized.m4a'])(
    'does not issue a signed URL for an invalid local recording %s',
    async (uri) => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      await expect(
        createSamvadVoiceUpload('access-token', uri),
      ).rejects.toThrow();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('rejects oversized voice recordings before starting a network upload', async () => {
    await expect(
      uploadSamvadVoiceRecording(
        'file:///oversized.m4a',
        'https://storage.example.test/upload',
      ),
    ).rejects.toThrow('larger than 10 MB');
    expect(fileUploadMock).not.toHaveBeenCalled();
  });

  it('sends the installation fingerprint and push token during OTP verification', async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(JSON.stringify({ profile: null, tokens: {}, user: {} }), {
          status: 201,
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await verifyFirebasePhoneIdentity({
      deviceFingerprint: 'install-device-123456',
      fcmToken: 'fcm-device-token-123456',
      idToken: 'firebase-token',
      phoneNumber: '+918522871775',
    });

    const requestBody = fetchMock.mock.calls[0]?.[1]?.body;

    expect(typeof requestBody).toBe('string');
    if (typeof requestBody !== 'string') {
      throw new TypeError('Expected the request body to be JSON.');
    }

    expect(JSON.parse(requestBody) as unknown).toEqual({
      deviceFingerprint: 'install-device-123456',
      fcmToken: 'fcm-device-token-123456',
      idToken: 'firebase-token',
      phoneNumber: '+918522871775',
    });
  });

  it('sends the declared DOB and referral attribution for both registrations', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify({}), { status: 201 })),
      );
    vi.stubGlobal('fetch', fetchMock);
    await registerSamvadCaller('access', {
      conversationIntents: ['Casual Conversation'],
      dateOfBirthIso: '2000-01-01',
      displayName: 'Caller',
      preferredLanguages: ['English'],
      referralCode: 'samvad-test',
    });
    await registerSamvadHost('access', {
      categories: ['Casual Conversation'],
      dateOfBirthIso: '2000-01-01',
      displayName: 'Host',
      languages: ['English'],
      referralCode: 'samvad-test',
    });
    expect(
      JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string),
    ).toMatchObject({
      ageConfirmed: true,
      dateOfBirthIso: '2000-01-01',
      referralCode: 'samvad-test',
    });
    expect(
      JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string),
    ).toMatchObject({
      ageConfirmed: true,
      dateOfBirthIso: '2000-01-01',
      referralCode: 'samvad-test',
    });
  });

  it('does not use a cached host application status response', async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            rejectionReason: 'Identity image is unclear.',
            status: 'REJECTED',
            updatedAt: '2026-11-09T14:42:35.401Z',
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await getSamvadHostApplicationStatus('access-token');

    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe('no-store');
  });

  it('requests validated discovery hosts with caller authentication and cancellation', async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(
          JSON.stringify([
            {
              avatarUrl: null,
              categories: ['Relationship'],
              displayName: 'Anjali',
              hostLevel: 'PRO',
              id: 'host-1',
              languages: ['Telugu'],
              presence: 'ONLINE',
              rating: 4.8,
              ratingCount: 24,
              videoRatePerMinInr: 10,
              voiceIntroUrl: null,
              voiceRatePerMinInr: 5,
            },
          ]),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    await expect(
      getSamvadDiscoveryHosts('caller-access-token', controller.signal),
    ).resolves.toHaveLength(1);

    const [requestInput, requestInit] = fetchMock.mock.calls[0] ?? [];

    expect(typeof requestInput).toBe('string');
    if (typeof requestInput !== 'string') {
      throw new TypeError('Expected a URL string.');
    }

    expect(requestInput).toContain('/discovery/hosts');
    expect(requestInit?.cache).toBe('no-store');
    expect(requestInit?.signal).toBeInstanceOf(AbortSignal);
    expect(
      (requestInit?.headers as Record<string, string> | undefined)
        ?.Authorization,
    ).toBe('Bearer caller-access-token');
  });

  it('encodes authenticated paged discovery filters and rejects a stalled cursor', async () => {
    const cursor = '111111111111111111111111';
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(JSON.stringify({ hosts: [], nextCursor: cursor }), {
          status: 200,
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    await expect(
      getSamvadDiscoveryHostsPage(
        'caller-access-token',
        { intent: 'Advice & support', hostLevel: 'PRO', onlineOnly: true },
        undefined,
        controller.signal,
      ),
    ).resolves.toEqual({ hosts: [], nextCursor: cursor });
    const [input, init] = fetchMock.mock.calls[0];
    if (typeof input !== 'string')
      throw new TypeError('Expected a URL string.');
    const url = new URL(input);
    expect(url.pathname).toContain('/discovery/hosts/page');
    expect(url.searchParams.get('intent')).toBe('Advice & support');
    expect(url.searchParams.get('hostLevel')).toBe('PRO');
    expect(url.searchParams.get('onlineOnly')).toBe('true');
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      'Bearer caller-access-token',
    );
    await expect(
      getSamvadDiscoveryHostsPage('caller-access-token', {}, cursor),
    ).rejects.toThrow();
  });

  it('loads an authenticated reverse Host range and rejects missing or stalled reverse cursors', async () => {
    const before = '333333333333333333333333',
      previousCursor = '111111111111111111111111';
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            hosts: [],
            nextCursor: '222222222222222222222222',
            previousCursor,
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    await expect(
      getSamvadDiscoveryHostsPage(
        'caller-access-token',
        { language: 'English' },
        undefined,
        controller.signal,
        before,
      ),
    ).resolves.toMatchObject({ previousCursor });
    const [input, init] = fetchMock.mock.calls[0];
    if (typeof input !== 'string')
      throw new TypeError('Expected a URL string.');
    const url = new URL(input);
    expect(url.searchParams.get('before')).toBe(before);
    expect(url.searchParams.has('after')).toBe(false);
    expect(url.searchParams.get('language')).toBe('English');
    expect(init?.cache).toBe('no-store');
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect((init?.headers as Record<string, string>).Authorization).toBe(
      'Bearer caller-access-token',
    );
    for (const cursor of [undefined, before, '444444444444444444444444', '!']) {
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            hosts: [],
            nextCursor: null,
            previousCursor: cursor,
          }),
          { status: 200 },
        ),
      );
      await expect(
        getSamvadDiscoveryHostsPage(
          'caller-access-token',
          {},
          undefined,
          undefined,
          before,
        ),
      ).rejects.toThrow();
    }
  });

  it('rejects invalid and simultaneous Host cursors before sending a request', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const cursor = '111111111111111111111111';
    await expect(
      getSamvadDiscoveryHostsPage('caller-access-token', {}, 'bad'),
    ).rejects.toThrow();
    await expect(
      getSamvadDiscoveryHostsPage(
        'caller-access-token',
        {},
        undefined,
        undefined,
        'bad',
      ),
    ).rejects.toThrow();
    await expect(
      getSamvadDiscoveryHostsPage(
        'caller-access-token',
        {},
        cursor,
        undefined,
        cursor,
      ),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('validates caller history pages and detail with authenticated uncached requests', async () => {
    const item = {
      amountKind: 'CALLER_CHARGE',
      amountPaise: 500,
      endedAt: '2026-11-12T00:00:00.000Z',
      isRefunded: false,
      peerDisplayName: 'Host',
      peerId: 'host-id',
      requestedAt: '2026-11-11T23:59:00.000Z',
      sessionId: 'call-id',
      state: 'ENDED',
      videoSeconds: 0,
      voiceSeconds: 60,
    };
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [item],
            nextCursor: '999999999999999999999999',
          }),
          {
            status: 200,
          },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(item), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      getSamvadCallHistory('caller-token', 'aaaaaaaaaaaaaaaaaaaaaaaa'),
    ).resolves.toMatchObject({ items: [item] });
    await expect(
      getSamvadCallHistoryDetail('caller-token', 'call-id'),
    ).resolves.toMatchObject(item);
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      '/calls/history?limit=20&before=aaaaaaaaaaaaaaaaaaaaaaaa',
    );
    expect(fetchMock.mock.calls[1]?.[0]).toContain('/calls/history/call-id');
    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe('no-store');
    expect(
      (fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>)
        .Authorization,
    ).toBe('Bearer caller-token');
  });

  it.each([
    {
      role: 'caller',
      load: getSamvadCallHistoryDetail,
      amountKind: 'CALLER_CHARGE',
    },
    {
      role: 'host',
      load: getSamvadHostCallHistoryDetail,
      amountKind: 'HOST_EARNINGS',
    },
  ])(
    'binds $role history details to the requested legacy-compatible identity',
    async ({ load, amountKind }) => {
      const item = {
        sessionId: 'different-call',
        amountKind,
        amountPaise: 300,
        endedAt: null,
        isRefunded: false,
        peerDisplayName: 'Peer',
        peerId: 'peer',
        requestedAt: '2026-11-12T00:00:00.000Z',
        state: 'MISSED',
        videoSeconds: 0,
        voiceSeconds: 0,
      };
      const fetchMock = vi
        .fn()
        .mockResolvedValue(new Response(JSON.stringify(item), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      await expect(load('synthetic-token', 'requested-call')).rejects.toThrow();
    },
  );

  it.each([
    { role: 'caller', load: getSamvadCallHistoryDetail },
    { role: 'host', load: getSamvadHostCallHistoryDetail },
  ])(
    'rejects out-of-contract $role detail identities before transport',
    async ({ load }) => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      for (const id of ['', 'x'.repeat(101)]) {
        await expect(load('synthetic-token', id)).rejects.toThrow();
      }
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      role: 'caller',
      load: getSamvadCallHistoryDetail,
      amountKind: 'CALLER_CHARGE',
    },
    {
      role: 'host',
      load: getSamvadHostCallHistoryDetail,
      amountKind: 'HOST_EARNINGS',
    },
  ])(
    'preserves a 100-character legacy $role call identity and cancellation',
    async ({ load, amountKind }) => {
      const id = `legacy_${'x'.repeat(93)}`;
      const item = {
        sessionId: id,
        amountKind,
        amountPaise: 0,
        endedAt: null,
        isRefunded: false,
        peerDisplayName: 'Peer',
        peerId: 'peer',
        requestedAt: '2026-11-12T00:00:00.000Z',
        state: 'MISSED',
        videoSeconds: 0,
        voiceSeconds: 0,
      };
      const fetchMock = vi
        .fn<
          (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
        >()
        .mockResolvedValue(new Response(JSON.stringify(item), { status: 200 }));
      vi.stubGlobal('fetch', fetchMock);
      const controller = new AbortController();
      await expect(
        load('synthetic-token', id, controller.signal),
      ).resolves.toMatchObject(item);
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining(`/calls/history/${id}`),
        expect.objectContaining({
          cache: 'no-store',
        }),
      );
      expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    },
  );

  it('rejects a successful history response with invalid call data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            items: [{ sessionId: 'call-id' }],
            nextCursor: null,
          }),
          { status: 200 },
        ),
      ),
    );

    await expect(getSamvadCallHistory('caller-token')).rejects.toThrow();
  });

  it.each([
    { role: 'caller', load: getSamvadCallHistory, amountKind: 'CALLER_CHARGE' },
    {
      role: 'host',
      load: getSamvadHostCallHistory,
      amountKind: 'HOST_EARNINGS',
    },
  ])(
    'loads and validates newer $role history without accepting bad cursor progress',
    async ({ load, amountKind }) => {
      const item = {
        amountKind,
        amountPaise: 500,
        endedAt: '2026-11-21T00:01:00.000Z',
        isRefunded: false,
        peerDisplayName: 'Peer',
        peerId: 'peer-id',
        requestedAt: '2026-11-21T00:00:00.000Z',
        sessionId: 'owned-call',
        state: 'ENDED',
        videoSeconds: 0,
        voiceSeconds: 60,
      };
      const payload = {
        items: [item],
        nextCursor: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        previousCursor: 'cccccccccccccccccccccccc',
      };
      const fetch = vi.fn<
        (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
      >(() =>
        Promise.resolve(new Response(JSON.stringify(payload), { status: 200 })),
      );
      vi.stubGlobal('fetch', fetch);
      const controller = new AbortController();
      await expect(
        load(
          'synthetic-token',
          undefined,
          controller.signal,
          'BBBBBBBBBBBBBBBBBBBBBBBB',
        ),
      ).resolves.toMatchObject(payload);
      expect(fetch.mock.calls[0][0]).toContain(
        '/calls/history?limit=20&after=bbbbbbbbbbbbbbbbbbbbbbbb',
      );
      expect(fetch.mock.calls[0][1]).toMatchObject({
        signal: controller.signal,
        cache: 'no-store',
        headers: { Authorization: 'Bearer synthetic-token' },
      });
      await expect(
        load(
          'synthetic-token',
          'aaaaaaaaaaaaaaaaaaaaaaaa',
          undefined,
          'bbbbbbbbbbbbbbbbbbbbbbbb',
        ),
      ).rejects.toThrow();
      expect(fetch).toHaveBeenCalledOnce();
      for (const previousCursor of [
        undefined,
        'aaaaaaaaaaaaaaaaaaaaaaaa',
        'bbbbbbbbbbbbbbbbbbbbbbbb',
        '!',
      ]) {
        fetch.mockResolvedValueOnce(
          new Response(JSON.stringify({ ...payload, previousCursor }), {
            status: 200,
          }),
        );
        await expect(
          load(
            'synthetic-token',
            undefined,
            undefined,
            'bbbbbbbbbbbbbbbbbbbbbbbb',
          ),
        ).rejects.toThrow();
      }
      fetch.mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ...payload, items: Array(21).fill(item) }),
          { status: 200 },
        ),
      );
      await expect(load('synthetic-token')).rejects.toThrow();
    },
  );

  it('validates host earnings history and detail without accepting caller charges', async () => {
    const item = {
      amountKind: 'HOST_EARNINGS',
      amountPaise: 300,
      endedAt: '2026-11-12T00:00:00.000Z',
      isRefunded: false,
      peerDisplayName: 'Caller',
      peerId: 'caller-id',
      requestedAt: '2026-11-11T23:59:00.000Z',
      sessionId: 'host-call',
      state: 'ENDED',
      videoSeconds: 0,
      voiceSeconds: 60,
    };
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [item], nextCursor: null }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(item), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [{ ...item, amountKind: 'CALLER_CHARGE' }],
            nextCursor: null,
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getSamvadHostCallHistory('host-token')).resolves.toMatchObject(
      { items: [item] },
    );
    await expect(
      getSamvadHostCallHistoryDetail('host-token', 'host-call'),
    ).resolves.toMatchObject(item);
    await expect(getSamvadHostCallHistory('host-token')).rejects.toThrow();
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/calls/history?limit=20');
    expect(fetchMock.mock.calls[1]?.[0]).toContain('/calls/history/host-call');
    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe('no-store');
    expect(
      (fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>)
        .Authorization,
    ).toBe('Bearer host-token');
  });

  it('loads authenticated wallet balance and immutable ledger data without caching', async () => {
    const responses = [
      {
        cashBalancePaise: 2_000,
        customerId: 'caller_1',
        promotionalBalancePaise: 1_500,
        promotionalExpiresAt: '2026-12-11T00:00:00.000Z',
        totalUsablePaise: 3_500,
        walletId: 'wallet_1',
      },
      [
        {
          amountPaise: 1_500,
          metadata: { purpose: 'CALLER_WELCOME_BONUS' },
          referenceId: 'CALLER_WELCOME_BONUS',
          referenceType: 'PROMO',
          status: 'COMPLETED',
          timestamp: '2026-11-11T00:00:00.000Z',
          transactionId: 'tx_1',
          type: 'PROMO_CREDIT',
        },
      ],
    ];
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(JSON.stringify(responses.shift()), { status: 200 }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(getSamvadCallerWallet('access-token')).resolves.toMatchObject({
      totalUsablePaise: 3_500,
    });
    await expect(
      getSamvadWalletTransactions('access-token'),
    ).resolves.toMatchObject([{ type: 'PROMO_CREDIT' }]);

    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe('no-store');
    expect(fetchMock.mock.calls[1]?.[1]?.cache).toBe('no-store');
    const transactionsUrl = fetchMock.mock.calls[1]?.[0];
    expect(typeof transactionsUrl).toBe('string');
    if (typeof transactionsUrl !== 'string') {
      throw new TypeError('Expected a URL string.');
    }
    expect(transactionsUrl).toContain('/wallet/transactions?limit=100&skip=0');
  });

  it('validates paged wallet history and opens an old transaction by its owned ID', async () => {
    const entry = {
      amountPaise: -500,
      metadata: {},
      referenceId: 'call_1',
      referenceType: 'CALL',
      status: 'COMPLETED',
      timestamp: '2026-11-11T00:00:00.000Z',
      transactionId: 'tx_old',
      type: 'CALL_DEBIT',
    };
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [entry],
            nextCursor: '690000000000000000000001',
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(entry), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ...entry, type: 'ACCOUNT_CLOSURE_FORFEITURE' }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    const signal = new AbortController().signal;
    await expect(
      getSamvadWalletTransactionPage(
        'caller-token',
        '690000000000000000000002',
        signal,
      ),
    ).resolves.toMatchObject({ items: [entry] });
    await expect(
      getSamvadWalletTransactionDetail('caller-token', 'tx_old', signal),
    ).resolves.toMatchObject(entry);
    await expect(
      getSamvadWalletTransactionDetail('caller-token', 'tx_closed', signal),
    ).resolves.toMatchObject({ type: 'ACCOUNT_CLOSURE_FORFEITURE' });
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      '/wallet/transactions/page?limit=20&before=690000000000000000000002',
    );
    expect(fetchMock.mock.calls[1]?.[0]).toContain(
      '/wallet/transactions/tx_old',
    );
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      cache: 'no-store',
      signal,
    });
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
      cache: 'no-store',
      signal,
    });
  });

  it('creates and verifies a Razorpay order using the exact signed tuple', async () => {
    const responses = [
      {
        amountInr: 20,
        amountPaise: 2_000,
        currency: 'INR',
        customerId: 'caller_1',
        orderId: 'order_1',
        paymentProvider: 'RAZORPAY',
        razorpayKeyId: 'rzp_test_public',
        status: 'CREATED',
      },
      {
        amountInr: 20,
        amountPaise: 2_000,
        currency: 'INR',
        customerId: 'caller_1',
        orderId: 'order_1',
        paymentId: 'pay_1',
        paymentProvider: 'RAZORPAY',
        status: 'CAPTURED',
        success: true,
      },
    ];
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(JSON.stringify(responses.shift()), { status: 201 }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      createSamvadPaymentOrder('access-token', 20),
    ).resolves.toMatchObject({ orderId: 'order_1' });
    await expect(
      verifySamvadPayment('access-token', {
        orderId: 'order_1',
        paymentId: 'pay_1',
        signature: 'a'.repeat(64),
      }),
    ).resolves.toMatchObject({ status: 'CAPTURED', success: true });

    const createBody = fetchMock.mock.calls[0]?.[1]?.body;
    const verifyBody = fetchMock.mock.calls[1]?.[1]?.body;
    if (typeof createBody !== 'string' || typeof verifyBody !== 'string') {
      throw new TypeError('Expected JSON request bodies.');
    }
    expect(JSON.parse(createBody) as unknown).toEqual({
      amountInr: 20,
    });
    expect(JSON.parse(verifyBody) as unknown).toEqual({
      orderId: 'order_1',
      paymentId: 'pay_1',
      signature: 'a'.repeat(64),
    });
  });

  it('forwards a cancellation signal when signing out', async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() => Promise.resolve(new Response(JSON.stringify({ success: true }))));
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();

    await expect(
      logoutSamvadSession('access-token', controller.signal),
    ).resolves.toEqual({ success: true });
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      signal: controller.signal,
    });
  });
});

describe('Samvad Host payout methods contract', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('rejects a successful bank-save response without its saved bank ID', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ banks: [], upiId: '', upiStatus: 'NOT_SET' }),
            { status: 200 },
          ),
        ),
    );
    await expect(
      addSamvadHostPendingBank('host-token', {
        bankName: 'Test Bank',
        holderName: 'Test Host',
        ifsc: 'TEST0001234',
        accountNumber: '123456789012',
      }),
    ).rejects.toThrow();
  });
  it('reads account-owned pending payout methods and sends a bank number only in the save request', async () => {
    const payload = {
      banks: [
        {
          id: '00000000-0000-4000-8000-000000000001',
          bankName: 'Test Bank',
          holderName: 'Test Host',
          ifsc: 'TEST0001234',
          accountNumberLast4: '9012',
          primary: false,
          status: 'PENDING_VERIFICATION',
        },
      ],
      upiId: '',
      upiStatus: 'NOT_SET',
    };
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(payload), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ...payload, createdBankId: payload.banks[0]?.id }),
          { status: 200 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(
      getSamvadHostPayoutMethods('host-token'),
    ).resolves.toMatchObject(payload);
    await expect(
      addSamvadHostPendingBank('host-token', {
        bankName: 'Test Bank',
        holderName: 'Test Host',
        ifsc: 'TEST0001234',
        accountNumber: '123456789012',
      }),
    ).resolves.toMatchObject(payload);
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      '/hosts/profile/payout-methods',
    );
    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe('no-store');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST');
  });

  it('uses a saved method ID for bank verification and removal', async () => {
    const payload = { banks: [], upiId: '', upiStatus: 'NOT_SET' };
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: 'PENDING_VERIFICATION' }), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(payload), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    await verifySamvadHostBank('host-token', 'method-1', '123456789012');
    await removeSamvadHostUnverifiedBank('host-token', 'method-1');
    expect(fetchMock.mock.calls[0]?.[0]).toContain(
      '/hosts/profile/payout-methods/method-1/verify',
    );
    expect(fetchMock.mock.calls[0]?.[1]?.body).toContain('123456789012');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('DELETE');
  });
});

describe('Samvad Caller profile contract', () => {
  afterEach(() => vi.unstubAllGlobals());
  const response = {
    user: { id: 'caller-1', role: 'CALLER' },
    profile: {
      displayName: 'Caller',
      avatarUrl: 'asset://connecto/customer-avatar/male/02',
      gender: 'MALE',
      ageConfirmed: true,
      joinedAt: '2026-11-01T00:00:00.000Z',
      preferredLanguages: ['English'],
      conversationIntents: [],
      stateCity: '',
    },
  };
  it.each(['2000-01-01', '2000-01-01T00:00:00.000Z', null])(
    'retains the server DOB for locked owner profile details: %s',
    async (dateOfBirth) => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              ...response,
              profile: { ...response.profile, dateOfBirth },
            }),
            { status: 200 },
          ),
        ),
      );
      await expect(
        getSamvadCallerProfile('caller-token'),
      ).resolves.toMatchObject({ profile: { dateOfBirth } });
    },
  );
  it('reads and updates the signed-in Caller without a client-supplied account ID', async () => {
    const fetchMock = vi
      .fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>()
      .mockImplementation(() =>
        Promise.resolve(
          new Response(JSON.stringify(response), { status: 200 }),
        ),
      );
    vi.stubGlobal('fetch', fetchMock);
    await expect(getSamvadCallerProfile('caller-token')).resolves.toMatchObject(
      response,
    );
    await updateSamvadCallerProfile('caller-token', {
      displayName: 'Caller',
      avatarUri: response.profile.avatarUrl,
      preferredLanguages: ['English'],
    });
    expect(fetchMock.mock.calls[0]?.[0]).toContain('/auth/me');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH');
    expect(fetchMock.mock.calls[1]?.[1]?.body).toContain(
      response.profile.avatarUrl,
    );
  });
  it('forwards cancellation without adding immutable or ownership fields to Caller writes', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify(response), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);
    const controller = new AbortController();
    await updateSamvadCallerProfile(
      'caller-token',
      {
        displayName: 'Caller',
        avatarUri: response.profile.avatarUrl,
        preferredLanguages: ['English'],
      },
      controller.signal,
    );
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/auth/me'),
      expect.objectContaining({
        cache: 'no-store',
        signal: controller.signal,
        body: JSON.stringify({
          displayName: 'Caller',
          avatarUri: response.profile.avatarUrl,
          preferredLanguages: ['English'],
        }),
      }),
    );
  });
});
