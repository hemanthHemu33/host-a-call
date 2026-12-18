import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('expo-file-system', () => ({
  File: class {
    constructor(readonly uri: string) {}
  },
}));
import {
  ensureSamvadCallerReferralCode,
  getSamvadReferralDetail,
  getSamvadReferralHistory,
  getSamvadReferralOverview,
  resolveSamvadReferralInvitation,
} from './samvad-referrals.api';

const stored = {
  code: 'SAMVAD-C-00000000',
  role: 'CALLER',
  programAvailable: false,
  sharingAvailable: false,
  shareUrl: null,
};
afterEach(() => vi.unstubAllGlobals());
const owner = '690000000000000000000001';
const referral = '690000000000000000000002';
const savedRecord = {
  id: referral,
  code: stored.code,
  perspective: 'new-customer',
  subjectLabel: 'Your joining reward',
  headline: 'Referral reward',
  status: 'pending',
  statusMessage: 'Qualification is pending.',
  antiAbuseMessage: null,
  rewardAmount: { amountPaise: 1000, currency: 'INR' },
  rewardReleasedAtIso: null,
  rewardTransactionId: null,
  createdAtIso: '2026-11-01T00:00:00.000Z',
  updatedAtIso: '2026-11-01T00:00:00.000Z',
  timeline: [
    'joined',
    'minimum-add-money-met',
    'first-paid-call-completed',
    'verification',
    'reward-released',
  ].map((key) => ({
    key,
    label: key,
    helperText: 'Saved milestone',
    state: key === 'joined' ? 'complete' : 'pending',
    completedAtIso: null,
  })),
};
const savedOverview = {
  ownerId: owner,
  ownReferralCode: stored.code,
  appliedReferralCode: null,
  history: [savedRecord],
  joinedReward: savedRecord,
  nextCursor: null,
  programAvailable: false,
  sharingAvailable: false,
  shareLink: null,
  shareMessage: null,
  rewardAmounts: null,
  rules: [
    {
      id: 'availability',
      title: 'Unavailable',
      body: 'Invitations are unavailable.',
    },
  ],
};
describe('owned Caller referral history contract', () => {
  const respond = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), { status });
  it('loads real owner paths without client code/account assertions or wallet scans', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(respond(savedOverview))
      .mockResolvedValueOnce(respond({ ownerId: owner, record: savedRecord }))
      .mockResolvedValueOnce(
        respond({ ownerId: owner, items: [], nextCursor: null }),
      );
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    expect(await getSamvadReferralOverview('synthetic-access', signal)).toEqual(
      savedOverview,
    );
    expect(
      (await getSamvadReferralDetail('synthetic-access', referral, signal))
        .record.id,
    ).toBe(referral);
    await getSamvadReferralHistory('synthetic-access', referral, signal);
    expect(fetch.mock.calls.map((call) => call[0])).toEqual([
      expect.stringMatching(/\/referrals\/me\/overview$/),
      expect.stringMatching(new RegExp(`/referrals/me/history/${referral}$`)),
      expect.stringMatching(
        new RegExp(`/referrals/me/history\\?cursor=${referral}$`),
      ),
    ]);
    for (const [, options] of fetch.mock.calls)
      expect(options).toMatchObject({
        method: 'GET',
        cache: 'no-store',
        signal,
        headers: { Authorization: 'Bearer synthetic-access' },
      });
  });
  it('allocates a missing code only through the existing explicit idempotent POST', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        respond({ ...savedOverview, ownReferralCode: null }),
      )
      .mockResolvedValueOnce(respond(stored, 201))
      .mockResolvedValueOnce(respond(savedOverview));
    vi.stubGlobal('fetch', fetch);
    expect(
      (await getSamvadReferralOverview('synthetic-access')).ownReferralCode,
    ).toBe(stored.code);
    expect(fetch.mock.calls.map((call) => call[1]?.method)).toEqual([
      'GET',
      'POST',
      'GET',
    ]);
  });
  it.each([
    { sharingAvailable: true },
    { programAvailable: 'true' },
    { shareLink: 'https://unapproved.example' },
    { ownerId: 'bad' },
    { cashBalancePaise: 100 },
    { ownReferralCode: 'NAME0001' },
  ])('rejects unsafe successful overview data %j', async (patch) => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(respond({ ...savedOverview, ...patch })),
    );
    await expect(
      getSamvadReferralOverview('synthetic-access'),
    ).rejects.toThrow();
  });
  it.each([
    { rewardTransactionId: 'foreign-ledger' },
    { status: 'rewarded' },
    { rewardAmount: { amountPaise: 2000, currency: 'INR' } },
    { id: 'bad' },
    { createdAtIso: '2026-12-01T00:00:00.000Z' },
    {
      status: 'rewarded',
      rewardTransactionId: 'receipt',
      rewardReleasedAtIso: '2026-11-01T00:01:00.000Z',
      updatedAtIso: '2026-11-01T00:01:00.000Z',
    },
    {
      timeline: [
        savedRecord.timeline[0],
        savedRecord.timeline[0],
        ...savedRecord.timeline.slice(2),
      ],
    },
  ])('refuses an inconsistent saved reward %j', async (patch) => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(
          respond({ ownerId: owner, record: { ...savedRecord, ...patch } }),
        ),
    );
    await expect(
      getSamvadReferralDetail('synthetic-access', referral),
    ).rejects.toThrow();
  });
  it('rejects wrong detail identity and looping/duplicate pagination', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        respond({ ownerId: owner, record: { ...savedRecord, id: owner } }),
      )
      .mockResolvedValueOnce(
        respond({
          ownerId: owner,
          items: [savedRecord, savedRecord],
          nextCursor: null,
        }),
      )
      .mockResolvedValueOnce(
        respond({ ownerId: owner, items: [], nextCursor: referral }),
      );
    vi.stubGlobal('fetch', fetch);
    await expect(
      getSamvadReferralDetail('synthetic-access', referral),
    ).rejects.toThrow('different referral');
    await expect(
      getSamvadReferralHistory('synthetic-access', '790000000000000000000000'),
    ).rejects.toThrow('pagination');
    await expect(
      getSamvadReferralHistory('synthetic-access', '790000000000000000000000'),
    ).rejects.toThrow('pagination');
  });
  it('propagates cancellation, unavailable service and network errors without fake history', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'))
      .mockResolvedValueOnce(
        respond({ message: 'Referral evidence needs review.' }, 503),
      )
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetch);
    await expect(
      getSamvadReferralOverview('synthetic-access'),
    ).rejects.toThrow();
    await expect(getSamvadReferralOverview('synthetic-access')).rejects.toThrow(
      'review',
    );
    await expect(getSamvadReferralOverview('synthetic-access')).rejects.toThrow(
      'offline',
    );
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
describe('Samvad Caller referral code contract', () => {
  it('uses the authenticated API with empty assertions, no cache and cancellation', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response(JSON.stringify(stored), { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    expect(
      await ensureSamvadCallerReferralCode(
        'synthetic-access',
        controller.signal,
      ),
    ).toEqual(stored);
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[0]).toEqual(
      expect.stringMatching(/\/referrals\/me\/code$/),
    );
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({
      method: 'POST',
      body: '{}',
      cache: 'no-store',
      signal: controller.signal,
    });
    expect(fetch.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: 'Bearer synthetic-access',
    });
  });
  it.each([
    { code: 'CONNECTO100' },
    { role: 'HOST' },
    { programAvailable: 'true' },
    { sharingAvailable: true },
    { shareUrl: 'https://unapproved.example' },
    { ownerId: 'other-account' },
    { code: null },
  ])('rejects malformed or unsupported success data %j', async (patch) => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof globalThis.fetch>().mockResolvedValue(
        new Response(JSON.stringify({ ...stored, ...patch }), {
          status: 201,
        }),
      ),
    );
    await expect(
      ensureSamvadCallerReferralCode('synthetic-access'),
    ).rejects.toThrow();
  });
  it.each(['', ' ', ' synthetic-access'])(
    'refuses a missing or malformed credential before sending %j',
    async (token) => {
      const fetch = vi.fn<typeof globalThis.fetch>();
      vi.stubGlobal('fetch', fetch);
      await expect(ensureSamvadCallerReferralCode(token)).rejects.toThrow(
        'Sign in',
      );
      expect(fetch).not.toHaveBeenCalled();
    },
  );
  it('surfaces API and transport failures without a fallback code or automatic retry', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: 'Complete Caller onboarding before using referrals.',
          }),
          { status: 403 },
        ),
      )
      .mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetch);
    await expect(
      ensureSamvadCallerReferralCode('synthetic-access'),
    ).rejects.toThrow('Complete Caller onboarding');
    expect(fetch).toHaveBeenCalledTimes(1);
    await expect(
      ensureSamvadCallerReferralCode('synthetic-access'),
    ).rejects.toThrow('offline');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

