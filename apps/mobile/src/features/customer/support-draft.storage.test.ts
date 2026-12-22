import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Runtime from '@/config/runtime';

const fixtures = vi.hoisted(() => ({
  owner: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  accessToken: 'synthetic-caller-a',
  version: 1,
  replaceAfterProfile: false,
  storage: new Map<string, string>(),
  load: vi.fn(),
  refresh: vi.fn(),
  profile: vi.fn(),
  get: vi.fn(),
  set: vi.fn(),
  remove: vi.fn(),
  submit: vi.fn(),
}));
vi.mock('@/config/runtime', async (original) => {
  const actual = await original<typeof Runtime>();
  return {
    ...actual,
    mobileRuntimeConfig: {
      ...actual.mobileRuntimeConfig,
      providerMode: 'staging',
    },
  };
});
vi.mock('@/features/auth/samvad-auth.api', () => ({
  getSamvadProfile: fixtures.profile,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  loadSamvadTokens: fixtures.load,
  withSamvadTokenRefresh: fixtures.refresh,
  getSamvadSessionVersion: () => fixtures.version,
  assertSamvadSessionVersion: (version: number) => {
    if (version !== fixtures.version)
      throw Object.assign(new Error('The session changed.'), {
        name: 'AbortError',
      });
  },
}));
vi.mock('@/platform/secure-storage', () => ({
  secureStorage: {
    getItemAsync: fixtures.get,
    setItemAsync: fixtures.set,
    deleteItemAsync: fixtures.remove,
  },
}));
vi.mock('./customer-account.native', () => ({
  customerNotificationNativeBridge: {},
}));
vi.mock('./support.api', () => ({
  getSupportTicket: vi.fn(),
  getSupportTickets: vi.fn(),
  submitSupportTicket: fixtures.submit,
}));

const callerA = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const callerB = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const draft = {
  attachments: [],
  body: 'The audio stopped during my call.',
  category: 'technical' as const,
  idempotencyKey: 'stable-support-request',
  linkedCallId: null,
  subject: 'Call audio issue',
};
const tokens = () => ({
  accessToken: fixtures.accessToken,
  refreshToken: `refresh-${fixtures.accessToken}`,
  tokenType: 'Bearer' as const,
});
const replaceAccount = () => {
  fixtures.owner = callerB;
  fixtures.accessToken = 'synthetic-caller-b';
  fixtures.version += 1;
};

