import { z } from 'zod';
import { languageSchema } from '@connecto/domain';

import { requestSamvadApi } from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';

const mongoId = z
  .string()
  .regex(/^[a-f\d]{24}$/i)
  .transform((value) => value.toLowerCase());
const connectionSchema = z.object({
  hostId: mongoId,
  displayName: z.string().trim().min(1),
  avatarUrl: z.string().nullable(),
  languages: z.array(z.string()).transform((values) => [
    ...new Set(
      values.flatMap((value) => {
        const language = languageSchema.options.find(
          (item) => item.toLowerCase() === value.trim().toLowerCase(),
        );
        return language === undefined ? [] : [language];
      }),
    ),
  ]),
  rating: z.number().min(0).max(5).nullable(),
  ratingCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  presence: z.enum(['ONLINE', 'BUSY', 'OFFLINE', 'DELETING']),
  totalCallsCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  totalDurationSeconds: z
    .number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER),
  lastCallAt: z.iso.datetime(),
  myVideoPreference: z.boolean(),
  mutualVideoEligible: z.boolean(),
  voiceRatePerMinInr: z
    .number()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER / 100),
  videoRatePerMinInr: z
    .number()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER / 100),
});
const pageSchema = z.object({
  items: z.array(connectionSchema).max(20),
  nextCursor: mongoId.nullable(),
  previousCursor: mongoId.nullable().optional(),
});
export type CallerConnection = z.infer<typeof connectionSchema>;

export const getCallerConnectionsPage = async (
  before?: string,
  signal?: AbortSignal,
  after?: string,
) => {
  const cursor = before === undefined ? undefined : mongoId.parse(before);
  const newer = after === undefined ? undefined : mongoId.parse(after);
  if (cursor !== undefined && newer !== undefined)
    throw new Error('Choose one connection page direction.');
  const { result } = await withSamvadTokenRefresh(
    (token) =>
      requestSamvadApi<unknown>({
        accessToken: token,
        cache: 'no-store',
        method: 'GET',
        path: `connections/page?limit=20${cursor ? `&before=${cursor}` : ''}${newer ? `&after=${newer}` : ''}`,
        signal,
      }),
    signal,
  );
  const page = pageSchema
    .refine(
      (value) =>
        cursor === undefined ||
        value.nextCursor === null ||
        value.nextCursor < cursor,
    )
    .refine(
      (value) =>
        newer === undefined ||
        (value.previousCursor !== undefined &&
          (value.previousCursor === null || value.previousCursor > newer)),
    )
    .parse(result);
  return {
    ...page,
    items: page.items.filter((item) => item.languages.length > 0),
  };
};

export const removeCallerConnection = async (hostId: string) => {
  const id = mongoId.parse(hostId);
  const { result } = await withSamvadTokenRefresh((token) =>
    requestSamvadApi<unknown>({
      accessToken: token,
      cache: 'no-store',
      method: 'DELETE',
      path: `connections/${id}`,
    }),
  );
  return z.object({ success: z.literal(true) }).parse(result);
};
