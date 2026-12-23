import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const request = vi.hoisted(() => vi.fn());
vi.mock('@/features/auth/samvad-auth.api', () => ({
  requestSamvadApi: request,
}));
import {
  getLegalDocument,
  getSignInLegalManifest,
  signInLegalConsent,
} from './legal-documents.api';

const document = () => ({
  key: 'terms',
  revision: 1,
  contentHash: 'a'.repeat(64),
  publishedAtIso: '2026-11-24T00:00:00.000Z',
  content: {
    title: 'Synthetic Terms',
    version: 'test-1',
    effectiveDateIso: '2026-01-01',
    sections: [
      {
        title: 'Repeated heading',
        body: ['Repeated paragraph', 'Repeated paragraph'],
      },
    ],
  },
});
describe('public legal document API', () => {
  beforeEach(() => {
    request.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('pins an exact historical revision and rejects a different returned revision', async () => {
    request.mockResolvedValue({ document: document() });
    expect(await getLegalDocument('terms', undefined, '1')).toEqual(document());
    const sent: unknown = request.mock.calls[0]?.[0];
    expect(sent).toMatchObject({ path: '/legal/documents/terms/revisions/1' });
    await expect(getLegalDocument('terms', undefined, '2')).rejects.toThrow(
      'could not be verified',
    );
  });
  it.each([null, ['1'], '0', '01', '9007199254740992'])(
    'does not fetch a malformed requested revision %#',
    async (revision) => {
      await expect(
        getLegalDocument('terms', undefined, revision),
      ).rejects.toThrow('revision is not available');
      expect(request).not.toHaveBeenCalled();
    },
  );
  it('never substitutes current content when an exact revision is missing', async () => {
    request.mockRejectedValue(new Error('Synthetic missing revision'));
    await expect(getLegalDocument('terms', undefined, '1')).rejects.toThrow(
      'Synthetic missing revision',
    );
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('reads the advertised pair and creates an acceptance intent only at the caller action', async () => {
    const documents = [
      { key: 'terms' as const, revision: 1, contentHash: 'a'.repeat(64) },
      { key: 'privacy' as const, revision: 2, contentHash: 'b'.repeat(64) },
    ] as const;
    request.mockResolvedValue({ status: 'READY', documents });
    const manifest = await getSignInLegalManifest();
    expect(manifest).toEqual({ status: 'READY', documents });
    const intent = signInLegalConsent(manifest);
    expect(intent?.accepted).toBe(true);
    expect(intent?.documents).toEqual(documents);
    expect(intent?.requestKey).toMatch(
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );
    expect(signInLegalConsent(manifest)?.requestKey).not.toBe(
      intent?.requestKey,
    );
  });
  it('never invents acceptance for unpublished development content', async () => {
    request.mockResolvedValue({ status: 'UNPUBLISHED', documents: [] });
    expect(signInLegalConsent(await getSignInLegalManifest())).toBeUndefined();
  });

  it('accepts a valid policy response taking longer than five seconds', async () => {
    vi.useFakeTimers();
    const manifest = { status: 'UNPUBLISHED', documents: [] };
    request.mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => {
            resolve(manifest);
          }, 6_000);
        }),
    );
    const result = expect(getSignInLegalManifest()).resolves.toEqual(manifest);
    await vi.advanceTimersByTimeAsync(6_000);
    await result;
  });

  it('distinguishes a legal manifest timeout from a caller cancellation', async () => {
    vi.useFakeTimers();
    request.mockImplementation(
      ({ signal }: { signal: AbortSignal }) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => {
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
          });
        }),
    );
    const pending = expect(getSignInLegalManifest()).rejects.toMatchObject({
      name: 'LegalManifestTimeoutError',
    });
    await vi.advanceTimersByTimeAsync(15_000);
    await pending;
  });

  it('keeps a caller-cancelled legal manifest request cancelled', async () => {
    const controller = new AbortController();
    request.mockImplementation(
      ({ signal }: { signal: AbortSignal }) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => {
            reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
          });
        }),
    );
    const pending = expect(
      getSignInLegalManifest(controller.signal),
    ).rejects.toMatchObject({
      name: 'AbortError',
    });
    controller.abort();
    await pending;
  });

  it('classifies a transport-level legal manifest deadline as a timeout', async () => {
    request.mockRejectedValue(
      new Error('The request timed out. Check your connection and try again.'),
    );
    await expect(getSignInLegalManifest()).rejects.toMatchObject({
      name: 'LegalManifestTimeoutError',
    });
  });
  it.each([
    { status: 'READY', documents: [] },
    {
      status: 'READY',
      documents: [{ key: 'terms', revision: 1, contentHash: 'a'.repeat(64) }],
    },
    {
      status: 'UNPUBLISHED',
      documents: [{ key: 'terms', revision: 1, contentHash: 'a'.repeat(64) }],
    },
    {
      status: 'READY',
      documents: [
        { key: 'privacy', revision: 1, contentHash: 'a'.repeat(64) },
        { key: 'terms', revision: 1, contentHash: 'b'.repeat(64) },
      ],
    },
    { status: 'MOCK', documents: [] },
  ])('rejects an incomplete or contradictory manifest %#', async (body) => {
    request.mockResolvedValue(body);
    await expect(getSignInLegalManifest()).rejects.toThrow(
      'could not be loaded',
    );
  });
  it('reads exact published data without an access token or client fallback', async () => {
    request.mockResolvedValue({ document: document() });
    expect(await getLegalDocument('terms')).toEqual(document());
    const sent: unknown = request.mock.calls[0]?.[0];
    expect(sent).toMatchObject({
      method: 'GET',
      path: '/legal/documents/terms',
      cache: 'no-store',
    });
    expect(sent).toHaveProperty('signal', expect.any(AbortSignal));
  });
  it('preserves an unpublished state', async () => {
    request.mockResolvedValue({ document: null });
    expect(await getLegalDocument('terms')).toBeNull();
  });
  it.each([
    { document: { ...document(), key: 'privacy' } },
    { document: { ...document(), revision: 0 } },
    { document: { ...document(), contentHash: 'bad' } },
    {
      document: {
        ...document(),
        content: { ...document().content, sections: [] },
      },
    },
    {
      document: {
        ...document(),
        content: { ...document().content, effectiveDateIso: '2026-02-30' },
      },
    },
    { document: { ...document(), publishedAtIso: 'not-a-date' } },
    {
      document: {
        ...document(),
        content: { ...document().content, title: ' ' },
      },
    },
    {},
    { document: null, fallback: true },
  ])('rejects an unverifiable response %#', async (body) => {
    request.mockResolvedValue(body);
    await expect(getLegalDocument('terms')).rejects.toThrow(
      'could not be verified',
    );
  });
  it('propagates failures without publishing placeholder text or retrying', async () => {
    request.mockRejectedValue(new Error('Synthetic offline'));
    await expect(getLegalDocument('terms')).rejects.toThrow(
      'Synthetic offline',
    );
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('does not start an already cancelled request', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      getLegalDocument('terms', controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(request).not.toHaveBeenCalled();
  });
  it('rejects a stale successful response after navigation cancellation', async () => {
    const controller = new AbortController();
    request.mockImplementation(() => {
      controller.abort();
      return { document: document() };
    });
    await expect(
      getLegalDocument('terms', controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('bounds requests to 15 seconds and removes the deadline timer', async () => {
    vi.useFakeTimers();
    request.mockImplementation(
      ({ signal }: { signal: AbortSignal }) =>
        new Promise((_, reject) => {
          signal.addEventListener(
            'abort',
            () => {
              reject(new Error('Synthetic timeout'));
            },
            { once: true },
          );
        }),
    );
    const pending = expect(getLegalDocument('terms')).rejects.toThrow(
      'Synthetic timeout',
    );
    await vi.advanceTimersByTimeAsync(15_000);
    await pending;
    expect(vi.getTimerCount()).toBe(0);
  });
});