describe('live support draft ownership', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    fixtures.owner = callerA;
    fixtures.accessToken = 'synthetic-caller-a';
    fixtures.version = 1;
    fixtures.replaceAfterProfile = false;
    fixtures.storage.clear();
    fixtures.load.mockImplementation(() => Promise.resolve(tokens()));
    fixtures.profile.mockImplementation((token: string) =>
      Promise.resolve({
        user: { id: token.includes('caller-b') ? callerB : callerA },
      }),
    );
    fixtures.refresh.mockImplementation(
      async (operation: (token: string) => Promise<unknown>) => {
        const verifiedTokens = tokens();
        const result = await operation(verifiedTokens.accessToken);
        if (fixtures.replaceAfterProfile) {
          fixtures.replaceAfterProfile = false;
          replaceAccount();
        }
        return { result, tokens: verifiedTokens };
      },
    );
    fixtures.get.mockImplementation((key: string) =>
      Promise.resolve(fixtures.storage.get(key) ?? null),
    );
    fixtures.set.mockImplementation((key: string, value: string) => {
      fixtures.storage.set(key, value);
      return Promise.resolve();
    });
    fixtures.remove.mockImplementation((key: string) => {
      fixtures.storage.delete(key);
      return Promise.resolve();
    });
    fixtures.submit.mockResolvedValue({ id: 'synthetic-ticket' });
  });

  it('refuses a profile proof after the owning session was replaced', async () => {
    const { customerAccountAdapter } =
      await import('./customer-account.adapters');
    fixtures.replaceAfterProfile = true;
    await expect(
      customerAccountAdapter.getSupportDraft(callerA),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(fixtures.get).not.toHaveBeenCalled();
  });

  it('cannot cache an old owner against the replacement account token', async () => {
    const { customerAccountAdapter } =
      await import('./customer-account.adapters');
    fixtures.replaceAfterProfile = true;
    await customerAccountAdapter
      .getSupportDraft(callerA)
      .catch(() => undefined);
    await expect(
      customerAccountAdapter.getSupportDraft(callerB),
    ).resolves.toMatchObject({ subject: '', body: '' });
    expect(fixtures.get).toHaveBeenLastCalledWith(
      `connecto.support.draft.${callerB}`,
    );
    expect(fixtures.profile).toHaveBeenLastCalledWith('synthetic-caller-b');
  });

  it('caches only the profile-proven refreshed token and preserves the stable request key', async () => {
    const { customerAccountAdapter } =
      await import('./customer-account.adapters');
    fixtures.refresh.mockImplementationOnce(
      async (operation: (token: string) => Promise<unknown>) => {
        fixtures.accessToken = 'synthetic-caller-a-refreshed';
        return {
          result: await operation(fixtures.accessToken),
          tokens: tokens(),
        };
      },
    );
    fixtures.storage.set(
      `connecto.support.draft.${callerA}`,
      JSON.stringify(draft),
    );
    await expect(
      customerAccountAdapter.getSupportDraft(callerA),
    ).resolves.toEqual(draft);
    await expect(
      customerAccountAdapter.getSupportDraft(callerA),
    ).resolves.toEqual(draft);
    expect(fixtures.profile).toHaveBeenCalledOnce();
  });

  it('discards a saved draft read completed after account replacement', async () => {
    const { customerAccountAdapter } =
      await import('./customer-account.adapters');
    let complete!: (value: string) => void;
    fixtures.get.mockReturnValueOnce(
      new Promise<string>((resolve) => {
        complete = resolve;
      }),
    );
    const pending = customerAccountAdapter.getSupportDraft(callerA);
    await vi.waitFor(() => {
      expect(fixtures.get).toHaveBeenCalledOnce();
    });
    replaceAccount();
    complete(JSON.stringify(draft));
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(fixtures.remove).not.toHaveBeenCalled();
  });

  it('clears corrupt data only under the verified account key', async () => {
    const { customerAccountAdapter } =
      await import('./customer-account.adapters');
    fixtures.storage.set(`connecto.support.draft.${callerA}`, '{invalid');
    const recovered = await customerAccountAdapter.getSupportDraft(callerA);
    expect(recovered).toMatchObject({ subject: '', body: '' });
    expect(recovered.idempotencyKey).toMatch(/^support:/);
    expect(fixtures.remove).toHaveBeenCalledExactlyOnceWith(
      `connecto.support.draft.${callerA}`,
    );
  });

  it('persists a valid draft without changing its retry identity', async () => {
    const { customerAccountAdapter } =
      await import('./customer-account.adapters');
    await expect(
      customerAccountAdapter.saveSupportDraft(callerA, draft),
    ).resolves.toEqual(draft);
    expect(fixtures.storage.get(`connecto.support.draft.${callerA}`)).toBe(
      JSON.stringify(draft),
    );
  });

  it('forwards submission cancellation after proving the original draft owner', async () => {
    const { customerAccountAdapter } =
      await import('./customer-account.adapters');
    const controller = new AbortController();
    await customerAccountAdapter.submitSupportTicket(
      callerA,
      draft,
      controller.signal,
    );
    expect(fixtures.submit).toHaveBeenCalledExactlyOnceWith(
      draft,
      callerA,
      controller.signal,
    );
  });

  it('does not execute a queued draft write after account replacement', async () => {
    const { customerAccountAdapter } =
      await import('./customer-account.adapters');
    let complete!: () => void;
    fixtures.set.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        complete = resolve;
      }),
    );
    const first = customerAccountAdapter
      .saveSupportDraft(callerA, draft)
      .catch((error: unknown) => error);
    await vi.waitFor(() => {
      expect(fixtures.set).toHaveBeenCalledOnce();
    });
    const queued = customerAccountAdapter
      .saveSupportDraft(callerA, { ...draft, subject: 'Queued support edit' })
      .catch((error: unknown) => error);
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
    replaceAccount();
    complete();
    await expect(first).resolves.toMatchObject({ name: 'AbortError' });
    await expect(queued).resolves.toMatchObject({ name: 'AbortError' });
    expect(fixtures.set).toHaveBeenCalledOnce();
    expect(fixtures.set.mock.calls[0]?.[0]).toBe(
      `connecto.support.draft.${callerA}`,
    );
  });
});
