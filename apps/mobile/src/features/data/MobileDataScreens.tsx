import { HostEarningsBreakdown } from '@/features/finance/HostEarningsBreakdown';
import {
  isProfileMutationCancelled,
  requestProfileForAccount,
  requestProfileWithSession,
} from '@/features/auth/profile-request';
import { newRequestKey as newWithdrawalRequestKey } from '@/utils/request-key';
import { useFocusedQueryRefresh } from '@/data/focused-query';
import {
  useQuery,
  useMutation,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { BottomSheetModal } from '@gorhom/bottom-sheet';
import {
  Check,
  ChevronRight,
  Gift,
  IndianRupee,
  Landmark,
  Languages,
  MapPin,
  Calendar,
  Edit3,
  Plus,
  Phone,
  PhoneIncoming,
  Settings,
  ShieldCheck,
  Smartphone,
  Star,
  UserRound,
  Wallet,
} from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Animated,
  Alert,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  normalizeApiError,
  languageSchema,
  type Money,
  type Withdrawal,
} from '@connecto/domain';
import { replaceAppRoute } from '@/navigation/typed-navigation';
import {
  KeyboardScreen,
  ScrollScreen,
  useResponsiveLayout,
} from '@/components/layout';
import { Button } from '@/components/ui/controls';
import { Banner } from '@/components/ui/feedback';
import { TextField } from '@/components/ui/fields';
import { floatingTabBarBaseContentInset } from '@/components/ui/FloatingTabBar';
import {
  AppHeader,
  BackHeader,
  SectionHeader,
} from '@/components/ui/navigation';
import {
  Avatar,
  Card,
  EmptyState,
  ErrorState,
  ListRow,
  RankBadge,
  Skeleton,
  StatusBadge,
} from '@/components/ui/surfaces';
import { ui } from '@/components/ui/theme';
import type { IconComponent } from '@/components/ui/types';
import { appRoutes } from '@/navigation/routes';
import { mobileRuntimeConfig } from '@/config/runtime';
import { useAuthStore } from '@/store/auth.store';
import {
  useProfileMutationScope,
  useProfileFormSession,
  type ProfileMutationTask,
} from '@/features/auth/profile-mutation-scope';
import {
  getSamvadHostProfile,
  SamvadApiError,
  getSamvadHostPayoutMethods,
  addSamvadHostPendingBank,
  removeSamvadHostUnverifiedBank,
  setSamvadHostPrimaryBank,
  saveSamvadHostPendingUpi,
  verifySamvadHostBank,
  refreshSamvadHostBankVerification,
  verifySamvadHostUpi,
  refreshSamvadHostUpiVerification,
  updateSamvadHostProfile,
  type SamvadHostProfileResponse,
} from '@/features/auth/samvad-auth.api';
import { getCustomerAvatarOptionsForGender } from '@/assets/avatars/customer-avatars';
import { getSafetyReports } from '@/features/safety/safety.api';
import {
  getLiveHostDashboard,
  getLiveHostLeaderboard,
  type HostLeaderboardItem,
} from '@/features/calls/voice-call.api';
import {
  subscribeHostAvailability,
  updateHostAvailability,
} from '@/features/calls/host-availability';
import { useLiveCallStore } from '@/features/calls/voice-call.state';
import { useHaptics } from '@/motion/MotionProvider';
import { requestHostWithdrawal } from '@/features/finance/host-finance.api';
import { HostWithdrawalReviewSheet } from '@/features/finance/HostWithdrawalReviewSheet';
import { getHostRank } from '@/features/ranking/host-rank.api';
import {
  clearHostWithdrawalIntent,
  readHostWithdrawalIntent,
  saveHostWithdrawalIntent,
  type HostWithdrawalIntent,
} from '@/features/finance/host-withdrawal-intent';
import {
  formatMoney,
  hostEarningsKey,
  hostWithdrawalsKey,
  useEarningsQuery,
  useWithdrawalsQuery,
} from './mobileDataHooks';

type QueryBoundaryProps<T> = {
  children: (data: T) => React.ReactNode;
  emptyMessage?: string;
  emptyTitle?: string;
  isEmpty?: (data: T) => boolean;
  query: Pick<
    UseQueryResult<T>,
    'data' | 'error' | 'isError' | 'isPending' | 'refetch'
  >;
};

function QueryBoundary<T>({
  children,
  emptyMessage = 'Try a different scenario or refresh this screen.',
  emptyTitle = 'Nothing here yet',
  isEmpty,
  query,
}: QueryBoundaryProps<T>) {
  if (query.isPending) {
    return (
      <Card>
        <Skeleton lines={4} />
      </Card>
    );
  }

  if (query.isError) {
    const error = normalizeApiError(query.error);

    return (
      <ErrorState
        message={error.message}
        onRetry={() => {
          void query.refetch();
        }}
        title={error.code === 'offline' ? 'Offline' : 'Could not load'}
      />
    );
  }

  if (query.data === undefined) {
    return (
      <EmptyState
        message="The service returned no readable data."
        title="No data"
      />
    );
  }

  if (isEmpty?.(query.data) === true) {
    return <EmptyState message={emptyMessage} title={emptyTitle} />;
  }

  return <>{children(query.data)}</>;
}

function DataScreenFrame({
  children,
  reserveFloatingTab = false,
  subtitle,
  testID,
  title,
}: {
  children: React.ReactNode;
  reserveFloatingTab?: boolean;
  subtitle: string;
  testID: string;
  title: string;
}) {
  return (
    <ScrollScreen
      bottomContentInset={
        reserveFloatingTab ? floatingTabBarBaseContentInset : 0
      }
      testID={testID}
    >
      <AppHeader subtitle={subtitle} title={title} />
      {children}
    </ScrollScreen>
  );
}

const oneLineDate = (iso: string) => iso.slice(0, 10);

const hostLevelRank = {
  STARTER: 'bronze',
  ACTIVE: 'silver',
  PRO: 'gold',
  EXPERT: 'platinum',
  ELITE: 'diamond',
} as const;

const formatHostEarnings = (amountPaise: number) =>
  formatMoney({ amountPaise, currency: 'INR' });

function HostDashboardWordmark() {
  return (
    <View
      accessibilityLabel="Connecto"
      accessibilityRole="image"
      style={styles.hostDashboardWordmark}
    >
      <Text style={styles.hostDashboardLogo}>Connecto</Text>
      <View style={styles.hostDashboardLogoAccent} />
    </View>
  );
}

function HostHeaderIconButton({
  accessibilityLabel,
  icon: Icon,
  onPress,
  tone = 'default',
}: {
  accessibilityLabel: string;
  icon: IconComponent;
  onPress: () => void;
  tone?: 'default' | 'primary';
}) {
  const color =
    tone === 'primary' ? ui.color.brand.primary : ui.color.text.primary;

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      hitSlop={ui.hitSlop}
      onPress={onPress}
      style={({ pressed }) => [
        styles.hostHeaderIconButton,
        pressed ? styles.pressed : null,
      ]}
    >
      <Icon color={color} size={34} strokeWidth={2.4} />
    </Pressable>
  );
}

function HostAvailabilityToggle({
  disabled,
  onPress,
  online,
}: {
  disabled: boolean;
  onPress: () => void;
  online: boolean;
}) {
  const [progress] = useState(() => new Animated.Value(online ? 1 : 0));

  useEffect(() => {
    Animated.timing(progress, {
      duration: 260,
      easing: Easing.out(Easing.cubic),
      toValue: online ? 1 : 0,
      useNativeDriver: false,
    }).start();
  }, [online, progress]);

  const trackColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['rgba(143,133,140,0.58)', ui.color.brand.primary],
  });
  const knobTranslate = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 26],
  });

  return (
    <Pressable
      accessibilityLabel={`Set host ${online ? 'offline' : 'online'}`}
      accessibilityRole="switch"
      accessibilityState={{
        checked: online,
        disabled,
      }}
      disabled={disabled}
      hitSlop={ui.hitSlop}
      onPress={onPress}
      style={[
        styles.hostAvailabilitySwitch,
        disabled ? styles.hostAvailabilitySwitchDisabled : null,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          styles.hostAvailabilitySwitchTrack,
          { backgroundColor: trackColor },
        ]}
      />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.hostAvailabilityKnob,
          { transform: [{ translateX: knobTranslate }] },
        ]}
      />
    </Pressable>
  );
}

function HostDashboardMetricTile({
  actionAccessibilityLabel,
  label,
  onPress,
  value,
}: {
  actionAccessibilityLabel?: string;
  label: string;
  onPress?: () => void;
  value: string;
}) {
  const content = (
    <Card style={styles.hostDashboardMetricTile}>
      <View style={styles.hostDashboardMetricHeader}>
        <Text style={styles.hostDashboardMetricLabel}>{label}</Text>
        {onPress === undefined ? null : (
          <View style={styles.hostDashboardMetricAction}>
            <ChevronRight
              color={ui.color.brand.primary}
              size={16}
              strokeWidth={2.6}
            />
          </View>
        )}
      </View>
      <Text
        adjustsFontSizeToFit
        minimumFontScale={0.74}
        numberOfLines={1}
        style={styles.hostDashboardMetricValue}
      >
        {value}
      </Text>
    </Card>
  );

  if (onPress === undefined) {
    return content;
  }

  return (
    <Pressable
      accessibilityHint="Opens the detailed earnings screen."
      accessibilityLabel={actionAccessibilityLabel ?? label}
      accessibilityRole="button"
      hitSlop={ui.hitSlop}
      onPress={onPress}
      style={({ pressed }) => [
        styles.hostDashboardMetricPressable,
        pressed ? styles.pressed : null,
      ]}
    >
      {content}
    </Pressable>
  );
}

function HostDashboardLeaderboardRow({ item }: { item: HostLeaderboardItem }) {
  const { position } = item;

  return (
    <Card style={styles.hostLeaderboardRow} variant="strong">
      <View style={styles.hostLeaderboardPosition}>
        <Text style={styles.hostLeaderboardPositionText}>
          {String(position)}
        </Text>
      </View>
      <Avatar
        label={item.displayName}
        size="sm"
        {...(item.avatarUrl.length === 0
          ? {}
          : { source: { uri: item.avatarUrl } })}
      />
      <View style={styles.flex}>
        <View style={styles.hostLeaderboardNameRow}>
          <Text
            adjustsFontSizeToFit
            minimumFontScale={0.78}
            numberOfLines={1}
            style={styles.hostLeaderboardName}
          >
            {item.displayName}
          </Text>
          <RankBadge label={item.level} rank={hostLevelRank[item.level]} />
        </View>
        <Text style={styles.hostLeaderboardMeta}>
          {String(item.callsCompleted)} calls
          {item.language ? ` · ${item.language}` : ''}
        </Text>
      </View>
      <View style={styles.hostLeaderboardEarnings}>
        <Text
          adjustsFontSizeToFit
          minimumFontScale={0.72}
          numberOfLines={1}
          style={styles.hostLeaderboardAmount}
        >
          {formatHostEarnings(item.earningsPaise)}
        </Text>
        <Text style={styles.hostLeaderboardCaption}>Earnings</Text>
      </View>
    </Card>
  );
}

function HostDashboardCurrentPositionCard({
  item,
}: {
  item: HostLeaderboardItem;
}) {
  return (
    <Card style={styles.hostLeaderboardCurrentPositionCard} variant="strong">
      <View style={styles.hostLeaderboardCurrentPositionNumber}>
        <Text style={styles.hostLeaderboardCurrentPositionNumberText}>
          #{String(item.position)}
        </Text>
      </View>
      <View style={styles.flex}>
        <Text style={styles.hostLeaderboardCurrentPositionEyebrow}>
          YOUR LEADERBOARD POSITION
        </Text>
        <View style={styles.hostLeaderboardNameRow}>
          <Text numberOfLines={1} style={styles.hostLeaderboardName}>
            {item.displayName}
          </Text>
          <RankBadge label={item.level} rank={hostLevelRank[item.level]} />
        </View>
      </View>
      <View style={styles.hostLeaderboardEarnings}>
        <Text style={styles.hostLeaderboardAmount}>
          {formatHostEarnings(item.earningsPaise)}
        </Text>
        <Text style={styles.hostLeaderboardCaption}>Earnings</Text>
      </View>
    </Card>
  );
}

const hostWithdrawalQuickAmounts = [500, 1000, 2000, 5000] as const;
const hostWithdrawalMinimumPaise = 50000;
const hostWithdrawalDefaultRupees = '500';
const hostUpiIdPattern = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{2,64}$/;

type HostWithdrawalAmountValidation =
  { kind: 'invalid'; message: string } | { kind: 'valid'; money: Money };
type HostWithdrawalPayoutMethod = 'bank' | 'upi';

type HostPayoutAccount = {
  accountNumberLast4: string;
  bankName: string;
  holderName: string;
  id: string;
  ifsc: string;
  primary: boolean;
  status:
    'PENDING_VERIFICATION' | 'VERIFYING' | 'VERIFIED' | 'VERIFICATION_FAILED';
  verificationSubmitted?: boolean;
};

const readParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;
const hostBankAccountAddRoute = (returnTo: string) => ({
  params: { returnTo },
  pathname: appRoutes.hostBankAccountAdd.path,
});

const hostPayoutAccountsQueryKey = (sessionId: string | null) =>
  ['host', sessionId ?? 'signed-out', 'payout-accounts'] as const;

const hostPayoutQueryOptions = (
  owner: ReturnType<typeof useProfileFormSession>,
) => ({
  enabled:
    owner.userId !== null &&
    owner.role === 'host' &&
    mobileRuntimeConfig.providerMode !== 'mock',
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    requestProfileWithSession(
      { userId: owner.userId ?? '', role: 'host', version: owner.version },
      (token, requestSignal) =>
        getSamvadHostPayoutMethods(token, requestSignal),
      signal,
    ),
  queryKey: hostPayoutAccountsQueryKey(owner.userId),
  staleTime: 15_000,
  retry: false,
});

const useHostPayoutMethodsQuery = () =>
  useQuery(hostPayoutQueryOptions(useProfileFormSession()));

const useHostPayoutAccountsQuery = () => {
  return useQuery({
    ...hostPayoutQueryOptions(useProfileFormSession()),
    select: (result) => result.banks,
  });
};

function useHostPayoutAction<T>(
  scope: ReturnType<typeof useProfileMutationScope>,
  operation: (input: T, token: string, signal: AbortSignal) => Promise<unknown>,
  options: {
    profile?: boolean;
    onSuccess?: () => void;
    onSettled?: () => void;
    cleanup?: (input: T) => void;
  } = {},
) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: ({ input, task }: { input: T; task: ProfileMutationTask }) =>
      task.request((token, signal) => operation(input, token, signal)),
    onSuccess: (_data, { task }) => {
      task.assertCurrent();
      options.onSuccess?.();
    },
    onSettled: async (_data, _error, { input, task }) => {
      try {
        if (task.isCurrent()) {
          options.onSettled?.();
          await Promise.all([
            queryClient.invalidateQueries({
              queryKey: hostPayoutAccountsQueryKey(task.userId),
            }),
            ...(options.profile
              ? [
                  queryClient.invalidateQueries({
                    queryKey: hostProfileKey(task.userId),
                  }),
                ]
              : []),
          ]);
        }
      } finally {
        options.cleanup?.(input);
        task.finish();
      }
    },
  });
  return {
    isPending: mutation.isPending,
    isError: mutation.isError && !isProfileMutationCancelled(mutation.error),
    error: mutation.error,
    submit: (input: T) => {
      const task = scope.begin();
      if (task) mutation.mutate({ input, task });
    },
  };
}

const useRemoveHostBankMutation = (
  scope: ReturnType<typeof useProfileMutationScope>,
) =>
  useHostPayoutAction(scope, (id: string, token, signal) =>
    removeSamvadHostUnverifiedBank(token, id, signal),
  );

const confirmRemoveHostBank = (
  account: HostPayoutAccount,
  remove: (id: string) => void,
) => {
  let selected = false;
  Alert.alert(
    'Remove bank account?',
    `Remove ${account.bankName} ending ${account.accountNumberLast4}? Existing withdrawal requests will keep their saved payout destination.`,
    [
      {
        text: 'Cancel',
        style: 'cancel',
        onPress: () => {
          selected = true;
        },
      },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          if (selected) return;
          selected = true;
          remove(account.id);
        },
      },
    ],
    {
      cancelable: true,
      onDismiss: () => {
        selected = true;
      },
    },
  );
};

const createInrMoney = (amountPaise: number): Money => ({
  amountPaise: Math.max(0, Math.trunc(amountPaise)),
  currency: 'INR',
});

const parseHostWithdrawalAmount = (
  value: string,
  available: Money | undefined,
  minimumPaise = hostWithdrawalMinimumPaise,
  maximumPaise = 1_000_000,
): HostWithdrawalAmountValidation => {
  const normalized = value.trim().replace(/[,\s]/g, '');

  if (normalized.length === 0) {
    return {
      kind: 'invalid',
      message: 'Enter an amount to withdraw.',
    };
  }

  if (!/^\d+$/.test(normalized)) {
    return {
      kind: 'invalid',
      message: 'Use whole rupees only.',
    };
  }

  const amountPaise = Number(normalized) * 100;

  if (!Number.isSafeInteger(amountPaise)) {
    return {
      kind: 'invalid',
      message: 'Enter a smaller amount.',
    };
  }

  if (amountPaise < minimumPaise) {
    return {
      kind: 'invalid',
      message: `Minimum withdrawal is ${formatMoney(
        createInrMoney(minimumPaise),
      )}.`,
    };
  }

  if (amountPaise > maximumPaise) {
    return {
      kind: 'invalid',
      message: `Maximum withdrawal is ${formatMoney(createInrMoney(maximumPaise))}.`,
    };
  }

  if (available !== undefined && amountPaise > available.amountPaise) {
    return {
      kind: 'invalid',
      message: `Available balance is ${formatMoney(available)}.`,
    };
  }

  return { kind: 'valid', money: createInrMoney(amountPaise) };
};

const withdrawalStatusLabel = (status: Withdrawal['status']) =>
  status
    .split('-')
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ');

const withdrawalStatusTone = (
  status: Withdrawal['status'],
): 'error' | 'info' | 'success' | 'warning' => {
  if (status === 'paid') {
    return 'success';
  }

  if (status === 'failed' || status === 'cancelled') {
    return 'error';
  }

  if (status === 'requested' || status === 'compliance-review') {
    return 'warning';
  }

  return 'info';
};

function HostWithdrawalQuickAmount({
  amount,
  disabled,
  onPress,
  selected,
}: {
  amount: number;
  disabled: boolean;
  onPress: (amount: number) => void;
  selected: boolean;
}) {
  const money = createInrMoney(amount * 100);

  return (
    <Card
      style={[
        styles.hostWithdrawalQuickCard,
        selected ? styles.hostWithdrawalQuickCardSelected : null,
        disabled ? styles.hostWithdrawalQuickCardDisabled : null,
      ]}
      variant="strong"
    >
      <Pressable
        accessibilityLabel={`Withdraw ${formatMoney(money)}`}
        accessibilityRole="button"
        accessibilityState={{ disabled, selected }}
        disabled={disabled}
        hitSlop={ui.hitSlop}
        onPress={() => {
          onPress(amount);
        }}
        style={({ pressed }) => [
          styles.hostWithdrawalQuickPressable,
          pressed ? styles.pressed : null,
        ]}
      >
        <Text
          style={[
            styles.hostWithdrawalQuickText,
            selected ? styles.hostWithdrawalQuickTextSelected : null,
          ]}
        >
          {formatMoney(money)}
        </Text>
      </Pressable>
    </Card>
  );
}

