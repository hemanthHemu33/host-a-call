import { z } from 'zod';

import {
  requestSamvadApi,
  SamvadApiError,
} from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';

const callStateSchema = z.enum([
  'REQUESTED',
  'RINGING',
  'ACCEPTED',
  'CONNECTING',
  'CONNECTED_GRACE',
  'ACTIVE_VOICE',
  'VIDEO_SWITCH_PENDING',
  'ACTIVE_VIDEO',
  'RECONNECTING',
  'ENDING',
  'ENDED',
  'REJECTED',
  'MISSED',
  'FAILED',
]);

const activeCallSchema = z.object({
  acceptedAt: z.iso.datetime().nullable(),
  appId: z.string().min(1).nullable(),
  channelName: z.string().min(1),
  peerDisplayName: z.string().nullable(),
  peerAvatarUrl: z.string().nullable().optional(),
  peerLanguage: z.string().nullable().optional(),
  voiceRatePaise: z.number().int().nonnegative().optional(),
  peerId: z.string().min(1),
  requestedAt: z.iso.datetime(),
  ringDurationSeconds: z.number().int().nonnegative(),
  sessionId: z.uuid(),
  state: callStateSchema,
  token: z.string().min(1).nullable(),
  userId: z.string().min(1),
});

const initiatedCallSchema = z.object({
  agoraChannelName: z.string().min(1),
  ringDurationSeconds: z.number().int().nonnegative(),
  sessionId: z.uuid(),
  state: z.literal('RINGING'),
});

const acceptedCallSchema = z.object({
  appId: z.string().min(1),
  channelName: z.string().min(1),
  hostToken: z.string().min(1),
  sessionId: z.uuid(),
  state: z.literal('CONNECTING'),
});

const mediaStateSchema = z.object({
  billingPaused: z.boolean(),
  revision: z.number().int().nonnegative(),
  endReason: z.string().nullable(),
  fundedUntilAt: z.iso.datetime().nullable(),
  connectedAt: z.iso.datetime().nullable().optional(),
  ratePerMinInr: z.number().nonnegative(),
  videoRatePerMinInr: z.number().nonnegative(),
  reconnectDeadlineAt: z.iso.datetime().nullable(),
  reconnectId: z.string().nullable(),
  serverNow: z.iso.datetime(),
  sessionId: z.uuid(),
  state: callStateSchema,
  videoRequestExpiresAt: z.iso.datetime().nullable(),
  videoRequestedBy: z.string().nullable(),
  videoRequestId: z.uuid().nullable().optional(),
});

const callEndSchema = z.object({
  amountKind: z.enum(['CALLER_CHARGE', 'HOST_EARNINGS']).optional(),
  amountPaise: z.number().int().nonnegative().optional(),
  chargedInr: z.number().nonnegative(),
  endReason: z.string(),
  hostEarnedInr: z.number().nonnegative(),
  hostBonusPaise: z.number().int().nonnegative().optional(),
  isRefunded: z.boolean().optional(),
  peerDisplayName: z.string().nullable().optional(),
  receipt: z.object({
    totalChargeInr: z.number().nonnegative(),
    videoMinutesFormatted: z.string(),
    videoRate: z.string(),
    voiceMinutesFormatted: z.string(),
    voiceRate: z.string(),
  }),
  sessionId: z.uuid(),
  state: z.enum(['ENDED', 'REJECTED', 'MISSED', 'FAILED']),
  videoSeconds: z.number().int().nonnegative(),
  voiceSeconds: z.number().int().nonnegative(),
});

const hostLevelSchema = z.enum(['STARTER', 'ACTIVE', 'PRO', 'EXPERT', 'ELITE']);

