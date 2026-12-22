import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { languageSchema, type Customer } from '@connecto/domain';

import {
  mobileDataIds,
  useCustomerProfileQuery,
} from '@/features/data/mobileDataHooks';
import { mobileRuntimeConfig } from '@/config/runtime';
import { useAuthStore } from '@/store/auth.store';
import { getSamvadCallerProfile } from '@/features/auth/samvad-auth.api';
import { requestProfileForAccount } from '@/features/auth/profile-request';

import { customerAccountAdapter } from './customer-account.adapters';
import { getSupportTickets, getSupportTicket } from './support.api';
import {
  type CustomerNotificationCategory,
  type NotificationPreferences,
} from './customer-account.models';

const customerAccountQueryKeys = {
  blockedHosts: (customerId: string) =>
    ['customer-account', 'blocked-hosts', customerId] as const,
  deleteAccount: (customerId: string) =>
    ['customer-account', 'delete-account', customerId] as const,
  notifications: (customerId: string) =>
    ['customer-account', 'notifications', customerId] as const,
  notificationPreferences: (customerId: string) =>
    ['customer-account', 'notification-preferences', customerId] as const,
  reports: (customerId: string) =>
    ['customer-account', 'reports', customerId] as const,
  supportDraft: (customerId: string) =>
    ['customer-account', 'support-draft', customerId] as const,
  supportTicket: (customerId: string, ticketId: string) =>
    ['customer-account', 'support-ticket', customerId, ticketId] as const,
  supportTickets: (customerId: string) =>
    ['customer-account', 'support-tickets', customerId] as const,
} as const;

const useSupportCustomerId = () => {
  const sessionId = useAuthStore((state) => state.sessionId);
  return mobileRuntimeConfig.providerMode === 'mock'
    ? mobileDataIds.customerId
    : sessionId;
};

export const invalidateCustomerAccountQueries = async (
  queryClient: ReturnType<typeof useQueryClient>,
  customerId: string = mobileDataIds.customerId,
  ticketId?: string | null,
) => {
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: [...customerAccountQueryKeys.blockedHosts(customerId)],
    }),
    queryClient.invalidateQueries({
      queryKey: [...customerAccountQueryKeys.deleteAccount(customerId)],
    }),
    queryClient.invalidateQueries({
      queryKey: [...customerAccountQueryKeys.notifications(customerId)],
    }),
    queryClient.invalidateQueries({
      queryKey: [
        ...customerAccountQueryKeys.notificationPreferences(customerId),
      ],
    }),
    queryClient.invalidateQueries({
      queryKey: [...customerAccountQueryKeys.reports(customerId)],
    }),
    queryClient.invalidateQueries({
      queryKey: [...customerAccountQueryKeys.supportDraft(customerId)],
    }),
    queryClient.invalidateQueries({
      queryKey: [...customerAccountQueryKeys.supportTickets(customerId)],
    }),
    ...(ticketId === undefined || ticketId === null
      ? []
      : [
          queryClient.invalidateQueries({
            queryKey: [
              ...customerAccountQueryKeys.supportTicket(customerId, ticketId),
            ],
          }),
        ]),
  ]);
};

export const useCustomerNotificationFeedQuery = (
  customerId: string = mobileDataIds.customerId,
) =>
  useQuery({
    enabled: mobileRuntimeConfig.providerMode === 'mock',
    queryFn: () => customerAccountAdapter.listNotifications(customerId),
    queryKey: customerAccountQueryKeys.notifications(customerId),
  });

export const useCustomerNotificationPreferencesQuery = (
  customerId: string = mobileDataIds.customerId,
) =>
  useQuery({
    enabled: mobileRuntimeConfig.providerMode === 'mock',
    queryFn: () =>
      customerAccountAdapter.getNotificationPreferences(customerId),
    queryKey: customerAccountQueryKeys.notificationPreferences(customerId),
  });

export const useCustomerSupportTicketsQuery = () => {
  const customerId = useSupportCustomerId();
  return useInfiniteQuery({
    enabled: customerId !== null,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }) => {
      if (customerId === null)
        throw new Error('Sign in to view support tickets.');
      return mobileRuntimeConfig.providerMode === 'mock'
        ? {
            items: await customerAccountAdapter.listSupportTickets(customerId),
            nextCursor: null,
          }
        : getSupportTickets(pageParam, signal);
    },
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    queryKey: customerAccountQueryKeys.supportTickets(
      customerId ?? 'signed-out',
    ),
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    select: (data) => data.pages.flatMap((page) => page.items),
  });
};