function HostPayoutAccountCard({
  account,
  compact = false,
  onMakePrimary,
  onVerify,
  onRefresh,
  onRemove,
}: {
  account: HostPayoutAccount;
  compact?: boolean;
  onMakePrimary?: (accountId: string) => void;
  onVerify?: (accountId: string) => void;
  onRefresh?: (accountId: string) => void;
  onRemove?: (accountId: string) => void;
}) {
  return (
    <Card
      style={[
        styles.hostPayoutAccountCard,
        compact ? styles.hostPayoutAccountCardCompact : null,
        onMakePrimary === undefined
          ? null
          : styles.hostPayoutAccountCardSelectable,
      ]}
      variant="strong"
    >
      {onMakePrimary === undefined ? null : (
        <Pressable
          accessibilityLabel={
            account.primary
              ? `${account.bankName} is the primary bank account`
              : `Make ${account.bankName} primary`
          }
          accessibilityRole="checkbox"
          accessibilityState={{
            checked: account.primary,
            disabled: account.primary,
          }}
          disabled={account.primary}
          hitSlop={ui.hitSlop}
          onPress={() => {
            onMakePrimary(account.id);
          }}
          style={({ pressed }) => [
            styles.hostPayoutPrimaryControl,
            pressed ? styles.pressed : null,
          ]}
          testID={`host-payout-primary-${account.id}`}
        >
          <View
            style={[
              styles.hostPayoutPrimaryCheckbox,
              account.primary ? styles.hostPayoutPrimaryCheckboxChecked : null,
            ]}
          >
            {account.primary ? (
              <Check color={ui.color.text.inverse} size={17} strokeWidth={3} />
            ) : null}
          </View>
        </Pressable>
      )}
      <View style={styles.hostWithdrawalIconBubble}>
        <Landmark color={ui.color.brand.primary} size={24} />
      </View>
      <View style={styles.flex}>
        <View style={styles.hostPayoutAccountHeader}>
          <Text style={styles.hostPayoutAccountTitle}>{account.bankName}</Text>
          {account.primary ? (
            <StatusBadge label="Primary" tone="success" />
          ) : null}
        </View>
        <Text style={styles.hostPayoutAccountMeta}>
          {account.holderName} - Account ending {account.accountNumberLast4}
        </Text>
        <Text style={styles.hostWithdrawalHelper}>IFSC {account.ifsc}</Text>
        <Text style={styles.hostWithdrawalHelper}>
          {account.status === 'VERIFIED'
            ? 'Verified for withdrawals'
            : account.status === 'VERIFICATION_FAILED'
              ? 'Verification failed · check the details'
              : account.status === 'VERIFYING'
                ? 'Verification in progress · unavailable for withdrawals'
                : 'Pending verification · unavailable for withdrawals'}
        </Text>
        {!compact && (onVerify || onRefresh || onRemove) ? (
          <View style={styles.actionRow}>
            {onVerify &&
            account.status === 'PENDING_VERIFICATION' &&
            !account.verificationSubmitted ? (
              <Button
                title="Verify bank"
                variant="secondary"
                onPress={() => {
                  onVerify(account.id);
                }}
              />
            ) : null}
            {onRefresh && account.status !== 'VERIFIED' ? (
              <Button
                title="Check status"
                variant="secondary"
                onPress={() => {
                  onRefresh(account.id);
                }}
              />
            ) : null}
            {onRemove && account.status !== 'VERIFYING' ? (
              <Button
                title="Remove"
                variant="secondary"
                onPress={() => {
                  onRemove(account.id);
                }}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </Card>
  );
}

function HostWithdrawalPayoutMethodOption({
  Icon,
  description,
  label,
  method,
  onPress,
  selected,
}: {
  Icon: IconComponent;
  description: string;
  label: string;
  method: HostWithdrawalPayoutMethod;
  onPress: (method: HostWithdrawalPayoutMethod) => void;
  selected: boolean;
}) {
  return (
    <Card
      style={[
        styles.hostWithdrawalMethodCard,
        selected ? styles.hostWithdrawalMethodCardSelected : null,
      ]}
      variant="strong"
    >
      <Pressable
        accessibilityLabel={label}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        hitSlop={ui.hitSlop}
        onPress={() => {
          onPress(method);
        }}
        style={({ pressed }) => [
          styles.hostWithdrawalMethodPressable,
          pressed ? styles.pressed : null,
        ]}
      >
        <View
          style={[
            styles.hostWithdrawalMethodIcon,
            selected ? styles.hostWithdrawalMethodIconSelected : null,
          ]}
        >
          <Icon
            color={selected ? ui.color.text.inverse : ui.color.brand.primary}
            size={22}
          />
        </View>
        <View style={styles.flex}>
          <Text style={styles.hostWithdrawalMethodTitle}>{label}</Text>
          <Text style={styles.hostWithdrawalMethodDescription}>
            {description}
          </Text>
        </View>
        <View
          style={[
            styles.hostWithdrawalMethodRadio,
            selected ? styles.hostWithdrawalMethodRadioSelected : null,
          ]}
        >
          {selected ? (
            <View style={styles.hostWithdrawalMethodRadioDot} />
          ) : null}
        </View>
      </Pressable>
    </Card>
  );
}

function HostWithdrawalPayoutCard({
  accounts,
  method,
  onMethodChange,
  upiId,
  upiVerified,
}: {
  accounts: HostPayoutAccount[];
  method: HostWithdrawalPayoutMethod;
  onMethodChange: (method: HostWithdrawalPayoutMethod) => void;
  upiId: string;
  upiVerified: boolean;
}) {
  const selectedAccount =
    accounts.find(
      (account) => account.primary && account.status === 'VERIFIED',
    ) ??
    accounts.find((account) => account.status === 'VERIFIED') ??
    accounts.find((account) => account.primary) ??
    accounts[0];

  return (
    <View style={styles.hostWithdrawalPayoutSection}>
      <SectionHeader
        subtitle="Choose a verified UPI ID or bank account."
        title="Payout method"
      />
      <HostWithdrawalPayoutMethodOption
        Icon={Smartphone}
        description="Send to your verified UPI ID."
        label="Fast UPI"
        method="upi"
        onPress={onMethodChange}
        selected={method === 'upi'}
      />
      {method === 'upi' ? (
        <TextField
          editable={false}
          helperText={
            upiVerified
              ? 'Verified UPI payout method.'
              : 'Verify this UPI ID in Profile before withdrawing.'
          }
          inputMode="email"
          label="UPI ID"
          placeholder="name@bank"
          testID="host-withdrawal-upi-id"
          value={upiId}
        />
      ) : null}
      <HostWithdrawalPayoutMethodOption
        Icon={Landmark}
        description={
          selectedAccount === undefined
            ? 'Add a bank account from profile.'
            : `${selectedAccount.status === 'VERIFIED' ? 'Verified' : 'Pending'} bank account ending ${selectedAccount.accountNumberLast4}.`
        }
        label="Bank account"
        method="bank"
        onPress={onMethodChange}
        selected={method === 'bank'}
      />
      {selectedAccount === undefined ? null : (
        <HostPayoutAccountCard account={selectedAccount} compact />
      )}
      <Text style={styles.hostWithdrawalHelper}>
        Withdrawal status is updated after provider processing.
      </Text>
    </View>
  );
}

function HostWithdrawalHistoryRow({
  withdrawal,
  onPress,
}: {
  withdrawal: Withdrawal;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View withdrawal ${formatMoney(withdrawal.amount)}, ${withdrawalStatusLabel(withdrawal.status)}`}
      onPress={onPress}
      testID={`host-withdrawal-${withdrawal.id}`}
    >
      <Card style={styles.hostWithdrawalHistoryCard} variant="strong">
        <View style={styles.hostWithdrawalIconBubble}>
          <IndianRupee color={ui.color.brand.primary} size={22} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.hostWithdrawalHistoryTitle}>
            {formatMoney(withdrawal.amount)}
          </Text>
          <Text style={styles.hostWithdrawalHistoryMeta}>
            Requested {oneLineDate(withdrawal.requestedAtIso)}
          </Text>
        </View>
        <StatusBadge
          label={withdrawalStatusLabel(withdrawal.status)}
          tone={withdrawalStatusTone(withdrawal.status)}
        />
      </Card>
    </Pressable>
  );
}

export function HostDashboardScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const queryClient = useQueryClient();
  const sessionId = useAuthStore((state) => state.sessionId);
  const incoming = useLiveCallStore((state) => state.active);
  const signalingConnected = useLiveCallStore(
    (state) => state.signalingConnected,
  );
  const dashboard = useQuery({
    enabled: sessionId !== null,
    queryKey: ['live-host-dashboard', sessionId],
    queryFn: ({ signal }) => getLiveHostDashboard(signal),
    refetchInterval: 30_000,
  });
  const profile = useLiveHostProfile(
    dashboard.data?.host.avatarUrl === undefined,
  );
  const leaderboard = useQuery({
    enabled: sessionId !== null && dashboard.isSuccess,
    queryKey: ['live-host-leaderboard', sessionId, 'host'],
    queryFn: ({ signal }) => getLiveHostLeaderboard(signal),
    refetchInterval: 5 * 60_000,
  });
  const updateAvailability = useMutation({
    mutationFn: (online: boolean) => {
      if (sessionId === null)
        throw new Error('Sign in to update availability.');
      return updateHostAvailability(sessionId, online);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['live-host-dashboard', sessionId],
      });
      haptics.success();
    },
    onError: () => {
      haptics.reject();
    },
  });
  useEffect(
    () =>
      subscribeHostAvailability((accountId) => {
        if (accountId === sessionId)
          void queryClient.invalidateQueries({
            queryKey: ['live-host-dashboard', sessionId],
          });
      }),
    [queryClient, sessionId],
  );

  return (
    <ScrollScreen
      bottomContentInset={floatingTabBarBaseContentInset}
      contentStyle={styles.hostDashboardContent}
      testID="host-dashboard-data-screen"
    >
      <View style={styles.hostDashboardTopBar}>
        <HostDashboardWordmark />
        <HostHeaderIconButton
          accessibilityLabel="Open settings"
          icon={Settings}
          onPress={() => {
            router.push(appRoutes.hostSettings.path);
          }}
        />
      </View>

      <QueryBoundary query={dashboard}>
        {(data) => {
          const online = data.host.presence !== 'OFFLINE';
          const avatarUrl =
            data.host.avatarUrl ?? profile.data?.profile.avatarUrl ?? '';

          return (
            <View style={styles.hostDashboardStack}>
              <Card style={styles.hostDashboardHero} variant="strong">
                <View style={styles.hostDashboardHeroTop}>
                  <Avatar
                    label={data.host.displayName}
                    size="lg"
                    {...(avatarUrl.length === 0
                      ? {}
                      : { source: { uri: avatarUrl } })}
                  />
                  <View style={styles.hostAvailabilityControl}>
                    <HostAvailabilityToggle
                      disabled={
                        updateAvailability.isPending ||
                        data.host.presence === 'BUSY' ||
                        (!signalingConnected && !online)
                      }
                      onPress={() => {
                        updateAvailability.mutate(!online);
                      }}
                      online={online}
                    />
                    <Text style={styles.hostAvailabilityText}>
                      {data.host.presence}
                    </Text>
                  </View>
                </View>

                <View style={styles.hostDashboardHeroCopy}>
                  <Text numberOfLines={1} style={styles.hostWelcomeText}>
                    Welcome Back {data.host.displayName}
                  </Text>
                  <Pressable
                    accessibilityLabel="View my level and ranking rules"
                    accessibilityRole="button"
                    hitSlop={ui.hitSlop}
                    onPress={() => {
                      router.push(appRoutes.hostRankDetails.path);
                    }}
                  >
                    <RankBadge
                      label={data.host.currentLevel}
                      rank={hostLevelRank[data.host.currentLevel]}
                    />
                  </Pressable>
                </View>
              </Card>

              {updateAvailability.isError ? (
                <Banner
                  title="Could not update availability"
                  message={normalizeApiError(updateAvailability.error).message}
                  tone="error"
                />
              ) : null}
              {!signalingConnected ? (
                <Banner
                  title="Calls are disconnected"
                  message="Check your connection. You may not receive calls until it reconnects."
                  tone="warning"
                />
              ) : null}

              {incoming?.state === 'RINGING' ? (
                <Card style={styles.hostIncomingCallCard} variant="strong">
                  <View style={styles.hostIncomingCallRow}>
                    <View style={styles.hostIncomingCallIcon}>
                      <PhoneIncoming color={ui.color.brand.primary} size={24} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={styles.hostIncomingCallTitle}>
                        Incoming voice call
                      </Text>
                      <Text style={styles.hostIncomingCallMeta}>
                        {[
                          incoming.peerDisplayName ?? 'Caller',
                          incoming.peerLanguage,
                          incoming.voiceRatePaise === undefined
                            ? null
                            : `${formatHostEarnings(incoming.voiceRatePaise)}/min`,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </View>
                  </View>
                  <Button
                    icon={PhoneIncoming}
                    onPress={() => {
                      router.push(appRoutes.callIncoming.path);
                    }}
                    testID="host-dashboard-open-incoming-call"
                    title="Open call"
                  />
                </Card>
              ) : null}

              <View style={styles.hostDashboardMetricRow}>
                <HostDashboardMetricTile
                  label="Today Earnings"
                  value={formatHostEarnings(data.today.earningsPaise)}
                />
                <HostDashboardMetricTile
                  actionAccessibilityLabel="Open total earnings details"
                  label="Total Earnings"
                  onPress={() => {
                    router.push(appRoutes.hostEarnings.path);
                  }}
                  value={formatHostEarnings(data.wallet.lifetimeEarnedPaise)}
                />
              </View>

              <View style={styles.hostRecentSection}>
                <SectionHeader
                  actionLabel="View ranks"
                  onAction={() => {
                    router.push(appRoutes.hostLeaderboard.path);
                  }}
                  subtitle="Hosts ranked by lifetime earnings."
                  title="Host Earnings Leaderboard"
                />
                <QueryBoundary
                  emptyMessage="Other host earnings will appear here."
                  emptyTitle="No leaderboard yet"
                  isEmpty={(result) =>
                    result.items.length === 0 && result.currentHost === null
                  }
                  query={leaderboard}
                >
                  {(result) => {
                    const currentHostItem =
                      result.currentHost ??
                      result.items.find((item) => item.id === data.host.id) ??
                      null;
                    const otherHosts = result.items.filter(
                      (item) => item.id !== data.host.id,
                    );

                    return (
                      <View style={styles.hostLeaderboardList}>
                        {currentHostItem === null ? (
                          <Banner
                            title="Not ranked yet"
                            message="Complete your first earning call to join the leaderboard."
                            tone="info"
                          />
                        ) : null}
                        {currentHostItem === null ? null : (
                          <HostDashboardCurrentPositionCard
                            item={currentHostItem}
                          />
                        )}
                        {otherHosts.map((item) => (
                          <HostDashboardLeaderboardRow
                            item={item}
                            key={item.id}
                          />
                        ))}
                      </View>
                    );
                  }}
                </QueryBoundary>
              </View>
            </View>
          );
        }}
      </QueryBoundary>
    </ScrollScreen>
  );
}

export function HostEarningsScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const earnings = useEarningsQuery();
  const withdrawals = useWithdrawalsQuery();

  return (
    <ScrollScreen
      bottomContentInset={floatingTabBarBaseContentInset}
      contentStyle={styles.hostEarningsContent}
      testID="host-earnings-data-screen"
    >
      <View style={styles.hostEarningsHeader}>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.hostEarningsTitle}>
            Earnings
          </Text>
          <Text style={styles.hostEarningsSubtitle}>
            Track payouts, pending amounts, and withdrawal requests.
          </Text>
        </View>
        <HostHeaderIconButton
          accessibilityLabel="Open settings"
          icon={Settings}
          onPress={() => {
            router.push(appRoutes.hostSettings.path);
          }}
        />
      </View>

      <QueryBoundary query={earnings}>
        {(earningsData) => (
          <View style={styles.hostEarningsStack}>
            <Card style={styles.hostEarningsHero} variant="strong">
              <View style={styles.hostEarningsHeroTop}>
                <View style={styles.hostEarningsHeroIcon}>
                  <Wallet color={ui.color.brand.primary} size={30} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.hostEarningsHeroLabel}>
                    Settled balance
                  </Text>
                  <Text
                    adjustsFontSizeToFit
                    minimumFontScale={0.72}
                    numberOfLines={1}
                    style={styles.hostEarningsHeroAmount}
                  >
                    {formatMoney(earningsData.available)}
                  </Text>
                </View>
              </View>
              <Button
                icon={IndianRupee}
                disabled={earningsData.withdrawalStatus !== 'READY'}
                onPress={() => {
                  router.push(appRoutes.hostWithdrawal.path);
                }}
                title="Withdraw balance"
              />
              {earningsData.withdrawalStatus === 'VERIFICATION_REQUIRED' ? (
                <Text style={styles.hostWithdrawalHelper}>
                  Add a payout method in Profile and wait for verification
                  before withdrawing.
                </Text>
              ) : null}
              {earningsData.withdrawalStatus === 'PAYOUTS_UNAVAILABLE' ? (
                <Text style={styles.hostWithdrawalHelper}>
                  Withdrawals are temporarily unavailable. Your earnings remain
                  in your balance.
                </Text>
              ) : null}
            </Card>

            <View style={styles.hostEarningsMetricGrid}>
              <HostDashboardMetricTile
                label="Pending"
                value={formatMoney(earningsData.pending)}
              />
              <HostDashboardMetricTile
                label="This week"
                value={formatMoney(earningsData.weekToDate)}
              />
              <HostDashboardMetricTile
                label="Lifetime"
                value={formatMoney(earningsData.lifetime)}
              />
            </View>
            <Button
              title="View earnings activity"
              variant="secondary"
              onPress={() => {
                router.push(appRoutes.hostEarningsActivity.path);
              }}
            />
            <HostEarningsBreakdown />
          </View>
        )}
      </QueryBoundary>

      <SectionHeader title="Withdrawal history" />
      <QueryBoundary
        emptyMessage="Submitted withdrawal requests will appear here."
        emptyTitle="No withdrawals yet"
        isEmpty={(data) => data.pages.every((page) => page.items.length === 0)}
        query={withdrawals}
      >
        {(data) => (
          <View style={styles.hostWithdrawalHistoryStack}>
            {data.pages
              .flatMap((page) => page.items)
              .map((withdrawal) => (
                <HostWithdrawalHistoryRow
                  key={withdrawal.id}
                  withdrawal={withdrawal}
                  onPress={() => {
                    haptics.selection();
                    router.push({
                      pathname: appRoutes.hostWithdrawalDetail.path,
                      params: { payoutId: withdrawal.id },
                    });
                  }}
                />
              ))}
            {withdrawals.hasNextPage ? (
              <Button
                title="Load more"
                variant="secondary"
                loading={withdrawals.isFetchingNextPage}
                onPress={() => {
                  void withdrawals.fetchNextPage();
                }}
              />
            ) : null}
          </View>
        )}
      </QueryBoundary>
    </ScrollScreen>
  );
}

export function HostWithdrawalScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const haptics = useHaptics();
  const reviewSheetRef = useRef<BottomSheetModal>(null);
  const sessionId = useAuthStore((state) => state.sessionId);
  const earnings = useEarningsQuery();
  const withdrawals = useWithdrawalsQuery();
  const payoutAccounts = useHostPayoutAccountsQuery();
  const payoutMethods = useHostPayoutMethodsQuery();
  const [amountText, setAmountText] = useState(hostWithdrawalDefaultRupees);
  const [payoutMethod, setPayoutMethod] =
    useState<HostWithdrawalPayoutMethod>('bank');
  const [requestKey, setRequestKey] = useState(newWithdrawalRequestKey);
  const [pendingIntent, setPendingIntent] =
    useState<HostWithdrawalIntent | null>(null);
  const [loadedIntentHostId, setLoadedIntentHostId] = useState<string | null>(
    null,
  );
  const [intentError, setIntentError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  const [review, setReview] = useState<{
    destination: string;
    hostId: string;
    intent: HostWithdrawalIntent;
  } | null>(null);
  const restoringIntent = loadedIntentHostId !== sessionId;
  const activeSubmittedId = !restoringIntent && sessionId ? submittedId : null;
  useEffect(() => {
    reviewSheetRef.current?.dismiss();
  }, [sessionId]);
  useEffect(() => {
    let active = true;
    if (!sessionId)
      return () => {
        active = false;
      };
    void readHostWithdrawalIntent(sessionId)
      .then((intent) => {
        if (!active) return;
        setReview(null);
        setSubmittedId(null);
        setIntentError(null);
        setPendingIntent(intent);
        setRequestKey(intent?.requestKey ?? newWithdrawalRequestKey());
        setAmountText(
          intent
            ? String(intent.amountPaise / 100)
            : hostWithdrawalDefaultRupees,
        );
        setPayoutMethod(intent?.methodId === 'upi' ? 'upi' : 'bank');
      })
      .catch((cause: unknown) => {
        if (active) {
          setReview(null);
          setSubmittedId(null);
          setPendingIntent(null);
          setIntentError(
            cause instanceof Error
              ? cause.message
              : 'Could not restore the previous request.',
          );
        }
      })
      .finally(() => {
        if (active) setLoadedIntentHostId(sessionId);
      });
    return () => {
      active = false;
    };
  }, [sessionId]);
  const validation = parseHostWithdrawalAmount(
    amountText,
    earnings.data?.available,
    earnings.data?.minimumWithdrawalPaise,
    earnings.data?.maximumWithdrawalPaise,
  );
  const amountErrorText =
    validation.kind === 'invalid' ? validation.message : undefined;
  const verifiedBank =
    payoutAccounts.data?.find(
      (account) => account.primary && account.status === 'VERIFIED',
    ) ?? payoutAccounts.data?.find((account) => account.status === 'VERIFIED');
  const selectedMethodId =
    payoutMethod === 'upi'
      ? payoutMethods.data?.upiStatus === 'VERIFIED'
        ? 'upi'
        : null
      : (verifiedBank?.id ?? null);
  const selectedDestination =
    payoutMethod === 'upi'
      ? payoutMethods.data?.upiId || null
      : verifiedBank
        ? `${verifiedBank.bankName} ending ${verifiedBank.accountNumberLast4}`
        : null;
  const requestMutation = useMutation({
    mutationFn: async ({
      hostId,
      intent,
      retry,
    }: {
      hostId: string;
      intent: HostWithdrawalIntent;
      retry: boolean;
    }) => {
      if (useAuthStore.getState().sessionId !== hostId) {
        throw new Error('Your account changed. Reopen Earnings.');
      }
      if (!retry) {
        await saveHostWithdrawalIntent(hostId, intent);
        if (useAuthStore.getState().sessionId !== hostId) {
          throw new Error('Your account changed. Reopen Earnings.');
        }
        setPendingIntent(intent);
      }
      setSubmittedId(null);
      return requestHostWithdrawal(
        intent.amountPaise,
        intent.methodId,
        intent.requestKey,
      );
    },
    onSuccess: async (result, { hostId }) => {
      let cleared = false;
      try {
        await clearHostWithdrawalIntent(hostId);
        cleared = true;
      } catch {
        // A retained intent is safe to retry because the backend returns the same payout.
      }
      if (useAuthStore.getState().sessionId !== hostId) return;
      if (cleared) {
        setPendingIntent(null);
        setRequestKey(newWithdrawalRequestKey());
      }
      setSubmittedId(result.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: hostEarningsKey(hostId) }),
        queryClient.invalidateQueries({ queryKey: hostWithdrawalsKey(hostId) }),
      ]);
      haptics.success();
    },
    onError: async (cause, { hostId }) => {
      if (
        cause instanceof SamvadApiError &&
        [400, 403].includes(cause.status)
      ) {
        try {
          await clearHostWithdrawalIntent(hostId);
          if (useAuthStore.getState().sessionId === hostId) {
            setPendingIntent(null);
            setRequestKey(newWithdrawalRequestKey());
          }
        } catch {
          // Keep the original request key if local storage cannot be cleared.
        }
      }
      if (useAuthStore.getState().sessionId === hostId) haptics.reject();
    },
  });
  const submitTitle = pendingIntent
    ? 'Retry previous withdrawal'
    : validation.kind === 'valid'
      ? `Review ${payoutMethod === 'upi' ? 'UPI' : 'bank'} withdrawal of ${formatMoney(
          validation.money,
        )}`
      : 'Review withdrawal';

  return (
    <>
      <KeyboardScreen
        bottomAction={
          activeSubmittedId ? (
            <Button
              title="View withdrawal status"
              onPress={() => {
                router.push({
                  pathname: appRoutes.hostWithdrawalDetail.path,
                  params: { payoutId: activeSubmittedId },
                });
              }}
            />
          ) : (
            <Button
              disabled={
                restoringIntent ||
                Boolean(intentError) ||
                requestMutation.isPending ||
                (!pendingIntent &&
                  (validation.kind !== 'valid' ||
                    selectedMethodId === null ||
                    !selectedDestination ||
                    earnings.data?.withdrawalStatus !== 'READY'))
              }
              icon={IndianRupee}
              loading={requestMutation.isPending}
              onPress={() => {
                if (
                  !sessionId ||
                  restoringIntent ||
                  intentError ||
                  requestMutation.isPending
                )
                  return;
                if (pendingIntent) {
                  requestMutation.mutate({
                    hostId: sessionId,
                    intent: pendingIntent,
                    retry: true,
                  });
                  return;
                }
                if (
                  validation.kind !== 'valid' ||
                  !selectedMethodId ||
                  !selectedDestination ||
                  earnings.data?.withdrawalStatus !== 'READY'
                )
                  return;
                requestMutation.reset();
                setReview({
                  hostId: sessionId,
                  intent: {
                    amountPaise: validation.money.amountPaise,
                    methodId: selectedMethodId,
                    requestKey,
                  },
                  destination: selectedDestination,
                });
                haptics.selection();
                reviewSheetRef.current?.present();
              }}
              testID="host-withdrawal-submit"
              title={submitTitle}
            />
          )
        }
        contentStyle={styles.hostWithdrawalContent}
        testID="host-withdrawal-screen"
      >
        <BackHeader
          onPress={() => {
            router.back();
          }}
          title="Withdrawal"
        />
        {earnings.data?.withdrawalStatus === 'VERIFICATION_REQUIRED' ? (
          <Banner
            title="Withdrawal unavailable"
            message="Add a payout method and wait for provider verification before withdrawing."
            tone="info"
          />
        ) : null}
        {earnings.data?.withdrawalStatus === 'PAYOUTS_UNAVAILABLE' ? (
          <Banner
            title="Withdrawals unavailable"
            message="Your balance is safe. Please try again later."
            tone="info"
          />
        ) : null}
        {payoutMethods.isError ? (
          <Banner
            title="Could not load payout methods"
            message={normalizeApiError(payoutMethods.error).message}
            tone="error"
          />
        ) : null}
        {requestMutation.isError ? (
          <Banner
            title="Withdrawal not submitted"
            message={normalizeApiError(requestMutation.error).message}
            tone="error"
          />
        ) : null}
        {intentError ? (
          <Banner
            title="Previous request needs support"
            message={intentError}
            tone="error"
          />
        ) : null}
        {pendingIntent && !submittedId ? (
          <Banner
            title="Previous request not confirmed"
            message="Retry to check your previous withdrawal safely. The same request key will be used."
            tone="info"
          />
        ) : null}
        {activeSubmittedId ? (
          <Banner
            title="Withdrawal requested"
            message="Your request is in the withdrawal history. We will update its status after provider processing."
            tone="success"
          />
        ) : null}

        <QueryBoundary query={earnings}>
          {(earningsData) => (
            <View style={styles.hostWithdrawalStack}>
              <Card style={styles.hostWithdrawalHero} variant="strong">
                <View style={styles.hostWithdrawalHeroTop}>
                  <View style={styles.hostWithdrawalIconBubbleLarge}>
                    <IndianRupee color={ui.color.brand.primary} size={30} />
                  </View>
                  <View style={styles.hostWithdrawalHeroCopy}>
                    <Text style={styles.hostWithdrawalHeroLabel}>
                      Available balance
                    </Text>
                    <Text
                      adjustsFontSizeToFit
                      minimumFontScale={0.72}
                      numberOfLines={1}
                      style={styles.hostWithdrawalHeroAmount}
                    >
                      {formatMoney(earningsData.available)}
                    </Text>
                  </View>
                </View>
                <View style={styles.hostWithdrawalHeroStats}>
                  <View style={styles.hostWithdrawalMiniStat}>
                    <Text style={styles.hostWithdrawalMiniLabel}>Pending</Text>
                    <Text style={styles.hostWithdrawalMiniValue}>
                      {formatMoney(earningsData.pending)}
                    </Text>
                  </View>
                  <View style={styles.hostWithdrawalMiniDivider} />
                  <View style={styles.hostWithdrawalMiniStat}>
                    <Text style={styles.hostWithdrawalMiniLabel}>
                      This week
                    </Text>
                    <Text style={styles.hostWithdrawalMiniValue}>
                      {formatMoney(earningsData.weekToDate)}
                    </Text>
                  </View>
                </View>
              </Card>

              <View style={styles.hostWithdrawalAmountSection}>
                <SectionHeader
                  subtitle="Choose a quick amount or enter a custom amount."
                  title="Withdrawal amount"
                />
                <View style={styles.hostWithdrawalQuickGrid}>
                  {hostWithdrawalQuickAmounts.map((amount) => {
                    const disabled =
                      Boolean(pendingIntent) ||
                      amount * 100 > earningsData.available.amountPaise;

                    return (
                      <HostWithdrawalQuickAmount
                        amount={amount}
                        disabled={disabled}
                        key={amount}
                        onPress={(nextAmount) => {
                          setAmountText(String(nextAmount));
                        }}
                        selected={amountText === String(amount)}
                      />
                    );
                  })}
                </View>
                <TextField
                  editable={!pendingIntent}
                  {...(amountErrorText === undefined
                    ? {}
                    : { errorText: amountErrorText })}
                  helperText="Whole rupee amounts only."
                  inputMode="numeric"
                  keyboardType="number-pad"
                  label="Custom amount"
                  onChangeText={(text) => {
                    setAmountText(text.replace(/[^\d]/g, ''));
                  }}
                  placeholder="Enter amount"
                  testID="host-withdrawal-amount"
                  value={amountText}
                />
              </View>

              <HostWithdrawalPayoutCard
                accounts={payoutAccounts.data ?? []}
                method={payoutMethod}
                onMethodChange={pendingIntent ? () => {} : setPayoutMethod}
                upiId={payoutMethods.data?.upiId ?? ''}
                upiVerified={payoutMethods.data?.upiStatus === 'VERIFIED'}
              />
            </View>
          )}
        </QueryBoundary>

        <SectionHeader title="Withdrawal history" />
        <QueryBoundary
          emptyMessage="Submitted withdrawal requests will appear here."
          emptyTitle="No withdrawals yet"
          isEmpty={(data) =>
            data.pages.every((page) => page.items.length === 0)
          }
          query={withdrawals}
        >
          {(data) => (
            <View style={styles.hostWithdrawalHistoryStack}>
              {data.pages
                .flatMap((page) => page.items)
                .map((withdrawal) => (
                  <HostWithdrawalHistoryRow
                    key={withdrawal.id}
                    withdrawal={withdrawal}
                    onPress={() => {
                      haptics.selection();
                      router.push({
                        pathname: appRoutes.hostWithdrawalDetail.path,
                        params: { payoutId: withdrawal.id },
                      });
                    }}
                  />
                ))}
              {withdrawals.hasNextPage ? (
                <Button
                  title="Load more"
                  variant="secondary"
                  loading={withdrawals.isFetchingNextPage}
                  onPress={() => {
                    void withdrawals.fetchNextPage();
                  }}
                />
              ) : null}
            </View>
          )}
        </QueryBoundary>
      </KeyboardScreen>
      <HostWithdrawalReviewSheet
        amount={
          review
            ? formatMoney({
                amountPaise: review.intent.amountPaise,
                currency: 'INR',
              })
            : ''
        }
        destination={review?.destination ?? ''}
        onCancel={() => {
          reviewSheetRef.current?.dismiss();
        }}
        onConfirm={() => {
          if (!review || requestMutation.isPending) return;
          reviewSheetRef.current?.dismiss();
          requestMutation.mutate({
            hostId: review.hostId,
            intent: review.intent,
            retry: false,
          });
        }}
        onDismiss={() => {
          setReview(null);
        }}
        pending={requestMutation.isPending}
        sheetRef={reviewSheetRef}
      />
    </>
  );
}

const hostProfileKey = (sessionId: string | null) =>
  ['host', sessionId ?? 'signed-out', 'profile'] as const;

const useLiveHostProfile = (enabled = true) => {
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  return useQuery({
    enabled: enabled && sessionId !== null && role === 'host',
    queryKey: hostProfileKey(sessionId),
    queryFn: async ({ signal }) => {
      const result = await requestProfileForAccount(
        sessionId,
        'host',
        (token, requestSignal) => getSamvadHostProfile(token, requestSignal),
        signal,
      );
      if (result.user.id !== sessionId)
        throw new Error('Your account changed. Reopen Profile.');
      return result;
    },
    staleTime: 15_000,
    retry: false,
  });
};

const hostProfileDate = (value: string | null) =>
  value === null
    ? 'Not available'
    : new Intl.DateTimeFormat('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date(value));

export function HostProfileScreen() {
  const owner = useProfileFormSession();
  return (
    <HostProfileForm
      key={`${owner.userId ?? 'signed-out'}:${owner.role ?? 'signed-out'}:${String(owner.version)}`}
      sessionVersion={owner.version}
    />
  );
}

function HostProfileForm({ sessionVersion }: { sessionVersion: number }) {
  const router = useRouter();
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const scope = useProfileMutationScope(sessionId, 'host', sessionVersion);
  const profile = useLiveHostProfile();
  const payoutAccounts = useHostPayoutAccountsQuery();
  const payoutMethods = useHostPayoutMethodsQuery();
  const removeBank = useRemoveHostBankMutation(scope);
  const [verifyingBankId, setVerifyingBankId] = useState<string | null>(null);
  const [bankNumber, setBankNumber] = useState('');
  const reports = useQuery({
    enabled:
      sessionId !== null &&
      role === 'host' &&
      mobileRuntimeConfig.providerMode !== 'mock',
    queryKey: ['host', sessionId ?? 'signed-out', 'reports'],
    queryFn: ({ signal }) =>
      getSafetyReports(undefined, signal, 5, {
        userId: sessionId ?? '',
        role: 'host',
        version: sessionVersion,
      }),
    retry: false,
  });
  const primaryMutation = useHostPayoutAction(
    scope,
    (id: string, token, signal) => setSamvadHostPrimaryBank(token, id, signal),
  );
  const bankVerification = useHostPayoutAction(
    scope,
    (input: { id: string; accountNumber: string }, token, signal) => {
      const accountNumber = normalizeHostBankAccountNumber(input.accountNumber);
      if (accountNumber.length < 8 || accountNumber.length > 18)
        throw new Error('Re-enter the full bank account number.');
      return verifySamvadHostBank(token, input.id, accountNumber, signal);
    },
    {
      onSuccess: () => {
        setVerifyingBankId(null);
      },
      onSettled: () => {
        setBankNumber('');
      },
      cleanup: (input) => {
        input.accountNumber = '';
      },
    },
  );
  const refreshBank = useHostPayoutAction(scope, (id: string, token, signal) =>
    refreshSamvadHostBankVerification(token, id, signal),
  );
  const upiVerification = useHostPayoutAction(
    scope,
    (_input: undefined, token, signal) => verifySamvadHostUpi(token, signal),
    { profile: true },
  );
  const refreshUpi = useHostPayoutAction(
    scope,
    (_input: undefined, token, signal) =>
      refreshSamvadHostUpiVerification(token, signal),
    { profile: true },
  );
  const host = profile.data?.profile;
  const details: { Icon: IconComponent; label: string; value: string }[] = host
    ? [
        {
          Icon: Languages,
          label: 'Languages',
          value: host.languages.join(', ') || 'Not added',
        },
        {
          Icon: MapPin,
          label: 'Location',
          value: host.stateCity || 'Not added',
        },
        {
          Icon: Phone,
          label: 'Voice rate',
          value: `₹${String(host.voiceRatePerMinInr)}/min`,
        },
        {
          Icon: Calendar,
          label: 'Joined',
          value: hostProfileDate(host.joinedAt),
        },
        {
          Icon: Phone,
          label: 'Video call rate',
          value: `₹${String(host.videoRatePerMinInr)}/min`,
        },
        {
          Icon: Smartphone,
          label: 'Fast withdrawal',
          value: host.payoutUpiId
            ? `${host.payoutUpiId} · ${host.payoutUpiStatus.replaceAll('_', ' ').toLowerCase()}`
            : 'Not added',
        },
      ]
    : [];
  return (
    <ScrollScreen
      bottomContentInset={floatingTabBarBaseContentInset}
      contentStyle={styles.hostProfileContent}
      testID="host-profile-data-screen"
    >
      <View style={styles.hostProfileHeader}>
        <View style={styles.flex}>
          <Text
            accessibilityRole="header"
            style={styles.hostProfileHeaderTitle}
          >
            Profile
          </Text>
          <Text style={styles.hostProfileHeaderSubtitle}>
            Manage host details, payout accounts, and safety status.
          </Text>
        </View>
        <HostHeaderIconButton
          accessibilityLabel="Open settings"
          icon={Settings}
          onPress={() => {
            router.push(appRoutes.hostSettings.path);
          }}
        />
      </View>
      {profile.isError ? (
        <ErrorState
          title="Could not load profile"
          message={normalizeApiError(profile.error).message}
          onRetry={() => void profile.refetch()}
        />
      ) : !host ? (
        <Card>
          <Skeleton lines={5} />
        </Card>
      ) : (
        <View style={styles.hostProfileStack}>
          <Card style={styles.hostProfileHero} variant="strong">
            <View style={styles.hostProfileHeroTop}>
              <Avatar
                label={host.displayName}
                size="lg"
                source={{ uri: host.avatarUrl }}
              />
              <View style={styles.hostProfileHeroCopy}>
                <Text numberOfLines={1} style={styles.hostProfileName}>
                  {host.displayName}
                </Text>
                <Text style={styles.hostProfileSubtitle}>
                  {host.currentLevel.toLowerCase()} voice host
                </Text>
                <View style={styles.hostProfileBadgeRow}>
                  <StatusBadge
                    label={host.status.replaceAll('_', ' ')}
                    tone={host.status === 'APPROVED' ? 'success' : 'warning'}
                  />
                </View>
              </View>
              <HostHeaderIconButton
                accessibilityLabel="Edit host profile"
                icon={Edit3}
                onPress={() => {
                  router.push(appRoutes.hostProfileEdit.path);
                }}
                tone="primary"
              />
            </View>
          </Card>
          <View style={styles.hostProfileDetailGrid}>
            {details.map((detail) => (
              <Card
                key={detail.label}
                style={styles.hostProfileDetailCard}
                variant="strong"
              >
                <View style={styles.hostProfileDetailIcon}>
                  <detail.Icon color={ui.color.brand.primary} size={21} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.hostProfileDetailLabel}>
                    {detail.label}
                  </Text>
                  <Text style={styles.hostProfileDetailValue}>
                    {detail.value}
                  </Text>
                </View>
              </Card>
            ))}
          </View>
          {host.payoutUpiId && host.payoutUpiStatus !== 'VERIFIED' ? (
            <View style={styles.actionRow}>
              {host.payoutUpiStatus === 'PENDING_VERIFICATION' &&
              !payoutMethods.data?.upiVerificationSubmitted ? (
                <Button
                  title="Verify UPI ID"
                  variant="secondary"
                  loading={upiVerification.isPending}
                  onPress={() => {
                    upiVerification.submit(undefined);
                  }}
                />
              ) : null}
              <Button
                title="Check status"
                variant="secondary"
                loading={refreshUpi.isPending}
                onPress={() => {
                  refreshUpi.submit(undefined);
                }}
              />
            </View>
          ) : null}
          {upiVerification.isError ? (
            <Banner
              title="UPI verification unavailable"
              message={normalizeApiError(upiVerification.error).message}
              tone="warning"
            />
          ) : null}
          {refreshUpi.isError ? (
            <Banner
              title="Could not check UPI status"
              message={normalizeApiError(refreshUpi.error).message}
              tone="warning"
            />
          ) : null}
          {payoutAccounts.data?.length === 2 ? (
            <SectionHeader
              subtitle="2 bank accounts added."
              title="Bank details"
            />
          ) : (
            <SectionHeader
              actionLabel="Add"
              onAction={() => {
                router.push(
                  hostBankAccountAddRoute(appRoutes.hostProfile.path),
                );
              }}
              subtitle={
                payoutAccounts.isPending
                  ? 'Loading bank accounts...'
                  : `${String(payoutAccounts.data?.length ?? 0)} bank accounts added.`
              }
              title="Bank details"
            />
          )}
          {payoutAccounts.isError ? (
            <ErrorState
              title="Could not load bank methods"
              message={normalizeApiError(payoutAccounts.error).message}
              onRetry={() => void payoutAccounts.refetch()}
            />
          ) : null}
          <View style={styles.hostProfileBankStack}>
            {payoutAccounts.data?.map((account) => (
              <HostPayoutAccountCard
                account={account}
                key={account.id}
                onMakePrimary={primaryMutation.submit}
                onVerify={setVerifyingBankId}
                onRefresh={refreshBank.submit}
                onRemove={() => {
                  confirmRemoveHostBank(account, removeBank.submit);
                }}
              />
            ))}
          </View>
          {verifyingBankId ? (
            <Card variant="strong">
              <TextField
                label="Re-enter full bank account number"
                keyboardType="number-pad"
                inputMode="numeric"
                secureTextEntry
                value={bankNumber}
                onChangeText={setBankNumber}
                testID="host-verify-bank-number"
              />
              <Button
                title="Submit bank verification"
                loading={bankVerification.isPending}
                onPress={() => {
                  bankVerification.submit({
                    id: verifyingBankId,
                    accountNumber: bankNumber,
                  });
                }}
              />
            </Card>
          ) : null}
          {bankVerification.isError ? (
            <Banner
              title="Bank verification unavailable"
              message={normalizeApiError(bankVerification.error).message}
              tone="warning"
            />
          ) : null}
          {refreshBank.isError ? (
            <Banner
              title="Could not check bank status"
              message={normalizeApiError(refreshBank.error).message}
              tone="warning"
            />
          ) : null}
          {payoutAccounts.data?.length === 0 ? (
            <EmptyState
              title="No bank accounts"
              message="Add a bank account to request verification."
            />
          ) : null}
          {primaryMutation.isError ? (
            <Banner
              title="Could not set primary"
              message={normalizeApiError(primaryMutation.error).message}
              tone="error"
            />
          ) : null}
          {removeBank.isError ? (
            <Banner
              title="Could not remove bank"
              message={normalizeApiError(removeBank.error).message}
              tone="error"
            />
          ) : null}
          <SectionHeader title="Growth" />
          <Pressable
            accessibilityLabel="Open referrals"
            accessibilityRole="button"
            onPress={() => {
              router.push(appRoutes.hostReferrals.path);
            }}
            testID="host-profile-referrals"
          >
            <ListRow
              description="Invite new users and track host referral rewards."
              icon={Gift}
              meta="Open"
              title="Referrals"
            />
          </Pressable>
          <Card style={styles.hostProfileSpotlight}>
            <View style={styles.hostProfileSpotlightIcon}>
              <ShieldCheck color={ui.color.brand.primary} size={22} />
            </View>
            <View style={styles.flex}>
              <Text style={styles.hostProfileSpotlightTitle}>
                Host ready status
              </Text>
              <Text style={styles.hostProfileSpotlightBody}>
                Agreement, payout, and safety status stay connected to this
                profile.
              </Text>
            </View>
          </Card>
        </View>
      )}
      <SectionHeader title="Recent reports" />
      {reports.isError ? (
        <ErrorState
          title="Could not load reports"
          message={normalizeApiError(reports.error).message}
          onRetry={() => void reports.refetch()}
        />
      ) : reports.data?.items.length === 0 ? (
        <EmptyState
          title="No reports"
          message="Your recent reports will appear here."
        />
      ) : (
        reports.data?.items.map((report) => (
          <ListRow
            key={report.id}
            description={report.description}
            icon={ShieldCheck}
            meta={report.status}
            title={report.category}
          />
        ))
      )}
    </ScrollScreen>
  );
}

type HostProfileDraft = {
  displayName: string;
  avatarUri: string;
  primaryLanguage: string;
  secondaryLanguage: string;
  otherLanguages: string[];
  city: string;
  upiId: string;
};
const hostDraftFromProfile = (
  profile: SamvadHostProfileResponse['profile'],
): HostProfileDraft => ({
  displayName: profile.displayName,
  avatarUri: profile.avatarUrl,
  primaryLanguage: profile.languages[0] ?? '',
  secondaryLanguage: profile.languages[1] ?? '',
  otherLanguages: profile.languages.slice(2),
  city: profile.stateCity,
  upiId: profile.payoutUpiId,
});

export function HostProfileEditScreen() {
  const auth = useProfileFormSession();
  return (
    <HostProfileEditForm
      key={`${auth.userId ?? 'signed-out'}:${auth.role ?? 'signed-out'}:${String(auth.version)}`}
      sessionVersion={auth.version}
    />
  );
}

function HostProfileEditForm({ sessionVersion }: { sessionVersion: number }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { readableContentWidth } = useResponsiveLayout();
  const sessionId = useAuthStore((state) => state.sessionId);
  const profileScope = useProfileMutationScope(
    sessionId,
    'host',
    sessionVersion,
  );
  const removeBank = useRemoveHostBankMutation(profileScope);
  const profile = useLiveHostProfile();
  const payoutAccounts = useHostPayoutAccountsQuery();
  const [draftState, setDraftState] = useState<{
    userId: string;
    draft: HostProfileDraft;
  } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const draft =
    draftState?.userId === sessionId
      ? draftState.draft
      : profile.data
        ? hostDraftFromProfile(profile.data.profile)
        : null;
  const changeDraft = (patch: Partial<HostProfileDraft>) => {
    if (draft && sessionId)
      setDraftState({ userId: sessionId, draft: { ...draft, ...patch } });
    setSubmitError(null);
  };
  const saveMutation = useMutation({
    retry: false,
    mutationFn: async ({
      value,
      task,
    }: {
      value: HostProfileDraft;
      task: ProfileMutationTask;
    }) => {
      task.assertCurrent();
      if (useAuthStore.getState().sessionId !== sessionId)
        throw new Error('Your account changed. Reopen Profile.');
      const languages = [
        ...new Set(
          [
            value.primaryLanguage.trim(),
            value.secondaryLanguage.trim(),
            ...value.otherLanguages,
          ].filter(Boolean),
        ),
      ];
      if (!value.displayName.trim() || value.displayName.trim().length > 60)
        throw new Error('Enter a display name of up to 60 characters.');
      if (value.city.trim().length > 100)
        throw new Error('Keep city within 100 characters.');
      if (
        languages.length === 0 ||
        languages.some((item) => !languageSchema.safeParse(item).success)
      )
        throw new Error(
          'Enter a supported primary and optional secondary language.',
        );
      if (value.upiId.trim() && !hostUpiIdPattern.test(value.upiId.trim()))
        throw new Error('Enter a valid UPI ID, for example name@bank.');
      const result = await task.request((token, signal) =>
        updateSamvadHostProfile(
          token,
          {
            displayName: value.displayName.trim(),
            avatarUri: value.avatarUri,
            stateCity: value.city.trim(),
            languages,
          },
          signal,
        ),
      );
      if (result.user.id !== sessionId)
        throw new Error('Your account changed. Reopen Profile.');
      if (value.upiId.trim() !== result.profile.payoutUpiId) {
        try {
          await task.request((token, signal) =>
            saveSamvadHostPendingUpi(token, value.upiId.trim(), signal),
          );
        } catch {
          task.assertCurrent();
          throw new Error(
            'Public profile saved, but UPI could not be saved. Check the UPI ID and try again.',
          );
        }
      }
    },
    onSuccess: async (_data, { task }) => {
      task.assertCurrent();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: hostProfileKey(sessionId) }),
        queryClient.invalidateQueries({
          queryKey: hostPayoutAccountsQueryKey(sessionId),
        }),
      ]);
      task.assertCurrent();
      router.replace(appRoutes.hostProfile.path);
    },
    onError: async (_error, { task }) => {
      if (!task.isCurrent()) return;
      await queryClient.invalidateQueries({
        queryKey: hostProfileKey(sessionId),
      });
    },
    onSettled: (_data, _error, { task }) => {
      task.finish();
    },
  });
  const primaryMutation = useMutation({
    retry: false,
    mutationFn: async ({
      id,
      task,
    }: {
      id: string;
      task: ProfileMutationTask;
    }) => {
      task.assertCurrent();
      if (useAuthStore.getState().sessionId !== sessionId)
        throw new Error('Your account changed. Reopen Profile.');
      return task.request((token, signal) =>
        setSamvadHostPrimaryBank(token, id, signal),
      );
    },
    onSuccess: async (_data, { task }) => {
      task.assertCurrent();
      await queryClient.invalidateQueries({
        queryKey: hostPayoutAccountsQueryKey(sessionId),
      });
    },
    onSettled: (_data, _error, { task }) => {
      task.finish();
    },
  });
  const avatarOptions = getCustomerAvatarOptionsForGender('woman');
  const avatarWidth = Math.floor(
    (readableContentWidth - ui.spacing[5] * 2 - ui.spacing[3] * 2) / 3,
  );
  return (
    <KeyboardScreen
      bottomAction={
        <Button
          disabled={!draft || saveMutation.isPending}
          loading={saveMutation.isPending}
          onPress={() => {
            if (draft) {
              const task = profileScope.begin();
              if (task) saveMutation.mutate({ value: draft, task });
            }
          }}
          testID="host-profile-save"
          title="Save changes"
        />
      }
      contentStyle={styles.hostProfileEditContent}
      testID="host-profile-edit-screen"
    >
      <BackHeader
        onPress={() => {
          router.replace(appRoutes.hostProfile.path);
        }}
        title="Edit profile"
      />
      <Card style={styles.hostProfileEditIntro} variant="strong">
        <View style={styles.hostWithdrawalIconBubble}>
          <UserRound color={ui.color.brand.primary} size={24} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.hostProfileSpotlightTitle}>
            Profile and payout setup
          </Text>
          <Text style={styles.hostProfileSpotlightBody}>
            Keep public details and payout methods ready for review.
          </Text>
        </View>
      </Card>
      {profile.isError ? (
        <ErrorState
          title="Could not load profile"
          message={normalizeApiError(profile.error).message}
          onRetry={() => void profile.refetch()}
        />
      ) : !draft ? (
        <Card>
          <Skeleton lines={7} />
        </Card>
      ) : (
        <View style={styles.hostProfileEditStack}>
          <Card style={styles.hostProfileEditSection} variant="strong">
            <View style={styles.hostProfileEditSectionHeader}>
              <Text style={styles.hostProfileEditSectionTitle}>
                Personal details
              </Text>
              <Text style={styles.hostProfileEditSectionSubtitle}>
                Public profile details customers see before starting a call.
              </Text>
            </View>
            <View style={styles.hostAvatarEditRow}>
              <Avatar
                label={draft.displayName}
                size={144}
                source={{ uri: draft.avatarUri }}
              />
              <View style={styles.flex}>
                <Text style={styles.hostProfileSpotlightTitle}>
                  Profile avatar
                </Text>
                <Text style={styles.hostProfileSpotlightBody}>
                  Choose the avatar shown on dashboard, search, and profile.
                </Text>
              </View>
            </View>
            <View style={styles.hostAvatarPresetGrid}>
              {avatarOptions.map((avatar) => (
                <Pressable
                  key={avatar.uri}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${avatar.label} avatar`}
                  accessibilityState={{
                    selected: draft.avatarUri === avatar.uri,
                  }}
                  onPress={() => {
                    changeDraft({ avatarUri: avatar.uri });
                  }}
                  style={[
                    styles.hostAvatarPresetButton,
                    { width: avatarWidth },
                    draft.avatarUri === avatar.uri
                      ? styles.hostAvatarPresetButtonSelected
                      : null,
                  ]}
                  testID={`host-profile-avatar-${avatar.gender}-${avatar.id}`}
                >
                  <Avatar
                    label={draft.displayName}
                    size={72}
                    source={{ uri: avatar.uri }}
                  />
                  <Text style={styles.hostAvatarPresetLabel}>{avatar.id}</Text>
                </Pressable>
              ))}
            </View>
            <TextField
              label="Display name"
              value={draft.displayName}
              onChangeText={(displayName) => {
                changeDraft({ displayName });
              }}
            />
            <TextField
              label="Primary language"
              value={draft.primaryLanguage}
              onChangeText={(primaryLanguage) => {
                changeDraft({ primaryLanguage });
              }}
            />
            <TextField
              label="Secondary language"
              value={draft.secondaryLanguage}
              onChangeText={(secondaryLanguage) => {
                changeDraft({ secondaryLanguage });
              }}
            />
            <TextField
              label="City"
              value={draft.city}
              onChangeText={(city) => {
                changeDraft({ city });
              }}
            />
          </Card>
          <Card style={styles.hostProfileEditSection} variant="strong">
            <View style={styles.hostProfileEditSectionHeader}>
              <Text style={styles.hostProfileEditSectionTitle}>
                Banking details
              </Text>
              <Text style={styles.hostProfileEditSectionSubtitle}>
                Verify a saved bank or UPI ID before withdrawing. You can
                replace a bank account when needed.
              </Text>
            </View>
            <TextField
              autoCapitalize="none"
              label="Fast withdrawal UPI ID"
              placeholder="name@bank"
              value={draft.upiId}
              onChangeText={(upiId) => {
                changeDraft({ upiId });
              }}
            />
            {payoutAccounts.isError ? (
              <ErrorState
                title="Could not load bank methods"
                message={normalizeApiError(payoutAccounts.error).message}
                onRetry={() => void payoutAccounts.refetch()}
              />
            ) : null}
            <View style={styles.hostProfileBankStack}>
              {payoutAccounts.data?.map((account) => (
                <HostPayoutAccountCard
                  key={account.id}
                  account={account}
                  onMakePrimary={(id) => {
                    const task = profileScope.begin();
                    if (task) primaryMutation.mutate({ id, task });
                  }}
                  onRemove={() => {
                    confirmRemoveHostBank(account, removeBank.submit);
                  }}
                />
              ))}
            </View>
            {payoutAccounts.data?.length === 0 ? (
              <EmptyState
                title="No bank accounts"
                message="Add a bank account to request verification."
              />
            ) : null}
            {primaryMutation.isError &&
            !isProfileMutationCancelled(primaryMutation.error) ? (
              <Banner
                title="Could not set primary"
                message={normalizeApiError(primaryMutation.error).message}
                tone="error"
              />
            ) : null}
            {removeBank.isError ? (
              <Banner
                title="Could not remove bank"
                message={normalizeApiError(removeBank.error).message}
                tone="error"
              />
            ) : null}
            <Button
              disabled={
                payoutAccounts.isPending || payoutAccounts.data?.length === 2
              }
              icon={Plus}
              onPress={() => {
                router.push(
                  hostBankAccountAddRoute(appRoutes.hostProfileEdit.path),
                );
              }}
              testID="host-add-bank-account"
              title="Add bank account"
              variant="secondary"
            />
          </Card>
        </View>
      )}
      {submitError ? (
        <Banner title="Check profile" message={submitError} tone="error" />
      ) : null}
      {saveMutation.isError &&
      !isProfileMutationCancelled(saveMutation.error) ? (
        <Banner
          title="Could not save profile"
          message={normalizeApiError(saveMutation.error).message}
          tone="error"
        />
      ) : null}
    </KeyboardScreen>
  );
}

