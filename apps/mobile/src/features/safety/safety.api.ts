import { z } from 'zod';

import { requestSamvadApi } from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';
import {
  requestProfileWithSession,
  type ProfileSessionOwner,
} from '@/features/auth/profile-request';

const userIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/);
const blockedUserSchema = z.object({
  userId: userIdSchema,
  displayName: z.string().min(1),
});
export type SafetyReportCategory =
  | 'HARASSMENT'
  | 'INAPPROPRIATE_BEHAVIOR'
  | 'PERSONAL_INFO_REQUEST'
  | 'PAYMENT_REQUEST'
  | 'FRAUD_SCAM'
  | 'OTHER';
const reportSchema = z.object({
  id: userIdSchema,
  reportedUserId: userIdSchema,
  category: z.string().min(1),
  description: z.string(),
  sessionId: z.string().nullable(),
  status: z.enum(['OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED']),
  createdAt: z.iso.datetime(),
});
const reportPageSchema = z.object({
  items: z.array(reportSchema),
  nextCursor: userIdSchema.nullable(),
});

export type BlockedUser = z.infer<typeof blockedUserSchema>;
const blockedUsersPageSchema = z
  .object({
    items: z.array(blockedUserSchema).max(50),
    nextCursor: userIdSchema.nullable(),
  })
  .refine((page) => page.items.length > 0 || page.nextCursor === null);

export async function getBlockedUsersPage(
  before?: string,
  signal?: AbortSignal,
) {
  const path = `safety/blocks/page?limit=20${before ? `&before=${encodeURIComponent(userIdSchema.parse(before))}` : ''}`;
  const { result } = await withSamvadTokenRefresh(
    (accessToken) =>
      requestSamvadApi<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path,
        signal,
      }),
    signal,
  );
  const page = blockedUsersPageSchema.parse(result);
  if (
    before &&
    page.nextCursor !== null &&
    page.nextCursor.toLowerCase() >= before.toLowerCase()
  )
    throw new Error('The blocked-host page did not advance. Please try again.');
  return page;
}

export async function getBlockedUserStatus(
  userId: string,
  signal?: AbortSignal,
) {
  const peerId = userIdSchema.parse(userId);
  const { result } = await withSamvadTokenRefresh(
    (accessToken) =>
      requestSamvadApi<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: `safety/blocks/${peerId}/status`,
        signal,
      }),
    signal,
  );
  return z.object({ blocked: z.boolean() }).parse(result);
}

export async function getBlockedUsers(
  signal?: AbortSignal,
): Promise<BlockedUser[]> {
  const { result } = await withSamvadTokenRefresh(
    (accessToken) =>
      requestSamvadApi<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: 'safety/blocks',
        signal,
      }),
    signal,
  );
  return z.array(blockedUserSchema).parse(result);
}

export async function blockUser(userId: string) {
  const { result } = await withSamvadTokenRefresh((accessToken) =>
    requestSamvadApi<unknown>({
      accessToken,
      method: 'POST',
      path: 'safety/blocks',
      body: { userId },
    }),
  );
  return z.object({ success: z.literal(true) }).parse(result);
}

export async function unblockUser(userId: string) {
  const { result } = await withSamvadTokenRefresh((accessToken) =>
    requestSamvadApi<unknown>({
      accessToken,
      method: 'DELETE',
      path: `safety/blocks/${encodeURIComponent(userId)}`,
    }),
  );
  return z.object({ success: z.literal(true) }).parse(result);
}

export async function getSafetyReports(
  before?: string,
  signal?: AbortSignal,
  limit = 50,
  owner?: ProfileSessionOwner,
) {
  const path = `safety/reports?limit=${String(limit)}${before ? `&before=${encodeURIComponent(before)}` : ''}`;
  const read = (accessToken: string, requestSignal?: AbortSignal) =>
    requestSamvadApi<unknown>({
      accessToken,
      cache: 'no-store',
      method: 'GET',
      path,
      signal: requestSignal,
    });
  const result = owner
    ? await requestProfileWithSession(owner, read, signal)
    : (await withSamvadTokenRefresh((token) => read(token, signal), signal))
        .result;
  return reportPageSchema.parse(result);
}

export async function submitSafetyReport(input: {
  reportedUserId: string;
  category: SafetyReportCategory;
  description: string;
  sessionId: string;
  idempotencyKey: string;
}) {
  const { result } = await withSamvadTokenRefresh((accessToken) =>
    requestSamvadApi<unknown>({
      accessToken,
      method: 'POST',
      path: 'safety/reports',
      body: input,
    }),
  );
  return z
    .object({ success: z.literal(true), reportId: userIdSchema })
    .parse(result);
}