export const useCustomerSupportTicketQuery = (ticketId: string | null) => {
  const customerId = useSupportCustomerId();
  return useQuery({
    enabled: ticketId !== null && customerId !== null,
    queryFn: ({ signal }) =>
      ticketId === null
        ? Promise.resolve(null)
        : mobileRuntimeConfig.providerMode === 'mock'
          ? customerAccountAdapter.getSupportTicket(ticketId)
          : getSupportTicket(ticketId, signal),
    queryKey: customerAccountQueryKeys.supportTicket(
      customerId ?? 'signed-out',
      ticketId ?? 'missing',
    ),
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: (query) =>
      query.state.data?.status === 'closed' ? false : 30_000,
  });
};

export const useCustomerSupportDraftQuery = () => {
  const customerId = useSupportCustomerId();
  return useQuery({
    enabled: customerId !== null,
    queryFn: () => {
      if (customerId === null)
        throw new Error('Sign in to view your support draft.');
      return customerAccountAdapter.getSupportDraft(customerId);
    },
    queryKey: customerAccountQueryKeys.supportDraft(customerId ?? 'signed-out'),
  });
};

export const useDeleteAccountStateQuery = (
  customerId: string = mobileDataIds.customerId,
) =>
  useQuery({
    queryFn: () => customerAccountAdapter.getDeleteAccountState(customerId),
    queryKey: customerAccountQueryKeys.deleteAccount(customerId),
    refetchOnMount: 'always',
  });

export const useMarkNotificationReadMutation = (
  customerId: string = mobileDataIds.customerId,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (notificationId: string) =>
      customerAccountAdapter.markNotificationRead(customerId, notificationId),
    onSuccess: async () => {
      await invalidateCustomerAccountQueries(queryClient, customerId);
    },
  });
};

export const useMarkAllNotificationsReadMutation = (
  customerId: string = mobileDataIds.customerId,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () =>
      customerAccountAdapter.markAllNotificationsRead(customerId),
    onSuccess: async () => {
      await invalidateCustomerAccountQueries(queryClient, customerId);
    },
  });
};

export const useUpdateNotificationPreferencesMutation = (
  customerId: string = mobileDataIds.customerId,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (preferences: NotificationPreferences) =>
      customerAccountAdapter.updateNotificationPreferences({
        customerId,
        preferences,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [
          ...customerAccountQueryKeys.notificationPreferences(customerId),
        ],
      });
    },
  });
};

export const useTriggerLocalNotificationPreviewMutation = (
  customerId: string = mobileDataIds.customerId,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (category: CustomerNotificationCategory) =>
      customerAccountAdapter.triggerLocalNotificationPreview({
        category,
        customerId,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...customerAccountQueryKeys.notifications(customerId)],
      });
    },
  });
};

export const useRequestDeleteAccountMutation = (
  customerId: string = mobileDataIds.customerId,
  onDeleted?: () => Promise<void>,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (balances: {
      cashPaise: number;
      promotionalPaise: number;
      pendingCashRestorationPaise?: number;
    }) => customerAccountAdapter.requestDeleteAccount(customerId, balances),
    onSuccess: async (result) => {
      if ('deleted' in result) {
        await onDeleted?.();
        return;
      }
      await queryClient.invalidateQueries({
        queryKey: [...customerAccountQueryKeys.deleteAccount(customerId)],
      });
    },
    onError: async () => {
      await queryClient.invalidateQueries({
        queryKey: [...customerAccountQueryKeys.deleteAccount(customerId)],
      });
    },
  });
};

export const callerProfileKey = (sessionId: string | null) =>
  ['caller', 'profile', sessionId ?? 'signed-out'] as const;

export const useCustomerProfileSettingsQuery = () => {
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const liveQuery = useQuery({
    enabled:
      mobileRuntimeConfig.providerMode !== 'mock' &&
      sessionId !== null &&
      role === 'customer',
    queryKey: callerProfileKey(sessionId),
    queryFn: async ({ signal }): Promise<Customer> => {
      const result = await requestProfileForAccount(
        sessionId,
        'customer',
        (token, requestSignal) => getSamvadCallerProfile(token, requestSignal),
        signal,
      );
      if (result.user.id !== sessionId)
        throw new Error('Your account changed. Reopen Profile.');
      return {
        id: result.user.id,
        displayName: result.profile.displayName,
        gender: result.profile.gender === 'MALE' ? 'man' : 'woman',
        ageConfirmed: result.profile.ageConfirmed,
        ...(result.profile.dateOfBirth && {
          dateOfBirthIso: result.profile.dateOfBirth.slice(0, 10),
        }),
        preferredLanguages: result.profile.preferredLanguages.map((value) =>
          languageSchema.parse(value),
        ),
        profileImageUri: result.profile.avatarUrl,
        notificationPermission: 'unknown',
        referralCode: '',
        walletId: '',
      };
    },
    staleTime: 15_000,
    retry: false,
  });
  const mockQuery = useCustomerProfileQuery(
    mobileRuntimeConfig.providerMode === 'mock',
  );
  return mobileRuntimeConfig.providerMode === 'mock' ? mockQuery : liveQuery;
};