const hostBankIfscPattern = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const normalizeHostBankAccountNumber = (value: string) =>
  value.replace(/[^\d]/g, '');

export function HostBankAccountAddScreen() {
  const owner = useProfileFormSession();
  return (
    <HostBankAccountAddForm
      key={`${owner.userId ?? 'signed-out'}:${owner.role ?? 'signed-out'}:${String(owner.version)}`}
      sessionVersion={owner.version}
    />
  );
}

function HostBankAccountAddForm({
  sessionVersion,
}: {
  sessionVersion: number;
}) {
  const router = useRouter();
  const params = useLocalSearchParams<{ returnTo?: string | string[] }>();
  const queryClient = useQueryClient();
  const payoutAccounts = useHostPayoutAccountsQuery();
  const sessionId = useAuthStore((state) => state.sessionId);
  const scope = useProfileMutationScope(sessionId, 'host', sessionVersion);
  const draftVersion = useRef(0);
  const acknowledgedBank = useRef<{
    id: string;
    draftVersion: number;
  } | null>(null);
  const [holderName, setHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [makePrimary, setMakePrimary] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const accountDigits = normalizeHostBankAccountNumber(accountNumber);
  const normalizedIfsc = ifsc.trim().toUpperCase();
  const shouldMakePrimary = makePrimary || payoutAccounts.data?.length === 0;
  const returnTo = readParam(params.returnTo) ?? appRoutes.hostProfile.path;
  const returnToOrigin = () => {
    replaceAppRoute(router, returnTo, appRoutes.hostProfile.path);
  };
  const validateDraft = () => {
    if (holderName.trim().length === 0) {
      return 'Enter the account holder name.';
    }

    if (bankName.trim().length === 0) {
      return 'Enter the bank name.';
    }

    if (payoutAccounts.isError)
      return normalizeApiError(payoutAccounts.error).message;
    if (!payoutAccounts.isSuccess)
      return 'Bank account details are still loading.';
    if (accountDigits.length < 8 || accountDigits.length > 18) {
      return 'Enter a valid account number.';
    }

    if (!hostBankIfscPattern.test(normalizedIfsc)) {
      return 'Enter a valid IFSC code.';
    }

    return null;
  };

  const saveMutation = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async ({
      input,
      makePrimary: primary,
      version,
      task,
    }: {
      input: {
        holderName: string;
        bankName: string;
        accountNumber: string;
        ifsc: string;
      };
      makePrimary: boolean;
      version: number;
      task: ProfileMutationTask;
    }) => {
      task.assertCurrent();
      if (
        acknowledgedBank.current &&
        acknowledgedBank.current.draftVersion !== version
      )
        throw new Error(
          'This bank account was saved. Return to Profile to change its details.',
        );
      if (!acknowledgedBank.current) {
        const result = await task.request((token, signal) =>
          addSamvadHostPendingBank(token, input, signal),
        );
        task.assertCurrent();
        acknowledgedBank.current = {
          id: result.createdBankId,
          draftVersion: version,
        };
        if (primary) setMakePrimary(true);
      }
      if (primary) {
        const id = acknowledgedBank.current.id;
        try {
          await task.request((token, signal) =>
            setSamvadHostPrimaryBank(token, id, signal),
          );
        } catch {
          task.assertCurrent();
          throw new Error(
            'Bank account saved, but primary selection could not be completed. Try again to finish setting it as primary.',
          );
        }
      }
    },
    onSuccess: async (_data, { task }) => {
      task.assertCurrent();
      setAccountNumber('');
      await queryClient.invalidateQueries({
        queryKey: hostPayoutAccountsQueryKey(task.userId),
      });
      task.assertCurrent();
      returnToOrigin();
    },
    onError: async (_error, { task }) => {
      if (task.isCurrent())
        await queryClient.invalidateQueries({
          queryKey: hostPayoutAccountsQueryKey(task.userId),
        });
    },
    onSettled: (_data, _error, { input, task }) => {
      input.accountNumber = '';
      task.finish();
    },
  });
  const saveAccount = () => {
    const error = validateDraft();

    if (error !== null) {
      setSubmitError(error);
      return;
    }

    setSubmitError(null);
    const task = scope.begin();
    if (task)
      saveMutation.mutate({
        input: {
          holderName: holderName.trim(),
          bankName: bankName.trim(),
          accountNumber: accountDigits,
          ifsc: normalizedIfsc,
        },
        makePrimary: shouldMakePrimary,
        version: draftVersion.current,
        task,
      });
  };

  return (
    <KeyboardScreen
      bottomAction={
        <Button
          icon={Landmark}
          loading={saveMutation.isPending}
          onPress={saveAccount}
          testID="host-bank-account-save"
          title="Save bank account"
        />
      }
      contentStyle={styles.hostProfileEditContent}
      testID="host-bank-account-add-screen"
    >
      <BackHeader
        onPress={() => {
          returnToOrigin();
        }}
        title="Add bank account"
      />
      <Card style={styles.hostProfileEditSection} variant="strong">
        <View style={styles.hostProfileEditSectionHeader}>
          <Text style={styles.hostProfileEditSectionTitle}>
            Bank account details
          </Text>
          <Text style={styles.hostProfileEditSectionSubtitle}>
            Save this account, then verify it from Profile before withdrawing.
          </Text>
        </View>
        <TextField
          helperText="Use the name on your approved Host identity."
          label="Account holder name"
          onChangeText={(value) => {
            draftVersion.current += 1;
            setHolderName(value);
            setSubmitError(null);
          }}
          placeholder="Name as per bank"
          testID="host-bank-holder-name"
          value={holderName}
        />
        <TextField
          label="Bank name"
          onChangeText={(value) => {
            draftVersion.current += 1;
            setBankName(value);
            setSubmitError(null);
          }}
          placeholder="HDFC Bank"
          testID="host-bank-name"
          value={bankName}
        />
        <TextField
          inputMode="numeric"
          keyboardType="number-pad"
          label="Account number"
          secureTextEntry
          onChangeText={(value) => {
            draftVersion.current += 1;
            setAccountNumber(normalizeHostBankAccountNumber(value));
            setSubmitError(null);
          }}
          placeholder="Account number"
          testID="host-bank-account-number"
          value={accountNumber}
        />
        <TextField
          autoCapitalize="characters"
          label="IFSC code"
          onChangeText={(value) => {
            draftVersion.current += 1;
            setIfsc(value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
            setSubmitError(null);
          }}
          placeholder="HDFC0004218"
          testID="host-bank-ifsc"
          value={ifsc}
        />
        <Pressable
          accessibilityLabel="Make this bank account primary"
          accessibilityRole="checkbox"
          accessibilityState={{
            checked: shouldMakePrimary,
            disabled: payoutAccounts.data?.length === 0,
          }}
          disabled={payoutAccounts.data?.length === 0}
          hitSlop={ui.hitSlop}
          onPress={() => {
            setMakePrimary((current) => !current);
          }}
          style={({ pressed }) => [
            styles.hostBankPrimaryRow,
            pressed ? styles.pressed : null,
          ]}
          testID="host-bank-make-primary"
        >
          <View
            style={[
              styles.hostPayoutPrimaryCheckbox,
              shouldMakePrimary
                ? styles.hostPayoutPrimaryCheckboxChecked
                : null,
            ]}
          >
            {shouldMakePrimary ? (
              <Check color={ui.color.text.inverse} size={17} strokeWidth={3} />
            ) : null}
          </View>
          <Text style={styles.hostBankPrimaryText}>
            {shouldMakePrimary ? 'Primary account' : 'Make primary account'}
          </Text>
        </Pressable>
      </Card>
      {submitError === null ? null : (
        <Banner message={submitError} title="Check bank details" tone="error" />
      )}
      {saveMutation.isError &&
      !isProfileMutationCancelled(saveMutation.error) ? (
        <Banner
          message={normalizeApiError(saveMutation.error).message}
          title="Could not save bank account"
          tone="error"
        />
      ) : null}
    </KeyboardScreen>
  );
}

