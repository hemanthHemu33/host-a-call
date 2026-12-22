import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth.store';
import { mobileRuntimeConfig } from '@/config/runtime';
import {
  getNotification,
  getNotificationPage,
  getNotificationPreferences,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  saveNotificationPreferences,
  type NotificationPushPreferences,
} from './notifications.api';

const keys = {
  list: (id: string) => ['account-notifications', id, 'list'] as const,
  count: (id: string) => ['account-notifications', id, 'count'] as const,
  preferences: (id: string) =>
    ['account-notifications', id, 'preferences'] as const,
  detail: (id: string, notificationId: string) =>
    ['account-notifications', id, 'detail', notificationId] as const,
};

const useAccountKey = () =>
  useAuthStore((state) => state.sessionId) ?? 'signed-out';

export const useAccountNotifications = () => {
  const account = useAccountKey();
  return useInfiniteQuery({
    enabled:
      account !== 'signed-out' && mobileRuntimeConfig.providerMode !== 'mock',
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => getNotificationPage(pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    queryKey: keys.list(account),
    select: (data) => data.pages.flatMap((page) => page.items),
    refetchOnMount: 'always',
  });
};

export const useAccountNotification = (id: string | null) => {
  const account = useAccountKey();
  return useQuery({
    enabled:
      account !== 'signed-out' &&
      id !== null &&
      mobileRuntimeConfig.providerMode !== 'mock',
    queryFn: ({ signal }) => {
      if (!id) throw new Error('Notification ID is required.');
      return getNotification(id, signal);
    },
    queryKey: keys.detail(account, id ?? 'missing'),
  });
};

export const useAccountNotificationPreferences = () => {
  const account = useAccountKey();
  return useQuery({
    enabled:
      account !== 'signed-out' && mobileRuntimeConfig.providerMode !== 'mock',
    queryFn: ({ signal }) => getNotificationPreferences(signal),
    queryKey: keys.preferences(account),
  });
};

export const useUnreadAccountNotificationCount = () => {
  const account = useAccountKey();
  return useQuery({
    enabled:
      account !== 'signed-out' && mobileRuntimeConfig.providerMode !== 'mock',
    queryFn: ({ signal }) => getUnreadNotificationCount(signal),
    queryKey: keys.count(account),
  });
};

const useRefreshNotifications = () => {
  const account = useAccountKey();
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.list(account) }),
      queryClient.invalidateQueries({ queryKey: keys.count(account) }),
    ]);
  };
};

export const useReadAccountNotification = () => {
  const refresh = useRefreshNotifications();
  return useMutation({ mutationFn: markNotificationRead, onSettled: refresh });
};

export const useReadAllAccountNotifications = () => {
  const account = useAccountKey();
  const refresh = useRefreshNotifications();
  return useMutation({
    mutationFn: () => markAllNotificationsRead(account),
    onSettled: refresh,
  });
};

export const useSaveAccountNotificationPreferences = () => {
  const account = useAccountKey();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (push: NotificationPushPreferences) =>
      saveNotificationPreferences(push, account),
    onSuccess: async (push) => {
      queryClient.setQueryData(keys.preferences(account), push);
      await queryClient.invalidateQueries({
        queryKey: keys.preferences(account),
      });
    },
  });
};
