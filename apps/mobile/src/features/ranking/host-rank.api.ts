import { z } from 'zod';

import { requestSamvadApi } from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';

const level = z.enum(['STARTER', 'ACTIVE', 'PRO', 'EXPERT', 'ELITE']);
const rule = z.object({
  level,
  requiredMinutes: z.number().int().nonnegative(),
  requiredRating: z.number().min(0).max(5),
  requiredRatedCalls: z.number().int().nonnegative(),
  basePayoutPercent: z.number().min(0).max(100),
});
const rank = z.object({
  progress: z.object({
    currentLevel: level,
    basePayoutPercent: z.number().min(0).max(100),
    voiceEarningPerMinInr: z.number().nonnegative(),
    videoEarningPerMinInr: z.number().nonnegative(),
    lifetimeQualifyingMinutes: z.number().int().nonnegative(),
    rollingRating: z.number().min(0).max(5).nullable(),
    ratingCount: z.number().int().nonnegative(),
    nextLevel: rule
      .extend({ minutesRemaining: z.number().int().nonnegative() })
      .omit({ basePayoutPercent: true })
      .nullable(),
  }),
  rules: z
    .array(rule)
    .length(5)
    .refine(
      (rules) =>
        new Set(rules.map((rule) => rule.level)).size === level.options.length,
    ),
});

export type HostRank = z.infer<typeof rank>;

const rankEvent = z
  .object({
    id: z.string().regex(/^[a-f\d]{24}$/i),
    previousLevel: level,
    newLevel: level,
    direction: z.enum(['INCREASED', 'DECREASED']),
    trigger: z.enum([
      'CALL',
      'FEEDBACK',
      'RATING_EXPIRY',
      'METRICS_RECONCILIATION',
    ]),
    qualifyingMinutes: z.number().int().nonnegative(),
    ratedCallsCount: z.number().int().nonnegative(),
    rolling90DayRating: z.number().min(0).max(5).nullable(),
    createdAtIso: z.iso.datetime(),
  })
  .refine((event) => {
    const previous = level.options.indexOf(event.previousLevel);
    const current = level.options.indexOf(event.newLevel);
    return (
      previous !== current &&
      (event.direction === 'INCREASED'
        ? current > previous
        : current < previous)
    );
  });
export type HostRankEvent = z.infer<typeof rankEvent>;

export async function getHostRank(signal?: AbortSignal): Promise<HostRank> {
  const { result } = await withSamvadTokenRefresh(
    (accessToken) =>
      requestSamvadApi<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: 'hosts/rank',
        signal,
      }),
    signal,
  );
  const parsed = rank.safeParse(result);
  if (!parsed.success)
    throw new Error(
      'The server returned an unreadable rank. Please try again.',
      { cause: parsed.error },
    );
  return parsed.data;
}

export async function getHostRankEvent(
  eventId: string,
  signal?: AbortSignal,
): Promise<HostRankEvent> {
  if (!/^[a-f\d]{24}$/i.test(eventId))
    throw new Error('This rank update is unavailable.');
  const id = eventId.toLowerCase();
  const { result } = await withSamvadTokenRefresh(
    (accessToken) =>
      requestSamvadApi<unknown>({
        accessToken,
        cache: 'no-store',
        method: 'GET',
        path: `hosts/rank-events/${id}`,
        signal,
      }),
    signal,
  );
  const parsed = rankEvent.safeParse(result);
  if (!parsed.success || parsed.data.id.toLowerCase() !== id)
    throw new Error(
      'The server returned an unreadable rank update. Please try again.',
      { cause: parsed.error },
    );
  return parsed.data;
}