const hostDashboardSchema = z
  .object({
    host: z.object({
      id: z.string().min(1),
      displayName: z.string().min(1),
      avatarUrl: z.string().optional(),
      currentLevel: hostLevelSchema.optional(),
      presence: z.enum(['ONLINE', 'BUSY', 'OFFLINE']),
      status: z.string(),
    }),
    level: z.object({ currentLevel: hostLevelSchema }).optional(),
    today: z.object({
      callsCompleted: z.number().int().nonnegative(),
      earningsPaise: z.number().int().nonnegative(),
    }),
    wallet: z.object({
      lifetimeEarnedPaise: z.number().int().nonnegative(),
      pendingBalancePaise: z.number().int().nonnegative(),
      settledBalancePaise: z.number().int().nonnegative(),
    }),
  })
  .transform((dashboard, context) => {
    const currentLevel =
      dashboard.host.currentLevel ?? dashboard.level?.currentLevel;
    if (currentLevel === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['host', 'currentLevel'],
        message: 'Host level is missing.',
      });
      return z.NEVER;
    }
    return {
      host: { ...dashboard.host, currentLevel },
      today: dashboard.today,
      wallet: dashboard.wallet,
    };
  });

const hostLeaderboardItemSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  avatarUrl: z.string(),
  language: z.string().nullable(),
  level: hostLevelSchema,
  earningsPaise: z.number().int().nonnegative(),
  callsCompleted: z.number().int().nonnegative(),
  position: z.number().int().positive(),
});
const hostLeaderboardSchema = z
  .object({
    items: z.array(hostLeaderboardItemSchema).max(5),
    currentHost: hostLeaderboardItemSchema.nullable().optional(),
  })
  .transform((result) => ({
    items: result.items,
    currentHost: result.currentHost ?? null,
  }));

const presenceSchema = z.object({
  isOnline: z.boolean(),
  presence: z.enum(['ONLINE', 'BUSY', 'OFFLINE']),
  userId: z.string().min(1),
});

const tokenSchema = z.object({
  channelName: z.string().min(1),
  sessionId: z.uuid(),
  token: z.string().min(1),
});

export type ActiveCall = z.infer<typeof activeCallSchema>;
export type CallEnd = z.infer<typeof callEndSchema>;
export type CallMediaState = z.infer<typeof mediaStateSchema>;

export type HostLeaderboardItem = z.infer<
  typeof hostLeaderboardSchema
>['items'][number];

const callRequest = async <T>(
  schema: z.ZodType<T>,
  input: {
    body?: Record<string, unknown>;
    method: 'GET' | 'POST';
    path: string;
    signal?: AbortSignal;
  },
): Promise<T> => {
  const { result } = await withSamvadTokenRefresh((accessToken) =>
    requestSamvadApi<unknown>({ ...input, accessToken, cache: 'no-store' }),
  );
  const parsed = schema.safeParse(result);
  if (!parsed.success) {
    throw new Error(
      'The server returned an unreadable response. Please try again.',
      {
        cause: parsed.error,
      },
    );
  }
  return parsed.data;
};

const callPath = (sessionId: string, suffix = '') =>
  `calls/${encodeURIComponent(sessionId)}${suffix}`;

export const getActiveCall = (signal?: AbortSignal) =>
  callRequest(activeCallSchema.nullable(), {
    method: 'GET',
    path: 'calls/active',
    signal,
  });

export const initiateVoiceCall = (hostId: string) =>
  callRequest(initiatedCallSchema, {
    method: 'POST',
    path: 'calls/initiate',
    body: { hostId },
  });

export const acceptVoiceCall = (sessionId: string) =>
  callRequest(acceptedCallSchema, {
    method: 'POST',
    path: callPath(sessionId, '/accept'),
  });

export const rejectVoiceCall = (sessionId: string) =>
  callRequest(z.object({ sessionId: z.uuid(), state: z.literal('REJECTED') }), {
    method: 'POST',
    path: callPath(sessionId, '/reject'),
  });

export const startVoiceGrace = (sessionId: string) =>
  callRequest(z.object({ sessionId: z.uuid(), state: callStateSchema }), {
    method: 'POST',
    path: callPath(sessionId, '/grace/start'),
  });

