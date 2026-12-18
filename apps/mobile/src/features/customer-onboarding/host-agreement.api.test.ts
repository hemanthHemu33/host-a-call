import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const backend = vi.hoisted(() => ({
  request: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  version: 0,
  withToken: vi.fn(),
}));
vi.mock('@/features/auth/samvad-auth.api', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  requestSamvadApi: backend.request,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  getSamvadSessionVersion: () => backend.version,
  assertSamvadSessionVersion: (version: number) => {
    if (version !== backend.version) throw new Error('session changed');
  },
  withSamvadTokenRefresh: backend.withToken,
}));
import { SamvadApiError } from '../auth/samvad-auth.api';
import {
  acceptHostAgreement,
  createHostAgreementIntent,
  getHostAgreement,
  isHostAgreementRequired,
} from './host-agreement.api';

const userId = 'a'.repeat(24);
const document = () => ({
  key: 'host-agreement' as const,
  revision: 1,
  contentHash: 'b'.repeat(64),
  publishedAtIso: '2026-11-24T00:00:00.000Z',
  content: {
    title: 'Synthetic Host Agreement',
    version: 'synthetic-1',
    effectiveDateIso: '2026-01-01',
    sections: [{ title: 'Synthetic point', body: ['Synthetic text only.'] }],
  },
});
const receipt = () => ({
  id: 'c'.repeat(24),
  requestKey: '00000000-0000-4000-8000-000000000001',
  action: 'HOST_AGREEMENT' as const,
  document: {
    key: 'host-agreement' as const,
    revision: 1,
    contentHash: 'b'.repeat(64),
  },
  acceptedAtIso: '2026-11-24T00:00:01.000Z',
});
const state = () => ({ userId, document: document(), receipt: receipt() });
describe('Host Agreement authenticated API', () => {
  beforeEach(() => {
    backend.version = 0;
    backend.request.mockReset();
    backend.withToken
      .mockReset()
      .mockImplementation(
        async (operation: (token: string) => Promise<unknown>) => ({
          result: await operation('synthetic-access'),
        }),
      );
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('loads owned database text with cancellation and without manufacturing acceptance', async () => {
    backend.request.mockResolvedValue({ ...state(), receipt: null });
    const abort = new AbortController();
    expect(await getHostAgreement(userId, abort.signal)).toEqual({
      ...state(),
      receipt: null,
    });
    expect(backend.request).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'synthetic-access',
        method: 'GET',
        path: 'hosts/application/agreement',
        cache: 'no-store',
        signal: expect.any(AbortSignal) as AbortSignal,
      }),
    );
    expect(backend.request).toHaveBeenCalledTimes(1);
    const intent = createHostAgreementIntent(document());
    expect(intent).toMatchObject({
      accepted: true,
      revision: 1,
      contentHash: 'b'.repeat(64),
    });
    expect(intent.requestKey).not.toBe(
      createHostAgreementIntent(document()).requestKey,
    );
  });
  it('restores a current server receipt and sends exactly the selected intent', async () => {
    backend.request.mockResolvedValue(state());
    expect((await getHostAgreement(userId)).receipt).toEqual(receipt());
    const intent = {
      ...createHostAgreementIntent(document()),
      requestKey: receipt().requestKey,
    };
    backend.request.mockResolvedValue({
      userId,
      receipt: receipt(),
      replayed: true,
    });
    expect(await acceptHostAgreement(userId, intent)).toEqual(receipt());
    expect(backend.request).toHaveBeenLastCalledWith(
      expect.objectContaining({ method: 'POST', body: intent }),
    );
  });
  it('represents unpublished text honestly and never sends an automatic acceptance', async () => {
    backend.request.mockResolvedValue({
      userId,
      document: null,
      receipt: null,
    });
    expect(await getHostAgreement(userId)).toEqual({
      userId,
      document: null,
      receipt: null,
    });
    expect(backend.request).toHaveBeenCalledTimes(1);
  });
  it.each([
    { ...state(), userId: 'd'.repeat(24) },
    { ...state(), document: null },
    { ...state(), document: { ...document(), key: 'terms' } },
    { ...state(), receipt: { ...receipt(), action: 'READ_DOCUMENT' } },
    { ...state(), receipt: { ...receipt(), acceptedAtIso: 'invalid' } },
    { ...state(), receipt: { ...receipt(), sessionId: 'private' } },
    {
      ...state(),
      receipt: {
        ...receipt(),
        document: { ...receipt().document, revision: 2 },
      },
    },
    {
      ...state(),
      receipt: {
        ...receipt(),
        document: { ...receipt().document, contentHash: 'e'.repeat(64) },
      },
    },
  ])(
    'rejects wrong ownership, malformed or inconsistent server evidence %#',
    async (payload) => {
      backend.request.mockResolvedValue(payload);
      await expect(getHostAgreement(userId)).rejects.toThrow(
        'could not be verified',
      );
    },
  );
  it('rejects invalid local owners and intents before acquiring tokens', async () => {
    await expect(getHostAgreement('invalid')).rejects.toThrow(
      'could not be verified',
    );
    await expect(
      acceptHostAgreement(userId, {
        ...createHostAgreementIntent(document()),
        revision: 0,
      }),
    ).rejects.toThrow('could not be verified');
    expect(backend.withToken).not.toHaveBeenCalled();
    expect(backend.request).not.toHaveBeenCalled();
  });
  it.each([
    { userId: 'd'.repeat(24) },
    {
      receipt: {
        ...receipt(),
        requestKey: '00000000-0000-4000-8000-000000000002',
      },
    },
    {
      receipt: {
        ...receipt(),
        document: { ...receipt().document, revision: 2 },
      },
    },
    {
      receipt: {
        ...receipt(),
        document: { ...receipt().document, contentHash: 'f'.repeat(64) },
      },
    },
  ])('rejects a mismatched acceptance acknowledgement %#', async (patch) => {
    backend.request.mockResolvedValue({
      userId,
      receipt: receipt(),
      replayed: false,
      ...patch,
    });
    await expect(
      acceptHostAgreement(userId, {
        ...createHostAgreementIntent(document()),
        requestKey: receipt().requestKey,
      }),
    ).rejects.toThrow('could not be verified');
  });
  it('discards an acknowledgement if the session changes during the request', async () => {
    backend.request.mockImplementation(() => {
      backend.version++;
      return Promise.resolve(state());
    });
    await expect(getHostAgreement(userId)).rejects.toThrow('session changed');
  });
  it('cancels before dispatch and aborts an active request on navigation', async () => {
    const already = new AbortController();
    already.abort();
    await expect(
      getHostAgreement(userId, already.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(backend.request).not.toHaveBeenCalled();
    backend.request.mockImplementation(
      (input: unknown) =>
        new Promise((_resolve, reject) => {
          const { signal } = input as { signal: AbortSignal };
          signal.addEventListener(
            'abort',
            () => {
              reject(new Error('cancelled'));
            },
            { once: true },
          );
        }),
    );
    const parent = new AbortController();
    const pending = getHostAgreement(userId, parent.signal);
    const rejected = expect(pending).rejects.toThrow('cancelled');
    await vi.waitFor(() => {
      expect(backend.request).toHaveBeenCalledTimes(1);
    });
    parent.abort();
    await rejected;
  });
  it('bounds slow requests by a deadline without automatic POST retries', async () => {
    vi.useFakeTimers();
    backend.request.mockImplementation(
      (input: unknown) =>
        new Promise((_resolve, reject) => {
          const { signal } = input as { signal: AbortSignal };
          signal.addEventListener(
            'abort',
            () => {
              reject(new Error('deadline'));
            },
            { once: true },
          );
        }),
    );
    const pending = acceptHostAgreement(
      userId,
      createHostAgreementIntent(document()),
    );
    const rejected = expect(pending).rejects.toThrow('deadline');
    await vi.advanceTimersByTimeAsync(15000);
    await rejected;
    expect(backend.request).toHaveBeenCalledTimes(1);
  });
  it('distinguishes required reacceptance from unrelated API failures', () => {
    expect(
      isHostAgreementRequired(
        new SamvadApiError('Changed', 409, null, 'HOST_AGREEMENT_REQUIRED'),
      ),
    ).toBe(true);
    expect(isHostAgreementRequired(new SamvadApiError('Outage', 503))).toBe(
      false,
    );
    expect(isHostAgreementRequired(new Error('HOST_AGREEMENT_REQUIRED'))).toBe(
      false,
    );
  });
});
