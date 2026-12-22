import { z } from 'zod';
import { requestSamvadApi } from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';
import { useAuthStore } from '@/store/auth.store';

const categorySchema = z.enum([
  'payment',
  'call',
  'safety',
  'referral',
  'support',
  'platform',
  'offers',
]);
const idSchema = z.string().regex(/^[a-f\d]{24}$/);
const notificationSchema = z
  .object({
    id: idSchema,
    recipientId: idSchema,
    category: categorySchema,
    title: z.string().min(1).max(80),
    body: z.string().min(1).max(500),
    destination: z.string().min(1).max(64),
    resourceId: z.string().min(1).max(128).nullable(),
    createdAtIso: z.iso.datetime(),
    readAtIso: z.iso.datetime().nullable(),
  })
  .refine(
    (item) =>
      item.readAtIso === null ||
      Date.parse(item.readAtIso) >= Date.parse(item.createdAtIso),
    'Invalid notification read timeline.',
  );
const pageSchema = z.object({
  items: z.array(notificationSchema).max(30),
  nextCursor: idSchema.nullable(),
});
const preferencesSchema = z.object({
  push: z.object({
    payment: z.boolean(),
    call: z.boolean(),
    safety: z.boolean(),
    referral: z.boolean(),
    support: z.boolean(),
    platform: z.boolean(),
    offers: z.boolean(),
  }),
});

export type AccountNotification = z.infer<typeof notificationSchema>;
export type NotificationPushPreferences = z.infer<
  typeof preferencesSchema
>['push'];

const account = () => {
  const { sessionId, role } = useAuthStore.getState();
  if (
    !sessionId ||
    !/^[a-f\d]{24}$/i.test(sessionId) ||
    (role !== 'host' && role !== 'customer')
  )
    throw new Error('Sign in to view notifications.');
  return sessionId.toLowerCase();
};
const identifier = (value: string) => {
  if (!/^[a-f\d]{24}$/i.test(value))
    throw new Error('Invalid notification ID or cursor.');
  return value.toLowerCase();
};
const requireAccount = (expectedId: string) => {
  if (account() !== expectedId.toLowerCase()) {
    const error = new Error('The notification account changed.');
    error.name = 'AbortError';
    throw error;
  }
};
const ownedNotification = (value: unknown, ownerId: string, id?: string) => {
  const item = notificationSchema.parse(value);
  if (item.recipientId !== ownerId || (id && item.id !== id))
    throw new Error('The API returned a different account or notification.');
  return item;
};

const call = async (
  path: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET',
  body?: Record<string, unknown>,
  signal?: AbortSignal,
) => {
  const { result } = await withSamvadTokenRefresh(
    (accessToken) =>
      requestSamvadApi<unknown>({
        accessToken,
        cache: 'no-store',
        method,
        path,
        ...(body === undefined ? {} : { body }),
        signal,
      }),
    signal,
  );
  return result;
};

const ownedCall = async (...args: Parameters<typeof call>) => {
  const ownerId = account();
  const result = await call(...args);
  requireAccount(ownerId);
  return { result, ownerId };
};

export const getNotificationPage = async (
  cursor?: string,
  signal?: AbortSignal,
) => {
  cursor = cursor ? identifier(cursor) : undefined;
  const { result, ownerId } = await ownedCall(
    `notifications${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
    'GET',
    undefined,
    signal,
  );
  const page = pageSchema.parse(result);
  if (
    page.items.some(
      (item, index) =>
        item.recipientId !== ownerId ||
        (cursor && item.id >= cursor) ||
        (index > 0 && item.id >= (page.items[index - 1]?.id ?? '')),
    ) ||
    (page.nextCursor !== null && page.nextCursor !== page.items.at(-1)?.id)
  )
    throw new Error('The API returned an invalid notification page.');
  return page;
};

export const getNotification = async (id: string, signal?: AbortSignal) => {
  id = identifier(id);
  const { result, ownerId } = await ownedCall(
    `notifications/${encodeURIComponent(id)}`,
    'GET',
    undefined,
    signal,
  );
  return ownedNotification(result, ownerId, id);
};

export const getUnreadNotificationCount = async (signal?: AbortSignal) => {
  const { result } = await ownedCall(
    'notifications/unread-count',
    'GET',
    undefined,
    signal,
  );
  return z
    .object({ count: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER) })
    .parse(result).count;
};

export const getNotificationPreferences = async (signal?: AbortSignal) => {
  const { result } = await ownedCall(
    'notifications/preferences',
    'GET',
    undefined,
    signal,
  );
  return preferencesSchema.parse(result).push;
};

export const saveNotificationPreferences = async (
  push: NotificationPushPreferences,
  expectedAccountId: string,
) => {
  requireAccount(expectedAccountId);
  push = preferencesSchema.parse({ push }).push;
  const { result } = await ownedCall('notifications/preferences', 'PATCH', {
    push,
  });
  const saved = preferencesSchema.parse(result).push;
  if (
    (Object.keys(push) as Array<keyof typeof push>).some(
      (key) => push[key] !== saved[key],
    )
  )
    throw new Error(
      'The API did not confirm these notification preferences. Refresh before trying again.',
    );
  return saved;
};

export const markNotificationRead = async (id: string) => {
  id = identifier(id);
  const { result, ownerId } = await ownedCall(
    `notifications/${id}/read`,
    'POST',
  );
  const item = ownedNotification(result, ownerId, id);
  if (item.readAtIso === null)
    throw new Error('The API did not confirm the notification read.');
  return item;
};

export const markAllNotificationsRead = async (expectedAccountId: string) => {
  requireAccount(expectedAccountId);
  const { result } = await ownedCall('notifications/read-all', 'POST');
  return z
    .object({
      marked: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
      before: z.iso.datetime(),
    })
    .parse(result);
};

export const registerNotificationDevice = async (input: {
  installationId: string;
  token: string;
  platform: 'android' | 'ios';
}) => {
  input = z
    .object({
      installationId: z.string().trim().min(16).max(256),
      token: z.string().trim().min(16).max(4096),
      platform: z.enum(['android', 'ios']),
    })
    .parse(input);
  return z
    .object({ registered: z.literal(true) })
    .parse(await call('notifications/devices', 'POST', input));
};

export const unregisterNotificationDevice = async (
  installationId: string,
  signal?: AbortSignal,
) => {
  installationId = z.string().trim().min(16).max(256).parse(installationId);
  return z
    .object({ unregistered: z.literal(true) })
    .parse(
      await call('notifications/devices', 'DELETE', { installationId }, signal),
    );
};