export function HostReferralsScreen() {
  const router = useRouter();
  const [copied, setCopied] = useState(false);

  if (mobileRuntimeConfig.providerMode !== 'mock') {
    return (
      <ScrollScreen testID="host-referrals-unavailable">
        <BackHeader
          onPress={() => {
            router.back();
          }}
          title="Referrals"
        />
        <EmptyState
          title="Referrals are not available yet"
          message="Your referral code and reward history will appear here when the program is available."
        />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen
      contentStyle={styles.hostReferralContent}
      testID="host-referrals-screen"
    >
      <BackHeader
        onPress={() => {
          router.back();
        }}
        title="Referrals"
      />

      <Card style={styles.hostReferralHero} variant="strong">
        <View style={styles.hostProfileSpotlightIcon}>
          <Gift color={ui.color.brand.primary} size={22} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.hostProfileSpotlightTitle}>Invite and earn</Text>
          <Text style={styles.hostProfileSpotlightBody}>
            Share your host referral code and track rewards after referred users
            complete verification.
          </Text>
        </View>
      </Card>

      {copied ? (
        <Banner
          message="Referral code copied for this mock session."
          title="Code ready"
          tone="success"
        />
      ) : null}

      <Card style={styles.hostReferralCodeCard} variant="strong">
        <View style={styles.flex}>
          <Text style={styles.hostReferralLabel}>Your referral code</Text>
          <Text style={styles.hostReferralCode}>ANJALI15</Text>
        </View>
        <Button
          compact
          onPress={() => {
            setCopied(true);
          }}
          title="Copy code"
          variant="secondary"
        />
      </Card>

      <SectionHeader
        subtitle="Rewards are mock-service backed until backend referral rules are connected."
        title="Referral progress"
      />
      <View style={styles.stack}>
        <ListRow
          description="Shared from profile and onboarding links."
          icon={UserRound}
          meta="12"
          title="Invites sent"
        />
        <ListRow
          description="Completed signup and verification."
          icon={ShieldCheck}
          meta="4"
          title="Qualified referrals"
        />
        <ListRow
          description="Released after policy checks."
          icon={IndianRupee}
          meta="INR 600"
          title="Rewards earned"
        />
      </View>
    </ScrollScreen>
  );
}