describe('live Caller invitation contract', () => {
  const link = `https://invite.example.com/referral/${stored.code}`;
  it('accepts a verified live offer and resolves publicly without sending account identifiers', async () => {
    const invite = {
      code: stored.code,
      attributionStatus: 'resolved',
      campaignLabel: 'Caller rewards',
      inviterDisplayName: null,
      landingMessage: 'Qualifying activity required.',
      shareLink: link,
    };
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ...savedOverview,
            programAvailable: true,
            sharingAvailable: true,
            shareLink: link,
            shareMessage: 'Invite a Caller',
          }),
        ),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify(invite)));
    vi.stubGlobal('fetch', fetch);
    expect(
      (await getSamvadReferralOverview('synthetic-access')).sharingAvailable,
    ).toBe(true);
    expect(await resolveSamvadReferralInvitation(stored.code)).toEqual(invite);
    expect(
      new Headers(fetch.mock.calls[1][1]?.headers).has('Authorization'),
    ).toBe(false);
  });
  it.each([
    'javascript:alert(1)',
    'http://invite.example.com/referral/' + stored.code,
    link + '?owner=x',
    link + '#x',
    'https://user@invite.example.com/referral/' + stored.code,
    link + '/wrong',
  ])('rejects unsafe or mismatched invitation %s', async (url) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ...savedOverview,
            programAvailable: true,
            sharingAvailable: true,
            shareLink: url,
            shareMessage: 'Invite',
          }),
        ),
      ),
    );
    await expect(
      getSamvadReferralOverview('synthetic-access'),
    ).rejects.toThrow();
  });
  it('refuses a server response for another code or with inviter identity', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            code: stored.code,
            attributionStatus: 'resolved',
            campaignLabel: 'Caller rewards',
            inviterDisplayName: 'private identity',
            landingMessage: 'Invite',
            shareLink: link,
          }),
        ),
      ),
    );
    await expect(
      resolveSamvadReferralInvitation(stored.code),
    ).rejects.toThrow();
  });
});
