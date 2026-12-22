import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { queryKeys, type Money } from '@connecto/domain';
import { frontendServices } from '@/services/adapters';
import { mobileRuntimeConfig } from '@/config/runtime';
import { useAuthStore } from '@/store/auth.store';
import {
  getHostEarnings,
  getHostWithdrawals,
  type HostWithdrawalPage,
} from '../finance/host-finance.api';
import {
  loadCallerWallet,
  loadWalletTransactions,
  loadWalletTransactionDetail,
  loadWalletTransactionPage,
} from '../finance/finance.adapters';

export const mobileDataIds = {
  customerId: 'customer_1',
  hostId: 'host_anjali',
  paymentId: 'payment_1',
  walletId: 'wallet_1',
} as const;

export const formatMoney = (money: Money) =>
  new Intl.NumberFormat('en-IN', {
    currency: money.currency,
    maximumFractionDigits: 0,
    style: 'currency',
  }).format(money.amountPaise / 100);

export const mobileDataLoaders = {
  customerCalls: () =>
    frontendServices.call.listCompletedCalls(mobileDataIds.customerId),
  customerProfile: () =>
    frontendServices.customer.getProfile(mobileDataIds.customerId),
  hostCalls: () =>
    frontendServices.call.listCompletedCalls(mobileDataIds.hostId),
  hostDashboard: () => frontendServices.host.getDashboard(mobileDataIds.hostId),
  hosts: () => frontendServices.customer.listHosts(),
  notifications: () =>
    frontendServices.notification.listNotifications(mobileDataIds.customerId),
  referrals: () =>
    frontendServices.referral.listReferrals(mobileDataIds.customerId),
  supportTickets: () =>
    frontendServices.support.listTickets(mobileDataIds.customerId),
  transactions: loadWalletTransactions,
  wallet: loadCallerWallet,
};

export const useCustomerProfileQuery = (enabled = true) =>
  useQuery({
    enabled,
    queryFn: mobileDataLoaders.customerProfile,
    queryKey: queryKeys.customer.profile(mobileDataIds.customerId),
  });

export const hostEarningsKey = (sessionId: string | null) =>
  ['host', sessionId ?? 'signed-out', 'earnings'] as const;
export const hostWithdrawalsKey = (sessionId: string | null) =>
  ['host', sessionId ?? 'signed-out', 'withdrawals'] as const;

export const useEarningsQuery = () => {
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  return useQuery({
    enabled: sessionId !== null && role === 'host',
    queryFn: async ({ signal }) => {
      if (sessionId === null)
        throw new Error('Sign in as a Host to view earnings.');
      const result = await getHostEarnings(sessionId, signal);
      if (useAuthStore.getState().sessionId !== sessionId)
        throw new Error('Your account changed. Reopen Earnings.');
      return result;
    },
    queryKey: hostEarningsKey(sessionId),
  });
};

export const useTransactionsQuery = (enabled = true) => {
  const sessionId = useAuthStore((state) => state.sessionId);

  return useQuery({
    enabled: enabled && sessionId !== null,
    queryFn: mobileDataLoaders.transactions,
    queryKey: queryKeys.wallet.transactions(sessionId ?? 'signed-out'),
  });
};

export const useWalletTransactionHistoryQuery = () => {
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  return useInfiniteQuery({
    enabled:
      sessionId !== null &&
      role === 'customer' &&
      mobileRuntimeConfig.providerMode !== 'mock',
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (
      page: Awaited<ReturnType<typeof loadWalletTransactionPage>>,
    ) => page.nextCursor ?? undefined,
    queryFn: async ({ pageParam, signal }) => {
      const page = await loadWalletTransactionPage(pageParam, signal);
      if (useAuthStore.getState().sessionId !== sessionId)
        throw new Error('Your account changed. Reopen Transactions.');
      return page;
    },
    queryKey: [
      ...queryKeys.wallet.transactions(sessionId ?? 'signed-out'),
      'pages',
    ],
  });
};

export const useWalletTransactionDetailQuery = (transactionId: string) => {
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  return useQuery({
    enabled:
      sessionId !== null &&
      role === 'customer' &&
      mobileRuntimeConfig.providerMode !== 'mock' &&
      transactionId.length > 0,
    queryFn: async ({ signal }) => {
      const detail = await loadWalletTransactionDetail(transactionId, signal);
      if (useAuthStore.getState().sessionId !== sessionId)
        throw new Error('Your account changed. Reopen Transactions.');
      return detail;
    },
    queryKey: [
      ...queryKeys.wallet.transactions(sessionId ?? 'signed-out'),
      'detail',
      transactionId,
    ],
  });
};

export const useWalletQuery = () => {
  const sessionId = useAuthStore((state) => state.sessionId);

  return useQuery({
    enabled: sessionId !== null,
    queryFn: mobileDataLoaders.wallet,
    queryKey: queryKeys.wallet.detail(sessionId ?? 'signed-out'),
  });
};

export const useWithdrawalsQuery = () => {
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  return useInfiniteQuery({
    enabled: sessionId !== null && role === 'host',
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage: HostWithdrawalPage) =>
      lastPage.nextCursor ?? undefined,
    queryFn: async ({ pageParam, signal }): Promise<HostWithdrawalPage> => {
      if (sessionId === null)
        throw new Error('Sign in as a Host to view withdrawals.');
      const result = await getHostWithdrawals(
        sessionId,
        typeof pageParam === 'string' ? pageParam : undefined,
        signal,
      );
      if (useAuthStore.getState().sessionId !== sessionId)
        throw new Error('Your account changed. Reopen Earnings.');
      return result;
    },
    queryKey: hostWithdrawalsKey(sessionId),
  });
};
