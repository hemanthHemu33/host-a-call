import { z } from 'zod';

import {
  createApiError,
  FrontendApiError,
  languageSchema,
  type HostAvailability,
  type HostRank,
} from '@connecto/domain';

import {
  getSamvadCallerWallet,
  getSamvadDiscoveryFilterPage,
  getSamvadDiscoveryHostsPage,
  getSamvadDiscoveryHost,
  getSamvadProfile,
  SamvadApiError,
  type SamvadDiscoveryHost,
  type SamvadDiscoveryQuery,
} from '@/features/auth/samvad-auth.api';
import { withSamvadTokenRefresh } from '@/features/auth/samvad-session.storage';

import type {
  DiscoveryContext,
  DiscoveryHost,
  DiscoveryFilterPage,
} from './discovery.types';

const callerProfileSchema = z.object({
  profile: z
    .object({
      preferredLanguages: z.array(z.string()),
    })
    .nullable(),
});

const availabilityByPresence = {
  BUSY: 'busy',
  OFFLINE: 'offline',
  ONLINE: 'online',
} as const satisfies Record<SamvadDiscoveryHost['presence'], HostAvailability>;

const rankByLevel = {
  ACTIVE: 'silver',
  ELITE: 'diamond',
  EXPERT: 'platinum',
  PRO: 'gold',
  STARTER: 'bronze',
} as const satisfies Record<SamvadDiscoveryHost['hostLevel'], HostRank>;

const parseSupportedLanguages = (values: readonly string[]) => [
  ...new Set(
    values.flatMap((value) => {
      const normalized = value.trim().toLocaleLowerCase('en');
      const language = languageSchema.options.find(
        (candidate) => candidate.toLocaleLowerCase('en') === normalized,
      );
      return language === undefined ? [] : [language];
    }),
  ),
];

const normalizeUniqueStrings = (values: readonly string[]) => [
  ...new Set(values.map((value) => value.trim()).filter(Boolean)),
];

export const mapSamvadDiscoveryHost = (
  host: SamvadDiscoveryHost,
): DiscoveryHost | null => {
  const languages = parseSupportedLanguages(host.languages);
  const [language] = languages;

  if (language === undefined) {
    return null;
  }

  return {
    availability: availabilityByPresence[host.presence],
    categories: normalizeUniqueStrings(host.categories),
    displayName: host.displayName,
    id: host.id,
    isNewHost: host.ratingCount === 0,
    language,
    languages,
    ...(host.avatarUrl === null ? {} : { profileImageUri: host.avatarUrl }),
    rank: rankByLevel[host.hostLevel],
    rating: host.rating,
    ratingCount: host.ratingCount,
    videoRate: {
      amountPaise: Math.round(host.videoRatePerMinInr * 100),
      currency: 'INR',
    },
    ...(host.voiceIntroUrl === null || host.voiceIntroUrl === undefined
      ? {}
      : {
          voiceIntro: {
            durationSeconds: host.voiceIntroDurationSeconds ?? 0,
            recordingUri: host.voiceIntroUrl,
          },
        }),
    voiceRate: {
      amountPaise: Math.round(host.voiceRatePerMinInr * 100),
      currency: 'INR',
    },
  };
};

const discoveryApiError = (error: unknown) => {
  if (__DEV__ && error instanceof z.ZodError) {
    console.warn(
      '[discovery] Invalid API response',
      error.issues.map(({ code, message, path }) => ({ code, message, path })),
    );
  }

  if (error instanceof FrontendApiError) {
    return error;
  }

  if (error instanceof SamvadApiError) {
    const code =
      error.status === 401
        ? 'unauthorized'
        : error.status === 403
          ? 'forbidden'
          : error.status === 404
            ? 'not-found'
            : error.status >= 500
              ? 'server'
              : 'validation';

    return new FrontendApiError(
      createApiError({
        code,
        message:
          code === 'unauthorized'
            ? 'Your session expired. Please sign in again.'
            : error.message,
        retryable:
          code === 'server' && error.code !== 'DISCOVERY_BUDGET_UNAVAILABLE',
      }),
    );
  }

  if (error instanceof Error && error.name === 'AbortError') {
    return error;
  }

  if (error instanceof TypeError) {
    return new FrontendApiError(
      createApiError({
        code: 'offline',
        message: 'Connect to the internet and try again.',
        retryable: true,
      }),
    );
  }

  return new FrontendApiError(
    createApiError({
      code: 'server',
      message: 'Home data could not be loaded. Please try again.',
      retryable: false,
    }),
  );
};