export function HostLeaderboardScreen() {
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const queryKey = ['live-host-leaderboard', sessionId, role] as const;
  const leaderboard = useQuery({
    enabled: sessionId !== null && role === 'host',
    queryKey,
    queryFn: ({ signal }) => getLiveHostLeaderboard(signal),
    refetchInterval: 5 * 60_000,
  });
  useFocusedQueryRefresh(leaderboard, queryKey);

  return (
    <DataScreenFrame
      subtitle="Hosts ranked by lifetime earnings."
      testID="host-leaderboard-data-screen"
      title="Leaderboard"
    >
      <QueryBoundary
        emptyTitle="No ranked hosts"
        isEmpty={(data) => data.items.length === 0 && data.currentHost === null}
        query={leaderboard}
      >
        {({ items, currentHost }) => (
          <View style={styles.stack}>
            {[
              ...items,
              ...(currentHost &&
              !items.some((item) => item.id === currentHost.id)
                ? [currentHost]
                : []),
            ].map((host) => (
              <ListRow
                description={`${String(host.callsCompleted)} completed calls · ${formatHostEarnings(host.earningsPaise)} earned`}
                icon={host.position === 1 ? Star : Phone}
                key={host.id}
                meta={host.level}
                title={`${String(host.position)}. ${host.displayName}`}
              />
            ))}
          </View>
        )}
      </QueryBoundary>
    </DataScreenFrame>
  );
}

