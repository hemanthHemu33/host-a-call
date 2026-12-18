import { z } from 'zod';

import { mobileRuntimeConfig } from '@/config/runtime';

const payloadSchema = z.object({ deepLink: z.string().min(1) });

export const notificationDeepLinkFromPayload = (
  payload: unknown,
): string | null => {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) return null;

  const path = parsed.data.deepLink;
  return mobileRuntimeConfig.providerMode === 'mock'
    ? path.startsWith('/link/notification/')
      ? path
      : null
    : path === '/call/incoming' ||
        /^\/link\/notification\/open\?notificationId=[a-f\d]{24}$/.test(path)
      ? path
      : null;
};