export const loadDiscoveryContext = async (
  signal?: AbortSignal,
): Promise<DiscoveryContext> => {
  try {
    const { result } = await withSamvadTokenRefresh(async (accessToken) => {
      const [wallet, profileResponse] = await Promise.all([
        getSamvadCallerWallet(accessToken, signal),
        getSamvadProfile(accessToken, signal),
      ]);

      return { profileResponse, wallet };
    });
    const profile = callerProfileSchema.parse(result.profileResponse).profile;

    return {
      preferredLanguages: parseSupportedLanguages(
        profile?.preferredLanguages ?? [],
      ),
      wallet: {
        balance: {
          amountPaise: result.wallet.totalUsablePaise,
          currency: 'INR',
        },
        id: result.wallet.walletId,
      },
    };
  } catch (error: unknown) {
    throw discoveryApiError(error);
  }
};

export const loadDiscoveryFilterPage = async (
  after?: string,
  signal?: AbortSignal,
  before?: string,
): Promise<DiscoveryFilterPage> => {
  try {
    const { result } = await withSamvadTokenRefresh((accessToken) =>
      getSamvadDiscoveryFilterPage(accessToken, after, signal, before),
    );
    return {
      ...result,
      intents: normalizeUniqueStrings(result.intents).filter(
        (intent) => intent.toLocaleLowerCase() !== 'all',
      ),
      languages: parseSupportedLanguages(result.languages),
    };
  } catch (error: unknown) {
    throw discoveryApiError(error);
  }
};

export const loadDiscoveryPage = async (
  filters: SamvadDiscoveryQuery,
  after?: string,
  signal?: AbortSignal,
  before?: string,
) => {
  try {
    const { result } = await withSamvadTokenRefresh(
      (accessToken) =>
        getSamvadDiscoveryHostsPage(
          accessToken,
          filters,
          after,
          signal,
          before,
        ),
      signal,
    );
    return {
      hosts: result.hosts.flatMap((host) => {
        const mapped = mapSamvadDiscoveryHost(host);
        return mapped === null ? [] : [mapped];
      }),
      nextCursor: result.nextCursor,
      previousCursor: result.previousCursor,
    };
  } catch (error: unknown) {
    throw discoveryApiError(error);
  }
};

export const loadDiscoveryCallTarget = async (
  hostId: string,
  signal?: AbortSignal,
) => {
  try {
    const { result } = await withSamvadTokenRefresh(async (accessToken) => {
      const [profile, wallet] = await Promise.all([
        getSamvadDiscoveryHost(accessToken, hostId, signal),
        getSamvadCallerWallet(accessToken, signal),
      ]);
      return { profile, wallet };
    });
    const host = mapSamvadDiscoveryHost(result.profile);
    if (host === null || host.id.toLowerCase() !== hostId.toLowerCase())
      throw new FrontendApiError(
        createApiError({
          code: 'not-found',
          message: 'This Host is unavailable.',
          retryable: false,
        }),
      );
    return {
      host,
      wallet: {
        id: result.wallet.walletId,
        balance: {
          amountPaise: result.wallet.totalUsablePaise,
          currency: 'INR' as const,
        },
      },
    };
  } catch (error: unknown) {
    throw discoveryApiError(error);
  }
};