export function HostRankDetailsScreen() {
  const router = useRouter();
  const sessionId = useAuthStore((state) => state.sessionId);
  const role = useAuthStore((state) => state.role);
  const queryKey = ['host-rank', sessionId, role] as const;
  const rank = useQuery({
    enabled: sessionId !== null && role === 'host',
    queryKey,
    queryFn: ({ signal }) => getHostRank(signal),
  });
  useFocusedQueryRefresh(rank, queryKey);

  return (
    <ScrollScreen testID="host-rank-details-screen">
      <BackHeader
        onPress={() => {
          router.back();
        }}
        title="My level"
      />
      <QueryBoundary query={rank}>
        {({ progress, rules }) => (
          <View style={styles.stack}>
            <Card>
              <RankBadge
                label={progress.currentLevel}
                rank={hostLevelRank[progress.currentLevel]}
              />
              <Text style={styles.title}>Your host level</Text>
              <Text style={styles.body}>
                {progress.lifetimeQualifyingMinutes}
                {' qualifying minutes · '}
                {progress.ratingCount} rated calls
              </Text>
              <Text style={styles.body}>
                {'90-day rating: '}
                {progress.rollingRating === null
                  ? 'Not yet available'
                  : `${progress.rollingRating.toFixed(2)} / 5`}
              </Text>
              <Text style={styles.body}>
                Base earnings: {progress.basePayoutPercent}% of paid call
                charges
              </Text>
              <Text style={styles.body}>
                At current call rates: ₹
                {progress.voiceEarningPerMinInr.toFixed(2)}/min voice · ₹
                {progress.videoEarningPerMinInr.toFixed(2)}/min video
              </Text>
            </Card>
            {progress.nextLevel === null ? (
              <Banner
                title="Highest level reached"
                message="You have reached the highest host level."
                tone="success"
              />
            ) : (
              <Card>
                <Text style={styles.title}>
                  Next: {progress.nextLevel.level}
                </Text>
                <Text style={styles.body}>
                  Required: {progress.nextLevel.requiredMinutes} qualifying
                  minutes, {progress.nextLevel.requiredRatedCalls} rated calls,
                  and a {progress.nextLevel.requiredRating.toFixed(1)} 90-day
                  rating.
                </Text>
                <Text style={styles.body}>
                  {progress.nextLevel.minutesRemaining} qualifying minutes
                  remaining. All three requirements must be met.
                </Text>
              </Card>
            )}
            <SectionHeader
              title="Level rules"
              subtitle="Call minutes and rated calls accumulate; the rating covers the last 90 days."
            />
            {rules.map((rule) => (
              <ListRow
                description={`${String(rule.requiredMinutes)} minutes · ${String(rule.requiredRatedCalls)} rated calls · ${rule.requiredRating.toFixed(1)} rating`}
                icon={Star}
                key={rule.level}
                meta={`${String(rule.basePayoutPercent)}% base`}
                title={rule.level}
              />
            ))}
          </View>
        )}
      </QueryBoundary>
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[3],
  },
  body: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  flex: {
    flex: 1,
    gap: ui.spacing[2],
  },
  hostAvailabilityControl: {
    alignItems: 'center',
    gap: ui.spacing[1],
  },
  hostAvailabilityKnob: {
    backgroundColor: ui.color.text.inverse,
    borderRadius: ui.radii.full,
    height: 24,
    shadowColor: '#79334f',
    shadowOffset: { height: 2, width: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 4,
    width: 24,
  },
  hostAvailabilitySwitch: {
    borderColor: 'rgba(255,255,255,0.72)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 4,
    width: 60,
  },
  hostAvailabilitySwitchDisabled: {
    opacity: 0.58,
  },
  hostAvailabilitySwitchTrack: {
    borderRadius: ui.radii.full,
  },
  hostAvailabilityText: {
    color: ui.color.text.primary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
    textTransform: 'uppercase',
  },
  hostDashboardContent: {
    gap: ui.spacing[4],
    paddingTop: ui.spacing[3],
  },
  hostDashboardHero: {
    gap: ui.spacing[4],
    padding: ui.spacing[5],
  },
  hostDashboardHeroCopy: {
    gap: ui.spacing[3],
  },
  hostDashboardHeroTop: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  hostIncomingCallCard: {
    gap: ui.spacing[4],
    padding: ui.spacing[4],
  },
  hostIncomingCallIcon: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: 'rgba(201,54,116,0.22)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    height: 54,
    justifyContent: 'center',
    width: 54,
  },
  hostIncomingCallMeta: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostIncomingCallRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  hostIncomingCallTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
  },
  hostDashboardLogo: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: 22,
    lineHeight: 28,
  },
  hostDashboardLogoAccent: {
    backgroundColor: ui.color.brand.primary,
    borderRadius: ui.radii.full,
    height: 6,
    marginBottom: 4,
    width: 6,
  },
  hostDashboardMetricLabel: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostDashboardMetricHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[2],
    justifyContent: 'space-between',
  },
  hostDashboardMetricAction: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: 'rgba(201,54,116,0.16)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  hostDashboardMetricPressable: {
    flex: 1,
  },
  hostDashboardMetricRow: {
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  hostDashboardMetricTile: {
    flex: 1,
    gap: ui.spacing[2],
    minWidth: 0,
  },
  hostDashboardMetricValue: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  hostDashboardStack: {
    gap: ui.spacing[4],
  },
  hostDashboardTopBar: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 56,
  },
  hostDashboardWordmark: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[1],
  },
  hostEarningsContent: {
    gap: ui.spacing[5],
    paddingTop: ui.spacing[3],
  },
  hostEarningsHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
    justifyContent: 'space-between',
    minHeight: 56,
  },
  hostEarningsHero: {
    gap: ui.spacing[4],
    padding: ui.spacing[5],
  },
  hostEarningsHeroAmount: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: 36,
    lineHeight: 42,
  },
  hostEarningsHeroIcon: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: 'rgba(201,54,116,0.22)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
  hostEarningsHeroLabel: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
  },
  hostEarningsHeroTop: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[4],
  },
  hostEarningsMetricGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[3],
  },
  hostEarningsStack: {
    gap: ui.spacing[4],
  },
  hostEarningsSubtitle: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
  },
  hostEarningsTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  hostPayoutAccountCard: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: ui.spacing[3],
    padding: ui.spacing[4],
    position: 'relative',
  },
  hostPayoutAccountCardCompact: {
    padding: ui.spacing[3],
  },
  hostPayoutAccountCardSelectable: {
    paddingRight: ui.spacing[8],
  },
  hostPayoutAccountHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[2],
  },
  hostPayoutAccountMeta: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostPayoutAccountTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  hostPayoutPrimaryCheckbox: {
    alignItems: 'center',
    backgroundColor: ui.glass.surfaceSoft,
    borderColor: 'rgba(201,54,116,0.34)',
    borderRadius: ui.radii.full,
    borderWidth: 2,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  hostPayoutPrimaryCheckboxChecked: {
    backgroundColor: ui.color.brand.primary,
    borderColor: ui.color.brand.primary,
  },
  hostPayoutPrimaryControl: {
    position: 'absolute',
    right: ui.spacing[3],
    top: ui.spacing[3],
    zIndex: 2,
  },
  hostAvatarEditRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  hostAvatarPresetButton: {
    alignItems: 'center',
    backgroundColor: ui.glass.surfaceSoft,
    borderColor: ui.glass.border,
    borderRadius: ui.radii.lg,
    borderWidth: 1,
    gap: ui.spacing[1],
    minHeight: 86,
    minWidth: 74,
    padding: ui.spacing[2],
  },
  hostAvatarPresetButtonSelected: {
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: ui.color.brand.primary,
  },
  hostAvatarPresetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[3],
  },
  hostAvatarPresetLabel: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostBankPrimaryRow: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    flexDirection: 'row',
    gap: ui.spacing[2],
    minHeight: ui.minTouch,
  },
  hostBankPrimaryText: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  hostProfileBankStack: {
    gap: ui.spacing[3],
  },
  hostProfileBadgeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[2],
  },
  hostProfileContent: {
    gap: ui.spacing[5],
    paddingTop: ui.spacing[3],
  },
  hostProfileDetailCard: {
    alignItems: 'center',
    flexDirection: 'row',
    flexBasis: '47%',
    flexGrow: 1,
    gap: ui.spacing[3],
    minWidth: 0,
    padding: ui.spacing[4],
  },
  hostProfileDetailGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[3],
  },
  hostProfileDetailIcon: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: 'rgba(201,54,116,0.18)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  hostProfileDetailLabel: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostProfileDetailValue: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  hostProfileEditContent: {
    gap: ui.spacing[5],
    paddingTop: ui.spacing[3],
  },
  hostProfileEditIntro: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
    padding: ui.spacing[4],
  },
  hostProfileEditSection: {
    gap: ui.spacing[4],
    padding: ui.spacing[4],
  },
  hostProfileEditSectionHeader: {
    gap: ui.spacing[1],
  },
  hostProfileEditSectionSubtitle: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostProfileEditSectionTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  hostProfileEditStack: {
    gap: ui.spacing[4],
  },
  hostHeaderIconButton: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    borderRadius: ui.radii.full,
    borderWidth: 0,
    height: ui.minTouch,
    justifyContent: 'center',
    width: ui.minTouch,
  },
  hostProfileHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
    justifyContent: 'space-between',
    minHeight: 56,
  },
  hostProfileHeaderSubtitle: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
  },
  hostProfileHeaderTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  hostProfileHero: {
    gap: ui.spacing[4],
    padding: ui.spacing[5],
  },
  hostProfileHeroCopy: {
    flex: 1,
    gap: ui.spacing[2],
    minWidth: 0,
  },
  hostProfileHeroTop: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[4],
  },
  hostProfileName: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  hostProfileSpotlight: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  hostProfileSpotlightBody: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  hostProfileSpotlightIcon: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: 'rgba(201,54,116,0.22)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  hostProfileSpotlightTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  hostProfileStack: {
    gap: ui.spacing[5],
  },
  hostProfileSubtitle: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
    textTransform: 'capitalize',
  },
  hostReferralCode: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: 30,
    lineHeight: 36,
  },
  hostReferralCodeCard: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
    justifyContent: 'space-between',
  },
  hostReferralContent: {
    gap: ui.spacing[5],
    paddingTop: ui.spacing[3],
  },
  hostReferralHero: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  hostReferralLabel: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostRecentSection: {
    gap: ui.spacing[3],
  },
  hostLeaderboardCurrentPositionCard: {
    alignItems: 'center',
    backgroundColor: 'rgba(62,111,217,0.16)',
    borderColor: 'rgba(62,111,217,0.34)',
    flexDirection: 'row',
    gap: ui.spacing[3],
    padding: ui.spacing[3],
  },
  hostLeaderboardCurrentPositionEyebrow: {
    color: ui.color.status.info,
    fontFamily: ui.font.bold,
    fontSize: 10,
    letterSpacing: 0.65,
    lineHeight: 13,
  },
  hostLeaderboardCurrentPositionNumber: {
    alignItems: 'center',
    backgroundColor: ui.color.status.info,
    borderRadius: ui.radii.lg,
    height: 42,
    justifyContent: 'center',
    width: 52,
  },
  hostLeaderboardCurrentPositionNumberText: {
    color: ui.color.text.inverse,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  hostLeaderboardAmount: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.label.fontSize,
    fontVariant: ['tabular-nums'],
    lineHeight: ui.type.label.lineHeight,
    textAlign: 'right',
  },
  hostLeaderboardCaption: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
    textAlign: 'right',
  },
  hostLeaderboardEarnings: {
    alignItems: 'flex-end',
    flexShrink: 0,
    gap: 2,
    maxWidth: 98,
  },
  hostLeaderboardList: {
    gap: ui.spacing[3],
  },
  hostLeaderboardMeta: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostLeaderboardName: {
    color: ui.color.text.primary,
    flex: 1,
    fontFamily: ui.font.bold,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
    minWidth: 0,
  },
  hostLeaderboardNameRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[2],
  },
  hostLeaderboardPosition: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: 'rgba(201,54,116,0.22)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  hostLeaderboardPositionText: {
    color: ui.color.brand.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
  },
  hostLeaderboardRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
    padding: ui.spacing[3],
  },
  hostWithdrawalAmountSection: {
    gap: ui.spacing[3],
  },
  hostWithdrawalContent: {
    gap: ui.spacing[5],
  },
  hostWithdrawalHelper: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostWithdrawalMethodCard: {
    borderColor: 'rgba(201,54,116,0.22)',
    padding: 0,
  },
  hostWithdrawalMethodCardSelected: {
    borderColor: ui.color.brand.primary,
  },
  hostWithdrawalMethodDescription: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostWithdrawalMethodIcon: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderRadius: ui.radii.full,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  hostWithdrawalMethodIconSelected: {
    backgroundColor: ui.color.brand.primary,
  },
  hostWithdrawalMethodPressable: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
    minHeight: 74,
    padding: ui.spacing[4],
  },
  hostWithdrawalMethodRadio: {
    alignItems: 'center',
    borderColor: 'rgba(201,54,116,0.28)',
    borderRadius: ui.radii.full,
    borderWidth: 2,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  hostWithdrawalMethodRadioDot: {
    backgroundColor: ui.color.brand.primary,
    borderRadius: ui.radii.full,
    height: 10,
    width: 10,
  },
  hostWithdrawalMethodRadioSelected: {
    borderColor: ui.color.brand.primary,
  },
  hostWithdrawalMethodTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  hostWithdrawalPayoutSection: {
    gap: ui.spacing[3],
  },
  hostWithdrawalHero: {
    gap: ui.spacing[5],
    padding: ui.spacing[5],
  },
  hostWithdrawalHeroAmount: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: 36,
    lineHeight: 42,
  },
  hostWithdrawalHeroCopy: {
    flex: 1,
    gap: ui.spacing[1],
  },
  hostWithdrawalHeroLabel: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
  },
  hostWithdrawalHeroStats: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[4],
  },
  hostWithdrawalHeroTop: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[4],
  },
  hostWithdrawalHistoryCard: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
    padding: ui.spacing[4],
  },
  hostWithdrawalHistoryMeta: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostWithdrawalHistoryStack: {
    gap: ui.spacing[3],
  },
  hostWithdrawalHistoryTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  hostWithdrawalIconBubble: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: 'rgba(201,54,116,0.22)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  hostWithdrawalIconBubbleLarge: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: 'rgba(201,54,116,0.22)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
  hostWithdrawalMiniDivider: {
    backgroundColor: 'rgba(201,54,116,0.16)',
    height: 42,
    width: 1,
  },
  hostWithdrawalMiniLabel: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  hostWithdrawalMiniStat: {
    flex: 1,
    gap: ui.spacing[1],
  },
  hostWithdrawalMiniValue: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  hostWithdrawalQuickCard: {
    borderColor: 'rgba(201,54,116,0.22)',
    flexBasis: '47%',
    flexGrow: 1,
    padding: 0,
  },
  hostWithdrawalQuickCardDisabled: {
    opacity: 0.42,
  },
  hostWithdrawalQuickCardSelected: {
    borderColor: ui.color.brand.primary,
  },
  hostWithdrawalQuickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[3],
  },
  hostWithdrawalQuickPressable: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
    paddingHorizontal: ui.spacing[3],
    paddingVertical: ui.spacing[3],
  },
  hostWithdrawalQuickText: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  hostWithdrawalQuickTextSelected: {
    color: ui.color.brand.primary,
  },
  hostWithdrawalStack: {
    gap: ui.spacing[5],
  },
  hostWelcomeText: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.99 }],
  },
  stack: {
    gap: ui.spacing[3],
  },
  title: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
});
