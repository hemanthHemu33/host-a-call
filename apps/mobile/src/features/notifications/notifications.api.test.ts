import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
const account = vi.hoisted(() => ({
  sessionId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  role: 'host',
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: { getState: () => account },
}));
vi.mock('@/features/auth/samvad-auth.api', () => ({
  requestSamvadApi: request,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({ result: await operation('account-token') }),
}));

import {
  getNotification,
  getNotificationPage,
  markNotificationRead,
  registerNotificationDevice,
  saveNotificationPreferences,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  unregisterNotificationDevice,
} from './notifications.api';

const id = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const item = {
  id,
  recipientId: id,
  category: 'call',
  title: 'Call ended',
  body: 'Details are ready',
  destination: 'calls',
  resourceId: 'call-session',
  createdAtIso: '2026-11-17T00:00:00.000Z',
  readAtIso: null,
};

describe('account notification API contract', () => {
  beforeEach(() => {
    request.mockReset();
    account.sessionId = id;
    account.role = 'host';
  });

  it('loads owned feed and detail and marks one notification read', async () => {
    request
      .mockResolvedValueOnce({ items: [item], nextCursor: null })
      .mockResolvedValueOnce(item)
      .mockResolvedValueOnce({
        ...item,
        readAtIso: '2026-11-17T01:00:00.000Z',
      });
    await expect(getNotificationPage()).resolves.toMatchObject({
      items: [{ id }],
    });
    await expect(getNotification(id)).resolves.toMatchObject({ id });
    await expect(markNotificationRead(id)).resolves.toMatchObject({
      readAtIso: '2026-11-17T01:00:00.000Z',
    });
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        accessToken: 'account-token',
        path: `notifications/${id}/read`,
        method: 'POST',
      }),
    );
  });

  it('rejects malformed server data and binds a native token to the signed-in API', async () => {
    request.mockResolvedValueOnce({ ...item, id: '' });
    await expect(getNotification(id)).rejects.toThrow();
    request.mockResolvedValueOnce({ registered: true });
    await expect(
      registerNotificationDevice({
        installationId: 'installation-123456',
        token: 'token-123456789012345',
        platform: 'android',
      }),
    ).resolves.toEqual({ registered: true });
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        accessToken: 'account-token',
        path: 'notifications/devices',
        method: 'POST',
      }),
    );
  });

  it('sends all categories including offers opt-in to the backend', async () => {
    const push = {
      payment: true,
      call: true,
      safety: true,
      referral: true,
      support: true,
      platform: true,
      offers: false,
    };
    request.mockResolvedValue({ push });
    await expect(saveNotificationPreferences(push, id)).resolves.toEqual(push);
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        path: 'notifications/preferences',
        method: 'PATCH',
        body: { push },
      }),
    );
  });

  it.each([
    { recipientId: 'bbbbbbbbbbbbbbbbbbbbbbbb' },
    { id: 'bbbbbbbbbbbbbbbbbbbbbbbb' },
    { body: 'x'.repeat(501) },
    { title: 'x'.repeat(81) },
    { readAtIso: '2026-11-16T00:00:00.000Z' },
  ])('rejects a malformed or different owned detail %j', async (patch) => {
    request.mockResolvedValue({ ...item, ...patch });
    await expect(getNotification(id)).rejects.toThrow();
  });

  it.each([
    { items: [item, item], nextCursor: null },
    { items: [], nextCursor: id },
    { items: [item], nextCursor: 'bbbbbbbbbbbbbbbbbbbbbbbb' },
    { items: Array.from({ length: 31 }, () => item), nextCursor: null },
    {
      items: [{ ...item, recipientId: 'bbbbbbbbbbbbbbbbbbbbbbbb' }],
      nextCursor: null,
    },
  ])('rejects unbounded, unowned or looping inbox pages %j', async (page) => {
    request.mockResolvedValue(page);
    await expect(getNotificationPage()).rejects.toThrow();
  });

  it('requires an exclusive cursor and propagates cancellation with no cache', async () => {
    const controller = new AbortController();
    request.mockResolvedValue({ items: [item], nextCursor: null });
    await expect(getNotificationPage(id, controller.signal)).rejects.toThrow(
      'invalid notification page',
    );
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ cache: 'no-store', signal: controller.signal }),
    );
    await expect(
      getNotificationPage('BBBBBBBBBBBBBBBBBBBBBBBB'),
    ).resolves.toMatchObject({ items: [item] });
  });

  it('refuses malformed identifiers before transport', async () => {
    await expect(getNotification('../other')).rejects.toThrow();
    await expect(getNotificationPage('bad')).rejects.toThrow();
    await expect(markNotificationRead('bad')).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });

  it('discards responses completed after account switching', async () => {
    request.mockImplementation(() => {
      account.sessionId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
      return Promise.resolve(item);
    });
    await expect(getNotification(id)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('does not apply stale preference or bulk-read actions to the new account', async () => {
    const push = {
      payment: true,
      call: true,
      safety: true,
      referral: true,
      support: true,
      platform: true,
      offers: true,
    };
    account.sessionId = 'bbbbbbbbbbbbbbbbbbbbbbbb';
    await expect(saveNotificationPreferences(push, id)).rejects.toMatchObject({
      name: 'AbortError',
    });
    await expect(markAllNotificationsRead(id)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('requires confirmed preferences and read state without automatic write retries', async () => {
    const push = {
      payment: true,
      call: true,
      safety: true,
      referral: true,
      support: true,
      platform: true,
      offers: true,
    };
    request.mockResolvedValueOnce({ push: { ...push, offers: false } });
    await expect(saveNotificationPreferences(push, id)).rejects.toThrow(
      'did not confirm',
    );
    request.mockResolvedValueOnce(item);
    await expect(markNotificationRead(id)).rejects.toThrow('did not confirm');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1])(
    'rejects an invalid unread count %s',
    async (count) => {
      request.mockResolvedValue({ count });
      await expect(getUnreadNotificationCount()).rejects.toThrow();
    },
  );

  it('keeps a service failure as an error instead of an empty inbox', async () => {
    request.mockRejectedValue(new Error('Service unavailable'));
    await expect(getNotificationPage()).rejects.toThrow('Service unavailable');
  });

  it('requires positive device acknowledgements and validates bounds before sending', async () => {
    request.mockResolvedValueOnce({ registered: false });
    await expect(
      registerNotificationDevice({
        installationId: 'synthetic-installation',
        token: 'synthetic-device-token',
        platform: 'android',
      }),
    ).rejects.toThrow();
    request.mockResolvedValueOnce({ unregistered: false });
    await expect(
      unregisterNotificationDevice('synthetic-installation'),
    ).rejects.toThrow();
    request.mockClear();
    await expect(
      registerNotificationDevice({
        installationId: 'bad',
        token: 'synthetic-device-token',
        platform: 'android',
      }),
    ).rejects.toThrow();
    await expect(unregisterNotificationDevice('bad')).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