export const getVoiceMediaState = (sessionId: string, signal?: AbortSignal) =>
  callRequest(mediaStateSchema.loose(), {
    method: 'GET',
    path: callPath(sessionId, '/media-state'),
    signal,
  });

export const requestCallVideo = (sessionId: string) =>
  callRequest(
    mediaStateSchema.refine(
      (value) =>
        value.state === 'VIDEO_SWITCH_PENDING' &&
        typeof value.videoRequestId === 'string',
    ),
    {
      method: 'POST',
      path: callPath(sessionId, '/video/request'),
    },
  );

export const respondCallVideo = (
  sessionId: string,
  accept: boolean,
  videoRequestId?: string | null,
) => {
  if (!z.uuid().safeParse(videoRequestId).success)
    return Promise.reject(
      new Error('This video request changed. Refresh and try again.'),
    );
  return callRequest(mediaStateSchema, {
    method: 'POST',
    path: callPath(sessionId, '/video/respond'),
    body: { accept, videoRequestId },
  });
};

export const returnCallToVoice = (sessionId: string) =>
  callRequest(mediaStateSchema, {
    method: 'POST',
    path: callPath(sessionId, '/video/to-voice'),
  });

export const reportVoiceMediaConnection = (
  sessionId: string,
  connected: boolean,
  reconnectId?: string,
) =>
  callRequest(mediaStateSchema, {
    method: 'POST',
    path: callPath(sessionId, '/media-connection'),
    body: { connected, ...(reconnectId === undefined ? {} : { reconnectId }) },
  });

export const renewVoiceToken = (sessionId: string) =>
  callRequest(tokenSchema, {
    method: 'POST',
    path: callPath(sessionId, '/rtc-token'),
  });

export const endVoiceCall = (sessionId: string, reason = 'Hangup') =>
  callRequest(callEndSchema, {
    method: 'POST',
    path: callPath(sessionId, '/end'),
    body: { reason },
  });

export const getVoiceCallReceipt = (sessionId: string, signal?: AbortSignal) =>
  callRequest(callEndSchema, {
    method: 'GET',
    path: callPath(sessionId, '/receipt'),
    signal,
  });

export const normalizeHostDashboardError = (
  cause: unknown,
  path: 'hosts/dashboard' | 'hosts/leaderboard',
): Error => {
  if (
    path === 'hosts/leaderboard' &&
    cause instanceof SamvadApiError &&
    cause.status === 404
  ) {
    return new Error(
      'Leaderboard is temporarily unavailable. Please try again later.',
    );
  }
  if (
    cause instanceof TypeError ||
    (cause instanceof Error &&
      /fetch failed|network request failed|ConnectException/i.test(
        cause.message,
      ))
  ) {
    return new Error(
      'Could not reach the service. Check your connection and retry.',
    );
  }
  return cause instanceof Error
    ? cause
    : new Error('Could not load the data. Please try again.');
};

const hostDashboardRequest = async <T>(
  schema: z.ZodType<T>,
  path: 'hosts/dashboard' | 'hosts/leaderboard',
  signal?: AbortSignal,
): Promise<T> => {
  try {
    return await callRequest(schema, { method: 'GET', path, signal });
  } catch (cause) {
    throw normalizeHostDashboardError(cause, path);
  }
};

export const getLiveHostDashboard = (signal?: AbortSignal) =>
  hostDashboardRequest(hostDashboardSchema, 'hosts/dashboard', signal);

export const getLiveHostLeaderboard = (signal?: AbortSignal) =>
  hostDashboardRequest(hostLeaderboardSchema, 'hosts/leaderboard', signal);

export const setLiveHostPresence = (isOnline: boolean) =>
  callRequest(presenceSchema, {
    method: 'POST',
    path: 'hosts/presence',
    body: { isOnline },
  });
