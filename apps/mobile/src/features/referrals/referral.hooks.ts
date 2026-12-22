import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { mobileRuntimeConfig } from '@/config/runtime';
import { useAuthStore } from '@/store/auth.store';
import { loadReferralHistoryPage } from './referral.adapters';
import type {
  ReferralOverview,
  ReferralHistoryRecord,
} from './referral.models';

import {
  referralFeatureAdapter,
  type ReferralShareInput,
  type ReferralShareResult,
} from './referral.adapters';

const referralFeatureQueryKeys = {
  detail: (customerId: string, referralId: string) =>
    ['referrals', 'detail', customerId, referralId] as const,
  overview: (customerId: string, ownReferralCode: string) =>
    ['referrals', 'overview', customerId, ownReferralCode] as const,
  uiState: ['referrals', 'ui-state'] as const,
};

export const useReferralOverviewQuery = (
  customerId: string,
  ownReferralCode: string,
) =>
  useInfiniteQuery({
    enabled:
      customerId.trim().length > 0 &&
      (mobileRuntimeConfig.providerMode !== 'mock' ||
        ownReferralCode.trim().length > 0),
    initialPageParam: null as string | null,
    staleTime: 30000,
    queryFn: async ({
      pageParam,
      signal,
    }): Promise<{
      overview: ReferralOverview | null;
      items: ReferralHistoryRecord[];
      nextCursor: string | null;
    }> => {
      if (pageParam !== null) {
        const page = await loadReferralHistoryPage(
          customerId,
          pageParam,
          signal,
        );
        return { ...page, overview: null };
      }
      const overview = await referralFeatureAdapter.getReferralOverview({
        customerId,
        ownReferralCode,
        signal,
      });
      return {
        overview,
        items: overview.history,
        nextCursor: overview.nextCursor,
      };
    },
    getNextPageParam: (page) => page.nextCursor,
    select: (data) => {
      const overview = data.pages[0].overview;
      if (!overview) throw new Error('Referral overview is missing.');
      return {
        ...overview,
        history: [
          ...new Map(
            data.pages
              .flatMap((page) => page.items)
              .map((row) => [row.id, row]),
          ).values(),
        ],
      };
    },
    queryKey: referralFeatureQueryKeys.overview(customerId, ownReferralCode),
  });

export const useReferralDetailQuery = (
  customerId: string,
  ownReferralCode: string,
  referralId: string | null,
) =>
  useQuery({
    enabled:
      referralId !== null &&
      customerId.trim().length > 0 &&
      (mobileRuntimeConfig.providerMode !== 'mock' ||
        ownReferralCode.trim().length > 0),
    queryFn: ({ signal }) =>
      referralFeatureAdapter.getReferralDetail({
        customerId,
        ownReferralCode,
        referralId: referralId ?? '',
        signal,
      }),
    queryKey:
      referralId === null
        ? referralFeatureQueryKeys.detail(customerId, 'missing')
        : referralFeatureQueryKeys.detail(customerId, referralId),
  });

export const useReferralUiStateQuery = () => {
  const owner = useAuthStore((state) => state.sessionId);
  return useQuery({
    enabled: mobileRuntimeConfig.providerMode === 'mock' || owner !== null,
    queryFn: () => referralFeatureAdapter.getUiState(),
    queryKey: [...referralFeatureQueryKeys.uiState, owner ?? 'mock'],
  });
};

export const useShareReferralMutation = () =>
  useMutation<ReferralShareResult, Error, ReferralShareInput>({
    mutationFn: (input: ReferralShareInput) =>
      referralFeatureAdapter.shareReferralInvitation(input),
  });

export const useCopyReferralLinkMutation = () =>
  useMutation<ReferralShareResult, Error, ReferralShareInput>({
    mutationFn: (input: ReferralShareInput) =>
      referralFeatureAdapter.copyReferralLink(input),
  });
