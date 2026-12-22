import { beforeEach, describe, expect, it, vi } from 'vitest';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/features/auth/samvad-auth.api', () => ({
  requestSamvadApi: request,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({
    result: await operation('caller-token'),
  }),
}));

import {
  blockUser,
  getBlockedUsers,
  getBlockedUsersPage,
  getBlockedUserStatus,
  getSafetyReports,
  submitSafetyReport,
  unblockUser,
} from './safety.api';

const id = 'aaaaaaaaaaaaaaaaaaaaaaaa';

describe('live safety API', () => {
  beforeEach(() => request.mockReset());

  it('uses the caller token for server-owned blocks', async () => {
    request.mockResolvedValueOnce({ success: true });
    await blockUser(id);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: 'caller-token',
        method: 'POST',
        path: 'safety/blocks',
        body: { userId: id },
      }),
    );
    request.mockResolvedValueOnce([{ userId: id, displayName: 'Host' }]);
    await expect(getBlockedUsers()).resolves.toHaveLength(1);
    request.mockResolvedValueOnce({ success: true });
    await unblockUser(id);
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: 'DELETE',
        path: `safety/blocks/${id}`,
      }),
    );
  });

  it('submits a linked report and parses caller-owned history', async () => {
    const input = {
      reportedUserId: id,
      category: 'FRAUD_SCAM' as const,
      description: 'Payment request',
      sessionId: 'session-1',
      idempotencyKey: 'report-key',
    };
    request.mockResolvedValueOnce({ success: true, reportId: id });
    await expect(submitSafetyReport(input)).resolves.toMatchObject({
      reportId: id,
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        path: 'safety/reports',
        body: input,
      }),
    );
    request.mockResolvedValueOnce({
      items: [
        {
          id,
          reportedUserId: id,
          category: 'FRAUD_SCAM',
          description: 'Payment request',
          sessionId: 'session-1',
          status: 'OPEN',
          createdAt: '2026-11-12T00:00:00.000Z',
        },
      ],
      nextCursor: null,
    });
    await expect(getSafetyReports()).resolves.toMatchObject({
      items: [{ status: 'OPEN' }],
    });
  });

  it('rejects malformed successful responses', async () => {
    request.mockResolvedValue({ success: true, reportId: 'invalid' });
    await expect(
      submitSafetyReport({
        reportedUserId: id,
        category: 'OTHER',
        description: '',
        sessionId: 'session-1',
        idempotencyKey: 'key',
      }),
    ).rejects.toThrow();
  });

  it('loads bounded pages and the selected peer status with cancellation', async () => {
    const signal = new AbortController().signal;
    request.mockResolvedValueOnce({
      items: [{ userId: id, displayName: 'Host' }],
      nextCursor: '999999999999999999999999',
    });
    await expect(getBlockedUsersPage(id, signal)).resolves.toMatchObject({
      items: [{ userId: id }],
    });
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        path: `safety/blocks/page?limit=20&before=${id}`,
        cache: 'no-store',
        signal,
      }),
    );
    request.mockResolvedValueOnce({ blocked: true });
    await expect(getBlockedUserStatus(id, signal)).resolves.toEqual({
      blocked: true,
    });
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({ path: `safety/blocks/${id}/status`, signal }),
    );
  });

  it.each([
    { items: [], nextCursor: id },
    { items: [{ userId: id, displayName: 'Host' }], nextCursor: id },
    { items: [{ userId: 'invalid', displayName: 'Host' }], nextCursor: null },
  ])('rejects malformed or non-advancing pages', async (response) => {
    request.mockResolvedValueOnce(response);
    await expect(getBlockedUsersPage(id)).rejects.toThrow();
  });

  it('rejects malformed peer status instead of treating a successful HTTP response as unblocked', async () => {
    request.mockResolvedValueOnce({ blocked: 'false' });
    await expect(getBlockedUserStatus(id)).rejects.toThrow();
  });

  it('rejects invalid peer identities before making a request', async () => {
    await expect(getBlockedUserStatus('not-an-account')).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
});
