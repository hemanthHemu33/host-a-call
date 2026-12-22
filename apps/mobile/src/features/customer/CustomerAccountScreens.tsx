import { isProfileMutationCancelled } from '@/features/auth/profile-request';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlashList } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronRight,
  Clock3,
  Edit3,
  FileQuestion,
  FileText,
  Gift,
  Languages as LanguagesIcon,
  LifeBuoy,
  LogOut,
  Mail,
  MonitorSmartphone,
  Settings,
  Share2,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, Share, StyleSheet, Text, View } from 'react-native';

import {
  normalizeApiError,
  queryKeys,
  type Customer,
  type CustomerProfileUpdate,
} from '@connecto/domain';

import {
  defaultCustomerAvatarUriForGender,
  getCustomerAvatarOptionsForGender,
  normalizeCustomerAvatarUri,
  resolveCustomerAvatarSource,
} from '@/assets/avatars/customer-avatars';
import {
  KeyboardScreen,
  Screen,
  ScrollScreen,
  useResponsiveLayout,
} from '@/components/layout';
import { getLogicalHorizontalPadding } from '@/components/layout/responsive';
import { Button } from '@/components/ui/controls';
import { floatingTabBarBaseContentInset } from '@/components/ui/FloatingTabBar';
import {
  Banner,
  ConfirmationDialog,
  InlineError,
} from '@/components/ui/feedback';
import {
  RadioCard,
  SwitchRow,
  TextArea,
  TextField,
} from '@/components/ui/fields';
import { BackHeader, SectionHeader } from '@/components/ui/navigation';
import {
  Card,
  EmptyState,
  ErrorState,
  GlassSurface,
  Skeleton,
  StatusBadge,
} from '@/components/ui/surfaces';
import { LegalDocumentReader } from '@/features/legal/LegalDocumentReader';
import { ui } from '@/components/ui/theme';
import { mobileRuntimeConfig } from '@/config/runtime';
import type { IconComponent } from '@/components/ui/types';
import { clearNavigationSession } from '@/navigation/navigation-store';
import { appRoutes, type AppRoutePath } from '@/navigation/routes';
import {
  pushAppRoute,
  replaceAppRoute,
  type AppNavigationTarget,
} from '@/navigation/typed-navigation';
import { useHaptics, useMotion } from '@/motion/MotionProvider';
import type { AccountNotification } from '@/features/notifications/notifications.api';
import { useDeviceNotificationPermission } from '@/features/notifications/notification-permission';
import {
  useAccountNotification,
  useAccountNotifications,
  useAccountNotificationPreferences,
  useReadAccountNotification,
  useReadAllAccountNotifications,
  useSaveAccountNotificationPreferences,
  useUnreadAccountNotificationCount,
} from '@/features/notifications/notifications.hooks';
import { hostNotificationTarget } from '@/features/notifications/HostNotificationScreens';
import type { MotionPreference } from '@/motion/types';
import {
  buildCustomerPreferredLanguages,
  customerOnboardingLanguageOptions,
} from '@/features/customer-onboarding/customer-onboarding.models';
import { mobileDataIds, useWalletQuery } from '@/features/data/mobileDataHooks';
import { persistAuthSnapshot } from '@/features/auth/auth.storage';
import { clearFirebasePhoneSession } from '@/features/auth/firebase-phone-auth';
import { logoutCurrentSamvadSession } from '@/features/auth/auth.adapters';
import { updateSamvadCallerProfile } from '@/features/auth/samvad-auth.api';
import { clearSamvadTokens } from '@/features/auth/samvad-session.storage';
import {
  useProfileMutationScope,
  useProfileFormSession,
  type ProfileMutationTask,
} from '@/features/auth/profile-mutation-scope';
import { getAuthSnapshot, useAuthStore } from '@/store/auth.store';
import { frontendServices } from '@/services/adapters';
import {
  useBlockedUsersQuery,
  useSafetyReportsQuery,
  useUnblockUserMutation,
} from '@/features/safety/safety.hooks';

import {
  clearCallerSupportDraft,
  customerAccountAdapter,
} from './customer-account.adapters';
import { getSupportFaqs } from './support.api';
import {
  defaultCustomerSupportDraft,
  createSupportRequestKey,
  prepareLinkedSupportDraft,
  formatCustomerDateTime,
  resolveDeleteAccountReasonLabel,
  resolveNotificationCategoryLabel,
  resolveNotificationLinkTarget,
  resolveNotificationTarget,
  resolveSupportCategoryLabel,
  type CustomerNotificationCategory,
  type CustomerNotificationFeedItem,
  type CustomerProfileForm,
  type CustomerSupportCategory,
  type CustomerSupportDraft,
  type LegalDocumentKey,
  type NotificationPreferences,
} from './customer-account.models';
import {
  useCustomerNotificationFeedQuery,
  useCustomerNotificationPreferencesQuery,
  useCustomerProfileSettingsQuery,
  useCustomerSupportDraftQuery,
  useCustomerSupportTicketQuery,
  useCustomerSupportTicketsQuery,
  useDeleteAccountStateQuery,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
  useRequestDeleteAccountMutation,
  useTriggerLocalNotificationPreviewMutation,
  useUpdateNotificationPreferencesMutation,
  invalidateCustomerAccountQueries,
  callerProfileKey,
} from './customer-account.hooks';

const supportCategoryOptions = [
  {
    category: 'account',
    description: 'Login, profile, or account-state questions.',
  },
  {
    category: 'notifications',
    description: 'Push, alerts, and notification-routing issues.',
  },
  {
    category: 'payments',
    description: 'Wallet, add-money, and payment-verification questions.',
  },
  {
    category: 'safety',
    description: 'Safety-sensitive concerns or blocking follow-up.',
  },
  {
    category: 'technical',
    description: 'App, call, or device issues.',
  },
] as const satisfies readonly {
  category: CustomerSupportCategory;
  description: string;
}[];

const previewNotificationCategories = [
  'payment',
  'call',
  'support',
  'referral',
  'safety',
] as const satisfies readonly CustomerNotificationCategory[];

const motionPreferenceLabels = {
  full: 'Full motion',
  reduced: 'Reduce motion',
  system: 'Follow system',
} as const satisfies Record<MotionPreference, string>;

const motionPreferenceDescriptions = {
  full: 'Play Lottie icons, online pulses, and screen motion even when Android reduced motion is enabled.',
  reduced: 'Keep animation icons on a static frame and limit extra movement.',
  system: 'Use the Android motion accessibility setting for app motion.',
} as const satisfies Record<MotionPreference, string>;

const motionPreferenceOrder = [
  'full',
  'system',
  'reduced',
] as const satisfies readonly MotionPreference[];

const profileAvatarFallback = {
  backgroundColor: '#DDF7F2',
  foregroundColor: '#0F766E',
} as const;

const resolveProfileAvatarUri = (
  profileImageUri: string | null | undefined,
  gender: Customer['gender'] | null | undefined,
) =>
  normalizeCustomerAvatarUri(profileImageUri, gender) ??
  defaultCustomerAvatarUriForGender(gender);

const readParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

type RouterController = {
  back: ReturnType<typeof useRouter>['back'];
  push: ReturnType<typeof useRouter>['push'];
  replace: ReturnType<typeof useRouter>['replace'];
};

type RouteTarget = AppNavigationTarget;

const pushRoute = pushAppRoute;
const replaceRoute = replaceAppRoute;

const routeWithReturnTo = (
  route: RouteTarget,
  returnTo: string,
): RouteTarget => {
  if (typeof route === 'string') {
    return { params: { returnTo }, pathname: route };
  }

  return {
    ...route,
    params: {
      ...route.params,
      returnTo,
    },
  };
};

const returnToRouteOr = (
  router: RouterController,
  fallback: AppRoutePath,
  returnTo: string | string[] | undefined,
) => {
  replaceRoute(router, readParam(returnTo) ?? fallback, fallback);
};

const returnToCustomerProfile = (router: RouterController) => {
  replaceRoute(router, appRoutes.customerProfile.path);
};

const returnToCustomerSettings = (router: RouterController) => {
  replaceRoute(router, appRoutes.customerSettings.path);
};

const returnToPrivacySafety = (router: RouterController) => {
  replaceRoute(router, appRoutes.customerPrivacySafety.path);
};

const supportTicketReturnPath = (ticketId: string | null) =>
  ticketId === null
    ? appRoutes.customerSupport.path
    : appRoutes.customerSupportTicket.path.replace(
        '[ticketId]',
        encodeURIComponent(ticketId),
      );

function QueryCardState<T>({
  children,
  emptyMessage,
  emptyTitle,
  query,
  testID,
}: {
  children: (data: NonNullable<T>) => React.ReactNode;
  emptyMessage: string;
  emptyTitle: string;
  query: {
    data: T | undefined;
    error: unknown;
    isError: boolean;
    isPending: boolean;
    refetch: () => unknown;
  };
  testID?: string;
}) {
  if (query.isPending) {
    return (
      <View testID={testID}>
        <Card>
          <Skeleton lines={5} />
        </Card>
      </View>
    );
  }

  if (query.isError) {
    return (
      <ErrorState
        message={normalizeApiError(query.error).message}
        onRetry={() => {
          void query.refetch();
        }}
        title="Could not load"
      />
    );
  }

  const data = query.data;

  if (data === undefined || data === null) {
    return <EmptyState message={emptyMessage} title={emptyTitle} />;
  }

  return <>{children(data)}</>;
}

function MenuRow({
  description,
  destructive = false,
  icon: Icon,
  meta,
  onPress,
  title,
}: {
  description?: string;
  destructive?: boolean;
  icon?: IconComponent;
  meta?: string;
  onPress: () => void;
  title: string;
}) {
  return (
    <GlassSurface
      contentStyle={styles.glassPressableContent}
      radius={ui.radii.xxl}
      shadow="soft"
      style={styles.menuRow}
      variant="standard"
    >
      <Pressable
        accessibilityLabel={title}
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [
          styles.menuRowPressable,
          pressed ? styles.pressed : null,
        ]}
      >
        <View style={styles.menuRowContent}>
          {Icon === undefined ? null : (
            <View
              style={[
                styles.menuIcon,
                destructive ? styles.menuIconDestructive : null,
              ]}
            >
              <Icon
                color={
                  destructive ? ui.color.status.error : ui.color.brand.primary
                }
                size={24}
                strokeWidth={2.4}
              />
            </View>
          )}
          <View style={styles.flex}>
            <Text
              style={[
                styles.rowTitle,
                destructive ? styles.rowTitleDanger : null,
              ]}
            >
              {title}
            </Text>
            {description === undefined ? null : (
              <Text style={styles.helper}>{description}</Text>
            )}
          </View>
          {meta === undefined ? null : (
            <Text style={styles.profileMenuMeta}>{meta}</Text>
          )}
          <ChevronRight color={ui.color.text.tertiary} size={28} />
        </View>
      </Pressable>
    </GlassSurface>
  );
}

function LanguageChip({
  label,
  onPress,
  selected,
  testID,
}: {
  label: string;
  onPress: () => void;
  selected: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.languageChip,
        selected ? styles.languageChipSelected : null,
        pressed ? styles.pressed : null,
      ]}
      testID={testID}
    >
      <Text
        maxFontSizeMultiplier={2}
        style={[
          styles.languageChipText,
          selected ? styles.languageChipTextSelected : null,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const profileInitials = (displayName: string) =>
  displayName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

const formatMemberSince = (iso: string | null | undefined) => {
  if (iso === null || iso === undefined) {
    return 'Member since Connecto';
  }

  return `Member since ${new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso))}`;
};

const formatCustomerGenderLabel = (
  gender: Customer['gender'] | null | undefined,
) => {
  if (gender === 'man') {
    return 'Male';
  }

  if (gender === 'woman') {
    return 'Female';
  }

  if (gender === null || gender === undefined) {
    return 'Not set';
  }

  return gender
    .split('-')
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ');
};

const languageCardOrder = [
  'Telugu',
  'Hindi',
  'Bangla',
  'Tamil',
  'Kannada',
  'Malayalam',
  'Punjabi',
  'Odia',
  'Gujarati',
] as const satisfies readonly Customer['preferredLanguages'][number][];

const languageCardDetails: Record<
  (typeof languageCardOrder)[number],
  { mark: string; subtitle: string }
> = {
  Bangla: { mark: 'BA', subtitle: 'Bangla' },
  Gujarati: { mark: 'GU', subtitle: 'Gujarati' },
  Hindi: { mark: 'HI', subtitle: 'Hindi' },
  Kannada: { mark: 'KA', subtitle: 'Kannada' },
  Malayalam: { mark: 'MA', subtitle: 'Malayalam' },
  Odia: { mark: 'OD', subtitle: 'Odia' },
  Punjabi: { mark: 'PA', subtitle: 'Punjabi' },
  Tamil: { mark: 'TA', subtitle: 'Tamil' },
  Telugu: { mark: 'TE', subtitle: 'Telugu' },
};

function ProfilePresetAvatar({
  displayName,
  gender,
  profileImageUri,
  size = 'lg',
}: {
  displayName: string;
  gender?: Customer['gender'] | null;
  profileImageUri: string | null | undefined;
  size?: 'lg' | 'md' | 'xl' | number;
}) {
  const avatarSource = resolveCustomerAvatarSource(profileImageUri, gender);
  const dimension =
    typeof size === 'number'
      ? size
      : size === 'xl'
        ? 96
        : size === 'lg'
          ? 72
          : 52;

  return (
    <View
      accessibilityLabel={`${displayName} avatar`}
      style={[
        styles.profileAvatar,
        {
          backgroundColor:
            avatarSource === undefined
              ? profileAvatarFallback.backgroundColor
              : 'transparent',
          height: dimension,
          width: dimension,
        },
      ]}
    >
      {avatarSource === undefined ? (
        <Text
          style={[
            styles.profileAvatarText,
            {
              color: profileAvatarFallback.foregroundColor,
              fontSize: Math.max(ui.type.title.fontSize, dimension * 0.34),
              lineHeight: Math.max(ui.type.title.lineHeight, dimension * 0.4),
            },
          ]}
        >
          {profileInitials(displayName)}
        </Text>
      ) : (
        <Image
          accessibilityIgnoresInvertColors
          source={avatarSource}
          style={styles.profileAvatarImage}
        />
      )}
    </View>
  );
}

function ProfileDetailLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.profileDetailLine}>
      <Text style={styles.helper}>{label}</Text>
      <Text style={styles.profileDetailValue}>{value}</Text>
    </View>
  );
}

export function ProfileHeroCard({ customer }: { customer: Customer }) {
  return (
    <Card style={styles.profileHeroCard}>
      <ProfilePresetAvatar
        displayName={customer.displayName}
        gender={customer.gender}
        profileImageUri={customer.profileImageUri}
        size="xl"
      />
      <View style={styles.profileHeroCopy}>
        <Text accessibilityRole="header" style={styles.profileHeroName}>
          {customer.displayName}
        </Text>
        <Text style={styles.helper}>
          {formatCustomerGenderLabel(customer.gender)}
          {' • '}
          {customer.dateOfBirthIso === undefined
            ? 'Date of birth unavailable'
            : customer.dateOfBirthIso}
        </Text>
        <View style={styles.badgeWrap}>
          <StatusBadge
            label={customer.ageConfirmed ? '18+ confirmed' : 'Age pending'}
            tone={customer.ageConfirmed ? 'success' : 'warning'}
          />
          <StatusBadge
            label={customer.notificationPermission}
            tone={
              customer.notificationPermission === 'granted' ? 'success' : 'info'
            }
          />
        </View>
      </View>
    </Card>
  );
}

function ProfileOverviewCard({
  customer,
  onEditProfile,
}: {
  customer: Customer;
  onEditProfile: () => void;
}) {
  return (
    <View style={styles.stack}>
      <Card style={styles.profileOverviewHero} variant="strong">
        <View style={styles.profileOverviewHeroTop}>
          <ProfilePresetAvatar
            displayName={customer.displayName}
            gender={customer.gender}
            profileImageUri={customer.profileImageUri}
            size="lg"
          />
          <View style={styles.profileOverviewHeroCopy}>
            <View style={styles.profileOverviewNameRow}>
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={styles.profileOverviewName}
              >
                {customer.displayName}
              </Text>
            </View>
            <Text style={styles.profileOverviewMeta}>
              {formatMemberSince(customer.onboardingCompletedAtIso)}
            </Text>
            <View style={styles.profileOverviewLanguageRow}>
              {customer.preferredLanguages.map((language) => (
                <View key={language} style={styles.profileOverviewLanguagePill}>
                  <Text style={styles.profileOverviewLanguageText}>
                    {language}
                  </Text>
                </View>
              ))}
            </View>
          </View>
          <Pressable
            accessibilityLabel="Edit customer profile"
            accessibilityRole="button"
            hitSlop={ui.hitSlop}
            onPress={onEditProfile}
            style={({ pressed }) => [
              styles.profileOverviewEditButton,
              pressed ? styles.pressed : null,
            ]}
          >
            <Edit3 color={ui.color.brand.primary} size={30} strokeWidth={2.4} />
          </Pressable>
        </View>
      </Card>
    </View>
  );
}

function buildCustomerProfileUpdate(input: {
  customer: Customer;
  dateOfBirthIso: string;
  displayName: string;
  gender: NonNullable<CustomerProfileForm['gender']>;
  preferredLanguages?: Customer['preferredLanguages'];
  profileImageUri: string | null;
}): CustomerProfileUpdate {
  const preferredLanguages =
    input.preferredLanguages ?? input.customer.preferredLanguages;

  return {
    ageConfirmed: true,
    dateOfBirthIso: input.dateOfBirthIso,
    displayName: input.displayName.trim(),
    gender: input.gender,
    notificationPermission: input.customer.notificationPermission,
    onboardingCompletedAtIso:
      input.customer.onboardingCompletedAtIso ?? new Date().toISOString(),
    preferredLanguages,
    profileImageUri: input.profileImageUri,
  };
}

export function CustomerProfileOverviewScreen() {
  const router = useRouter();
  const profileQuery = useCustomerProfileSettingsQuery();

  return (
    <ScrollScreen
      bottomContentInset={floatingTabBarBaseContentInset}
      contentStyle={styles.profileScreenContent}
      testID="customer-profile-overview-screen"
    >
      <View style={styles.profileTopBar}>
        <Text accessibilityRole="header" style={styles.profileScreenTitle}>
          My Profile
        </Text>
        <Pressable
          accessibilityLabel="Open settings"
          accessibilityRole="button"
          hitSlop={ui.hitSlop}
          onPress={() => {
            pushRoute(router, appRoutes.customerSettings.path);
          }}
          style={styles.plainIconButton}
        >
          <Settings color={ui.color.text.primary} size={34} strokeWidth={2.4} />
        </Pressable>
      </View>
      <QueryCardState
        emptyMessage="Profile information is not available."
        emptyTitle="Profile unavailable"
        query={profileQuery}
      >
        {(customer) => (
          <>
            <ProfileOverviewCard
              customer={customer}
              onEditProfile={() => {
                pushRoute(router, appRoutes.customerProfileEdit.path);
              }}
            />
            <View style={styles.profileMenuStack}>
              <MenuRow
                icon={Clock3}
                onPress={() => {
                  pushRoute(router, appRoutes.customerCalls.path);
                }}
                title="Recents"
              />
              <MenuRow
                icon={LanguagesIcon}
                meta={customer.preferredLanguages[0] ?? 'English'}
                onPress={() => {
                  pushRoute(
                    router,
                    routeWithReturnTo(
                      appRoutes.customerLanguageSettings.path,
                      appRoutes.customerProfile.path,
                    ),
                  );
                }}
                title="Change Language"
              />
              <MenuRow
                icon={Gift}
                onPress={() => {
                  pushRoute(
                    router,
                    routeWithReturnTo(
                      appRoutes.customerReferrals.path,
                      appRoutes.customerProfile.path,
                    ),
                  );
                }}
                title="Referrals"
              />
              <MenuRow
                icon={Share2}
                onPress={() => {
                  void Share.share({
                    message: 'Try Connecto for voice calls with experts.',
                  });
                }}
                title="Share App"
              />
              <MenuRow
                icon={Mail}
                onPress={() => {
                  pushRoute(
                    router,
                    routeWithReturnTo(
                      appRoutes.customerSupport.path,
                      appRoutes.customerProfile.path,
                    ),
                  );
                }}
                title="Contact Us"
              />
            </View>
          </>
        )}
      </QueryCardState>
      <View style={styles.safeFooter}>
        <ShieldCheck color={ui.color.status.success} size={22} />
        <Text style={styles.safeFooterText}>100% Safe and Private</Text>
      </View>
    </ScrollScreen>
  );
}

type CustomerSettingsScreenProps = {
  backRoute?: string;
  settingsRoute?: string;
  testID?: string;
};

export function CustomerSettingsScreen({
  backRoute = appRoutes.customerProfile.path,
  settingsRoute = appRoutes.customerSettings.path,
  testID = 'customer-settings-screen',
}: CustomerSettingsScreenProps = {}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { motionPreference } = useMotion();
  const [logoutVisible, setLogoutVisible] = useState(false);
  const signOutMutation = useMutation({
    mutationFn: async () => {
      if (mobileRuntimeConfig.providerMode === 'mock') {
        await frontendServices.auth.signOut();
      } else {
        await logoutCurrentSamvadSession();
      }
    },
    onSettled: async () => {
      const route = clearNavigationSession();
      try {
        await persistAuthSnapshot(getAuthSnapshot());
      } finally {
        queryClient.clear();
        replaceRoute(router, route);
      }
    },
  });

  return (
    <ScrollScreen contentStyle={styles.settingsScreenContent} testID={testID}>
      <View style={styles.settingsHeader}>
        <Pressable
          accessibilityLabel="Go back"
          accessibilityRole="button"
          hitSlop={ui.hitSlop}
          onPress={() => {
            replaceRoute(router, backRoute);
          }}
          style={styles.plainIconButton}
        >
          <ArrowLeft color={ui.color.text.primary} size={30} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.profileScreenTitle}>
          Settings
        </Text>
      </View>
      <View style={styles.profileMenuStack}>
        <MenuRow
          icon={Sparkles}
          meta={motionPreferenceLabels[motionPreference]}
          onPress={() => {
            pushRoute(
              router,
              routeWithReturnTo(
                appRoutes.customerMotionSettings.path,
                settingsRoute,
              ),
            );
          }}
          title="Motion"
        />
        <MenuRow
          icon={Bell}
          onPress={() => {
            pushRoute(
              router,
              settingsRoute === appRoutes.hostSettings.path
                ? appRoutes.hostNotifications.path
                : appRoutes.customerNotifications.path,
            );
          }}
          title="Notifications"
        />
        <MenuRow
          icon={MonitorSmartphone}
          onPress={() => {
            pushRoute(
              router,
              settingsRoute === appRoutes.hostSettings.path
                ? appRoutes.hostDeviceSessions.path
                : appRoutes.customerDeviceSessions.path,
            );
          }}
          title="Devices and sessions"
        />
        <MenuRow
          icon={FileText}
          onPress={() => {
            pushRoute(
              router,
              routeWithReturnTo(appRoutes.legalTerms.path, settingsRoute),
            );
          }}
          title="Terms & Conditions"
        />
        <MenuRow
          icon={Shield}
          onPress={() => {
            pushRoute(
              router,
              routeWithReturnTo(appRoutes.legalPrivacy.path, settingsRoute),
            );
          }}
          title="Privacy Policy"
        />
        <MenuRow
          icon={FileQuestion}
          onPress={() => {
            pushRoute(
              router,
              routeWithReturnTo(
                settingsRoute === appRoutes.hostSettings.path
                  ? appRoutes.hostSupport.path
                  : appRoutes.customerSupport.path,
                settingsRoute,
              ),
            );
          }}
          title="FAQs"
        />
        <MenuRow
          icon={LogOut}
          onPress={() => {
            setLogoutVisible(true);
          }}
          title="Logout"
        />
        <MenuRow
          destructive
          icon={Trash2}
          onPress={() => {
            pushRoute(
              router,
              routeWithReturnTo(
                settingsRoute === appRoutes.hostSettings.path
                  ? appRoutes.hostDeleteAccount.path
                  : appRoutes.customerDeleteAccount.path,
                settingsRoute,
              ),
            );
          }}
          title="Delete Account"
        />
      </View>
      {signOutMutation.isError ? (
        <InlineError
          message={normalizeApiError(signOutMutation.error).message}
        />
      ) : null}
      <View style={styles.settingsFooter}>
        <View style={styles.safeFooter}>
          <ShieldCheck color={ui.color.status.success} size={22} />
          <Text style={styles.safeFooterText}>100% Safe and Private</Text>
        </View>
        <Text style={styles.versionText}>
          Version: {Constants.expoConfig?.version ?? 'Development'}
        </Text>
      </View>
      <ConfirmationDialog
        confirmLabel="Log out"
        message="You will be signed out on this device. Wallet, support, and call history remain available again after you sign back in."
        onCancel={() => {
          setLogoutVisible(false);
        }}
        onConfirm={() => {
          setLogoutVisible(false);
          signOutMutation.mutate();
        }}
        title="Log out of Connecto?"
        visible={logoutVisible}
      />
    </ScrollScreen>
  );
}

export function CustomerMotionSettingsScreen() {
  const router = useRouter();
  const {
    motionPreference,
    nonEssentialHapticsEnabled,
    reducedMotionEnabled,
    setMotionPreference,
    setNonEssentialHapticsEnabled,
    systemReducedMotionEnabled,
  } = useMotion();

  return (
    <ScrollScreen
      contentStyle={styles.settingsScreenContent}
      testID="customer-motion-settings-screen"
    >
      <BackHeader
        onPress={() => {
          returnToCustomerSettings(router);
        }}
        title="Motion"
      />

      <Card style={styles.cardStack}>
        <Text style={styles.cardTitle}>Current status</Text>
        <View style={styles.badgeWrap}>
          <StatusBadge
            label={
              systemReducedMotionEnabled ? 'Android reduced' : 'Android normal'
            }
            tone={systemReducedMotionEnabled ? 'warning' : 'success'}
          />
          <StatusBadge
            label={reducedMotionEnabled ? 'Reduced active' : 'Full active'}
            tone={reducedMotionEnabled ? 'warning' : 'info'}
          />
        </View>
        <Text style={styles.helper}>
          This controls Connecto animation icons, online pulse effects, and
          standard motion on this device.
        </Text>
      </Card>

      <View style={styles.stack}>
        {motionPreferenceOrder.map((preference) => (
          <RadioCard
            description={motionPreferenceDescriptions[preference]}
            key={preference}
            label={motionPreferenceLabels[preference]}
            onPress={() => {
              setMotionPreference(preference);
            }}
            selected={motionPreference === preference}
            testID={`motion-preference-${preference}`}
          />
        ))}
      </View>

      <Card style={styles.cardStack}>
        <Text style={styles.cardTitle}>Touch feedback</Text>
        <SwitchRow
          label="Vibration feedback"
          onValueChange={setNonEssentialHapticsEnabled}
          testID="motion-haptics-toggle"
          value={nonEssentialHapticsEnabled}
        />
      </Card>
    </ScrollScreen>
  );
}

export function CustomerProfileEditScreen() {
  const auth = useProfileFormSession();
  return (
    <CustomerProfileEditForm
      key={`${auth.userId ?? 'signed-out'}:${auth.role ?? 'signed-out'}:${String(auth.version)}`}
      sessionVersion={auth.version}
    />
  );
}

function CustomerProfileEditForm({
  sessionVersion,
}: {
  sessionVersion: number;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { readableContentWidth } = useResponsiveLayout();
  const profileQuery = useCustomerProfileSettingsQuery();
  const [form, setForm] = useState<CustomerProfileForm | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const customer = profileQuery.data;
  const profileScope = useProfileMutationScope(
    customer?.id ?? null,
    'customer',
    sessionVersion,
  );
  const initialForm =
    customer === undefined
      ? null
      : ({
          dateOfBirthInput: customer.dateOfBirthIso ?? '',
          displayName: customer.displayName,
          gender: customer.gender ?? null,
          profileImageUri: resolveProfileAvatarUri(
            customer.profileImageUri,
            customer.gender,
          ),
        } satisfies CustomerProfileForm);
  const activeForm = form ?? initialForm;
  const submitMutation = useMutation({
    retry: false,
    mutationFn: async ({
      form: currentForm,
      task,
    }: {
      form: CustomerProfileForm;
      task: ProfileMutationTask;
    }) => {
      task.assertCurrent();
      if (customer === undefined) {
        throw new Error('Profile data is not ready.');
      }

      if (mobileRuntimeConfig.providerMode !== 'mock') {
        if (useAuthStore.getState().sessionId !== customer.id)
          throw new Error('Your account changed. Reopen Profile.');
        const result = await task.request((token, signal) =>
          updateSamvadCallerProfile(
            token,
            {
              displayName: currentForm.displayName.trim(),
              avatarUri:
                currentForm.profileImageUri ??
                resolveProfileAvatarUri(
                  customer.profileImageUri,
                  customer.gender,
                ),
              preferredLanguages: customer.preferredLanguages,
            },
            signal,
          ),
        );
        if (result.user.id !== customer.id)
          throw new Error('Your account changed. Reopen Profile.');
        return;
      }

      const dateOfBirthIso = customer.dateOfBirthIso;
      const gender = customer.gender;

      if (dateOfBirthIso === undefined || gender === undefined) {
        throw new Error('Locked profile details are not ready.');
      }

      return frontendServices.customer.updateProfile({
        customerId: customer.id,
        profile: buildCustomerProfileUpdate({
          customer,
          dateOfBirthIso,
          displayName: currentForm.displayName,
          gender,
          profileImageUri: currentForm.profileImageUri,
        }),
      });
    },
    onSuccess: async (updatedCustomer, { task }) => {
      task.assertCurrent();
      if (mobileRuntimeConfig.providerMode === 'mock') {
        queryClient.setQueryData(
          queryKeys.customer.profile(mobileDataIds.customerId),
          updatedCustomer,
        );
      } else {
        await queryClient.invalidateQueries({
          queryKey: callerProfileKey(customer?.id ?? null),
        });
      }
      task.assertCurrent();
      await invalidateCustomerAccountQueries(queryClient, task.userId);
      task.assertCurrent();
      returnToCustomerProfile(router);
    },
    onSettled: (_data, _error, { task }) => {
      task.finish();
    },
  });

  if (profileQuery.isError) {
    return (
      <ScrollScreen testID="customer-profile-edit-error">
        <BackHeader
          onPress={() => {
            returnToCustomerProfile(router);
          }}
          title="Edit profile"
        />
        <ErrorState
          message={normalizeApiError(profileQuery.error).message}
          onRetry={() => {
            void profileQuery.refetch();
          }}
          title="Could not load profile"
        />
      </ScrollScreen>
    );
  }

  if (profileQuery.isPending || customer === undefined || activeForm === null) {
    return (
      <ScrollScreen testID="customer-profile-edit-loading">
        <BackHeader
          onPress={() => {
            returnToCustomerProfile(router);
          }}
          title="Edit profile"
        />
        <Card>
          <Skeleton lines={8} />
        </Card>
      </ScrollScreen>
    );
  }

  const displayNameError =
    activeForm.displayName.trim().length === 0
      ? 'Enter your display name.'
      : null;
  const avatarOptions = getCustomerAvatarOptionsForGender(customer.gender);
  const avatarOptionWidth = Math.floor(
    (readableContentWidth - ui.spacing[5] * 2 - ui.spacing[3] * 2) / 3,
  );
  const profileAvatarSize = Math.min(
    132,
    Math.max(96, Math.round(readableContentWidth * 0.3)),
  );
  const avatarOptionSize = Math.min(
    88,
    Math.max(72, avatarOptionWidth - ui.spacing[2] * 2),
  );

  return (
    <KeyboardScreen
      bottomAction={
        <Button
          loading={submitMutation.isPending}
          onPress={() => {
            if (displayNameError !== null) {
              setSubmitError('Fix the highlighted fields before saving.');
              return;
            }

            setSubmitError(null);
            const task = profileScope.begin();
            if (task) submitMutation.mutate({ form: activeForm, task });
          }}
          testID="profile-save"
          title="Save changes"
        />
      }
      testID="customer-profile-edit-screen"
    >
      <BackHeader
        onPress={() => {
          returnToCustomerProfile(router);
        }}
        title="Edit profile"
      />
      <Card style={styles.heroCard} variant="standard">
        <ProfilePresetAvatar
          displayName={activeForm.displayName}
          gender={customer.gender}
          profileImageUri={activeForm.profileImageUri}
          size={profileAvatarSize}
        />
        <View style={styles.flex}>
          <Text style={styles.rowTitle}>Avatar</Text>
          <Text style={styles.helper}>
            Choose an avatar for your customer profile.
          </Text>
        </View>
      </Card>
      <Card style={styles.cardStack} variant="strong">
        <Text style={styles.cardTitle}>Avatar options</Text>
        <View style={styles.avatarPresetRow}>
          {avatarOptions.map((avatar) => {
            const selected = activeForm.profileImageUri === avatar.uri;

            return (
              <Pressable
                accessibilityLabel={`Use ${avatar.label} avatar`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                key={avatar.uri}
                onPress={() => {
                  setForm(
                    (current) =>
                      ({
                        ...(current ?? activeForm),
                        profileImageUri: avatar.uri,
                      }) satisfies CustomerProfileForm,
                  );
                  setSubmitError(null);
                }}
                style={({ pressed }) => [
                  styles.avatarPresetButton,
                  {
                    minHeight: avatarOptionSize + 38,
                    width: avatarOptionWidth,
                  },
                  selected ? styles.avatarPresetButtonSelected : null,
                  pressed ? styles.pressed : null,
                ]}
                testID={`profile-avatar-${avatar.gender}-${avatar.id}`}
              >
                <ProfilePresetAvatar
                  displayName={activeForm.displayName}
                  gender={customer.gender}
                  profileImageUri={avatar.uri}
                  size={avatarOptionSize}
                />
                <Text
                  style={[
                    styles.avatarPresetLabel,
                    selected ? styles.avatarPresetLabelSelected : null,
                  ]}
                >
                  {avatar.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>
      <TextField
        {...(displayNameError === null ? {} : { errorText: displayNameError })}
        label="Display name"
        onChangeText={(value) => {
          setForm(
            (current) =>
              ({
                ...(current ?? activeForm),
                displayName: value,
              }) satisfies CustomerProfileForm,
          );
          setSubmitError(null);
        }}
        placeholder="How hosts and support should address you"
        testID="profile-display-name"
        value={activeForm.displayName}
      />
      <Card style={styles.cardStack} variant="strong">
        <Text style={styles.cardTitle}>Profile details</Text>
        <ProfileDetailLine
          label="Date of birth"
          value={customer.dateOfBirthIso ?? 'Not available'}
        />
        <ProfileDetailLine
          label="Gender"
          value={formatCustomerGenderLabel(customer.gender)}
        />
        <Text style={styles.helper}>
          These details are locked after account setup.
        </Text>
      </Card>
      {submitError === null ? null : <InlineError message={submitError} />}
      {submitMutation.isError &&
      !isProfileMutationCancelled(submitMutation.error) ? (
        <InlineError
          message={normalizeApiError(submitMutation.error).message}
        />
      ) : null}
    </KeyboardScreen>
  );
}

export function CustomerLanguageSettingsScreen() {
  const auth = useProfileFormSession();
  return (
    <CustomerLanguageSettingsForm
      key={`${auth.userId ?? 'signed-out'}:${auth.role ?? 'signed-out'}:${String(auth.version)}`}
      sessionVersion={auth.version}
    />
  );
}

function CustomerLanguageSettingsForm({
  sessionVersion,
}: {
  sessionVersion: number;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const haptics = useHaptics();
  const profileQuery = useCustomerProfileSettingsQuery();
  const [primaryLanguage, setPrimaryLanguage] = useState<
    Customer['preferredLanguages'][number] | null
  >(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const customer = profileQuery.data;
  const profileScope = useProfileMutationScope(
    customer?.id ?? null,
    'customer',
    sessionVersion,
  );
  const initialPrimaryLanguage =
    customer === undefined ? null : (customer.preferredLanguages[0] ?? null);
  const activePrimaryLanguage = primaryLanguage ?? initialPrimaryLanguage;
  const languageOptions = languageCardOrder
    .map((language) =>
      customerOnboardingLanguageOptions.find(
        (option) => option.language === language,
      ),
    )
    .filter(
      (option): option is (typeof customerOnboardingLanguageOptions)[number] =>
        option !== undefined,
    );
  const changed =
    activePrimaryLanguage !== null &&
    activePrimaryLanguage !== initialPrimaryLanguage;
  const saveMutation = useMutation({
    retry: false,
    mutationFn: async (task: ProfileMutationTask) => {
      task.assertCurrent();
      if (customer === undefined || activePrimaryLanguage === null) {
        throw new Error('Choose a primary language before saving.');
      }

      if (mobileRuntimeConfig.providerMode !== 'mock') {
        if (useAuthStore.getState().sessionId !== customer.id)
          throw new Error('Your account changed. Reopen Profile.');
        const result = await task.request((token, signal) =>
          updateSamvadCallerProfile(
            token,
            {
              displayName: customer.displayName,
              avatarUri:
                customer.profileImageUri ??
                resolveProfileAvatarUri(
                  customer.profileImageUri,
                  customer.gender,
                ),
              preferredLanguages: [
                activePrimaryLanguage,
                ...customer.preferredLanguages.filter(
                  (language) => language !== activePrimaryLanguage,
                ),
              ],
            },
            signal,
          ),
        );
        if (result.user.id !== customer.id)
          throw new Error('Your account changed. Reopen Profile.');
        return;
      }
      return frontendServices.customer.updateProfile({
        customerId: customer.id,
        profile: buildCustomerProfileUpdate({
          customer,
          dateOfBirthIso: customer.dateOfBirthIso ?? '1995-01-01',
          displayName: customer.displayName,
          gender: customer.gender ?? 'prefer-not-to-say',
          preferredLanguages: buildCustomerPreferredLanguages(
            activePrimaryLanguage,
            null,
          ),
          profileImageUri: customer.profileImageUri ?? null,
        }),
      });
    },
    onSuccess: async (updatedCustomer, task) => {
      task.assertCurrent();
      if (mobileRuntimeConfig.providerMode === 'mock') {
        queryClient.setQueryData(
          queryKeys.customer.profile(mobileDataIds.customerId),
          updatedCustomer,
        );
      } else {
        await queryClient.invalidateQueries({
          queryKey: callerProfileKey(customer?.id ?? null),
        });
      }
      task.assertCurrent();
      await invalidateCustomerAccountQueries(queryClient, task.userId);
      task.assertCurrent();
      returnToCustomerProfile(router);
    },
    onSettled: (_data, _error, task) => {
      task.finish();
    },
  });

  if (profileQuery.isError) {
    return (
      <ScrollScreen testID="customer-language-settings-error">
        <BackHeader
          onPress={() => {
            returnToCustomerProfile(router);
          }}
          title="Language settings"
        />
        <ErrorState
          message={normalizeApiError(profileQuery.error).message}
          onRetry={() => {
            void profileQuery.refetch();
          }}
          title="Could not load language settings"
        />
      </ScrollScreen>
    );
  }

  if (profileQuery.isPending || customer === undefined) {
    return (
      <ScrollScreen testID="customer-language-settings-loading">
        <BackHeader
          onPress={() => {
            returnToCustomerProfile(router);
          }}
          title="Language settings"
        />
        <Card>
          <Skeleton lines={8} />
        </Card>
      </ScrollScreen>
    );
  }

  return (
    <KeyboardScreen
      bottomAction={
        <Button
          disabled={!changed}
          loading={saveMutation.isPending}
          onPress={() => {
            setSubmitError(null);
            const task = profileScope.begin();
            if (task) saveMutation.mutate(task);
          }}
          testID="language-save"
          title="Save Changes"
        />
      }
      contentStyle={styles.languageScreenContent}
      testID="customer-language-settings-screen"
    >
      <BackHeader
        onPress={() => {
          returnToCustomerProfile(router);
        }}
        title="Talk to experts in this language"
      />
      <View accessibilityRole="radiogroup" style={styles.languageGrid}>
        {languageOptions.map((option) => {
          const selected = activePrimaryLanguage === option.language;
          const detail =
            option.language in languageCardDetails
              ? languageCardDetails[
                  option.language as keyof typeof languageCardDetails
                ]
              : { mark: 'EN', subtitle: 'English' };

          return (
            <Pressable
              accessibilityLabel={`Use ${option.language}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              key={option.language}
              onPress={() => {
                setPrimaryLanguage(option.language);
                haptics.selection();
                setSubmitError(null);
              }}
              style={({ pressed }) => [
                styles.languageCard,
                selected ? styles.languageCardSelected : null,
                pressed ? styles.pressed : null,
              ]}
              testID={`primary-language-${option.language}`}
            >
              <View
                style={[
                  styles.languageRadio,
                  selected ? styles.languageRadioSelected : null,
                ]}
              >
                {selected ? (
                  <Check
                    color={ui.color.brand.primary}
                    size={20}
                    strokeWidth={3}
                  />
                ) : null}
              </View>
              <View style={styles.languageCardCopy}>
                <Text
                  style={[
                    styles.languageCardTitle,
                    selected ? styles.languageCardTitleSelected : null,
                  ]}
                >
                  {option.language}
                </Text>
                <Text
                  style={[
                    styles.languageCardSubtitle,
                    selected ? styles.languageCardSubtitleSelected : null,
                  ]}
                >
                  {detail.subtitle}
                </Text>
              </View>
              <Text
                style={[
                  styles.languageCardMark,
                  selected ? styles.languageCardMarkSelected : null,
                ]}
              >
                {detail.mark}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {submitError === null ? null : <InlineError message={submitError} />}
      {saveMutation.isError &&
      !isProfileMutationCancelled(saveMutation.error) ? (
        <InlineError message={normalizeApiError(saveMutation.error).message} />
      ) : null}
    </KeyboardScreen>
  );
}

function NotificationRow({
  item,
  onPress,
}: {
  item: CustomerNotificationFeedItem;
  onPress: () => void;
}) {
  return (
    <GlassSurface
      contentStyle={styles.glassPressableContent}
      radius={ui.radii.xl}
      shadow="soft"
      style={styles.listRowCard}
      variant="standard"
    >
      <Pressable
        accessibilityLabel={item.title}
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [
          styles.listRowPressable,
          pressed ? styles.pressed : null,
        ]}
        testID={`notification-${item.id}`}
      >
        <View style={styles.listRowHeader}>
          <View style={styles.flex}>
            <Text style={styles.rowTitle}>{item.title}</Text>
            <Text style={styles.helper}>{item.body}</Text>
            <Text style={styles.helper}>
              {resolveNotificationCategoryLabel(item.category)} •{' '}
              {formatCustomerDateTime(item.createdAtIso)}
            </Text>
          </View>
          <View style={styles.trailingColumn}>
            <StatusBadge
              label={item.readAtIso === null ? 'Unread' : 'Read'}
              tone={item.readAtIso === null ? 'warning' : 'success'}
            />
            <Text style={styles.metaText}>{item.source}</Text>
          </View>
        </View>
      </Pressable>
    </GlassSurface>
  );
}

const customerNotificationRoute = {
  home: 'customerHome',
  wallet: 'customerAddMoney',
  calls: 'customerCalls',
  profile: 'customerProfile',
  referrals: 'customerReferrals',
  support: 'customerSupport',
  'support-ticket': 'customerSupportTicket',
  'privacy-safety': 'customerPrivacySafety',
  'report-history': 'customerReportHistory',
} as const;

const toCustomerNotification = (
  item: AccountNotification,
  customerId: string,
): CustomerNotificationFeedItem | null => {
  const destination =
    item.destination as keyof typeof customerNotificationRoute;
  if (!(destination in customerNotificationRoute)) {
    return null;
  }
  return {
    ...item,
    customerId,
    destination,
    source: 'domain',
    targetRouteId: customerNotificationRoute[destination],
    targetParams:
      item.resourceId && destination === 'support-ticket'
        ? { ticketId: item.resourceId }
        : item.resourceId && destination === 'calls'
          ? { callId: item.resourceId }
          : {},
  };
};

export function CustomerNotificationCenterScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const accountId = useAuthStore((state) => state.sessionId) ?? 'signed-out';
  const mockMode = mobileRuntimeConfig.providerMode === 'mock';
  const mockQuery = useCustomerNotificationFeedQuery();
  const liveQuery = useAccountNotifications();
  const countQuery = useUnreadAccountNotificationCount();
  const mockRead = useMarkNotificationReadMutation();
  const liveRead = useReadAccountNotification();
  const mockReadAll = useMarkAllNotificationsReadMutation();
  const liveReadAll = useReadAllAccountNotifications();
  const previewMutation = useTriggerLocalNotificationPreviewMutation();
  const items = mockMode
    ? mockQuery.data
    : liveQuery.data?.flatMap((item) => {
        const mapped = toCustomerNotification(item, accountId);
        return mapped ? [mapped] : [];
      });
  const invalidCount =
    liveQuery.data?.length && items ? liveQuery.data.length - items.length : 0;
  const unreadCount = mockMode
    ? (items?.filter((item) => item.readAtIso === null).length ?? 0)
    : (countQuery.data ?? 0);
  const notificationsQuery = {
    data: items,
    error: mockMode ? mockQuery.error : liveQuery.error,
    isError: mockMode ? mockQuery.isError : liveQuery.isError,
    isPending: mockMode ? mockQuery.isPending : liveQuery.isPending,
    refetch: mockMode ? mockQuery.refetch : liveQuery.refetch,
  };

  return (
    <ScrollScreen testID="customer-notifications-screen">
      <BackHeader
        onPress={() => {
          returnToCustomerProfile(router);
        }}
        title="Notifications"
      />
      {mockMode ? (
        <>
          <Banner
            message="Local mock alerts use Expo notification payloads."
            title="Notification routing"
            tone="info"
          />
          <SectionHeader title="Local preview" />
          <View style={styles.languageWrap}>
            {previewNotificationCategories.map((category) => (
              <LanguageChip
                key={category}
                label={`Preview ${resolveNotificationCategoryLabel(category)}`}
                onPress={() => {
                  previewMutation.mutate(category, {
                    onSuccess: () => {
                      haptics.selection();
                    },
                  });
                }}
                selected={false}
                testID={`preview-notification-${category}`}
              />
            ))}
          </View>
        </>
      ) : null}
      {(mockMode ? mockReadAll.isError : liveReadAll.isError) ? (
        <InlineError
          message={
            normalizeApiError(mockMode ? mockReadAll.error : liveReadAll.error)
              .message
          }
        />
      ) : null}
      {invalidCount > 0 ? (
        <InlineError message="Some notifications could not be opened. Please refresh or contact support." />
      ) : null}
      <SectionHeader
        subtitle={`${String(unreadCount)} unread`}
        title="Notification centre"
        actionLabel="Preferences"
        onAction={() => {
          pushRoute(router, appRoutes.customerNotificationPreferences.path);
        }}
      />
      {unreadCount > 0 ? (
        <Button
          title="Mark all read"
          onPress={() => {
            if (mockMode) mockReadAll.mutate();
            else liveReadAll.mutate();
          }}
        />
      ) : null}
      <QueryCardState
        emptyMessage="Your account updates will appear here."
        emptyTitle="No notifications"
        query={notificationsQuery}
      >
        {(items) => (
          <View style={styles.stack}>
            {items.length === 0 ? (
              <EmptyState
                title="No notifications"
                message="Your account updates will appear here."
              />
            ) : null}
            {items.map((item) => (
              <NotificationRow
                item={item}
                key={item.id}
                onPress={() => {
                  const navigate = () => {
                    pushRoute(
                      router,
                      routeWithReturnTo(
                        resolveNotificationTarget(item),
                        appRoutes.customerNotifications.path,
                      ),
                    );
                  };

                  if (item.readAtIso !== null) {
                    navigate();
                    return;
                  }

                  if (mockMode)
                    mockRead.mutate(item.id, { onSettled: navigate });
                  else liveRead.mutate(item.id, { onSettled: navigate });
                }}
              />
            ))}
          </View>
        )}
      </QueryCardState>
      {!mockMode && liveQuery.hasNextPage ? (
        <Button
          loading={liveQuery.isFetchingNextPage}
          title="Load more"
          onPress={() => {
            void liveQuery.fetchNextPage();
          }}
        />
      ) : null}
    </ScrollScreen>
  );
}

export function CustomerNotificationPreferencesScreen() {
  const router = useRouter();
  const { permission, enable } = useDeviceNotificationPermission();
  const mockMode = mobileRuntimeConfig.providerMode === 'mock';
  const mockPreferences = useCustomerNotificationPreferencesQuery();
  const livePreferences = useAccountNotificationPreferences();
  const preferencesQuery = mockMode ? mockPreferences : livePreferences;
  const [draft, setDraft] = useState<NotificationPreferences | null>(null);
  const mockSave = useUpdateNotificationPreferencesMutation();
  const liveSave = useSaveAccountNotificationPreferences();
  const saveMutation = mockMode ? mockSave : liveSave;
  const activeDraft = draft ?? preferencesQuery.data ?? null;

  if (preferencesQuery.isError) {
    return (
      <ScrollScreen testID="customer-notification-preferences-error">
        <BackHeader
          onPress={() => {
            replaceRoute(router, appRoutes.customerNotifications.path);
          }}
          title="Notification preferences"
        />
        <ErrorState
          message={normalizeApiError(preferencesQuery.error).message}
          onRetry={() => {
            void preferencesQuery.refetch();
          }}
          title="Could not load preferences"
        />
      </ScrollScreen>
    );
  }

  if (preferencesQuery.isPending || activeDraft === null) {
    return (
      <ScrollScreen testID="customer-notification-preferences-loading">
        <BackHeader
          onPress={() => {
            replaceRoute(router, appRoutes.customerNotifications.path);
          }}
          title="Notification preferences"
        />
        <Card>
          <Skeleton lines={7} />
        </Card>
      </ScrollScreen>
    );
  }

  return (
    <KeyboardScreen
      bottomAction={
        <Button
          loading={saveMutation.isPending}
          onPress={() => {
            if (mockMode)
              mockSave.mutate(activeDraft, {
                onSuccess: () => {
                  setDraft(null);
                },
              });
            else
              liveSave.mutate(activeDraft, {
                onSuccess: () => {
                  setDraft(null);
                },
              });
          }}
          testID="notification-preferences-save"
          title="Save preferences"
        />
      }
      testID="customer-notification-preferences-screen"
    >
      <BackHeader
        onPress={() => {
          replaceRoute(router, appRoutes.customerNotifications.path);
        }}
        title="Notification preferences"
      />
      <Banner
        message={`System permission is currently ${permission}. Push alerts require device permission as well as the categories selected below.`}
        title="System status"
        tone="info"
      />
      {permission === 'denied' ? (
        <Button
          title="Enable device alerts"
          onPress={() => {
            void enable();
          }}
        />
      ) : null}
      <Card style={styles.cardStack}>
        <Text style={styles.cardTitle}>Categories</Text>
        <SwitchRow
          label="Payments"
          onValueChange={(value) => {
            setDraft(
              (current) =>
                ({
                  ...(current ?? activeDraft),
                  payment: value,
                }) satisfies NotificationPreferences,
            );
          }}
          testID="pref-payment"
          value={activeDraft.payment}
        />
        <SwitchRow
          label="Calls"
          onValueChange={(value) => {
            setDraft(
              (current) =>
                ({
                  ...(current ?? activeDraft),
                  call: value,
                }) satisfies NotificationPreferences,
            );
          }}
          testID="pref-call"
          value={activeDraft.call}
        />
        <SwitchRow
          label="Safety"
          onValueChange={(value) => {
            setDraft(
              (current) =>
                ({
                  ...(current ?? activeDraft),
                  safety: value,
                }) satisfies NotificationPreferences,
            );
          }}
          testID="pref-safety"
          value={activeDraft.safety}
        />
        <SwitchRow
          label="Referrals"
          onValueChange={(value) => {
            setDraft(
              (current) =>
                ({
                  ...(current ?? activeDraft),
                  referral: value,
                }) satisfies NotificationPreferences,
            );
          }}
          testID="pref-referral"
          value={activeDraft.referral}
        />
        <SwitchRow
          label="Support"
          onValueChange={(value) => {
            setDraft(
              (current) =>
                ({
                  ...(current ?? activeDraft),
                  support: value,
                }) satisfies NotificationPreferences,
            );
          }}
          testID="pref-support"
          value={activeDraft.support}
        />
        <SwitchRow
          label="Platform updates"
          onValueChange={(value) => {
            setDraft((current) => ({
              ...(current ?? activeDraft),
              platform: value,
            }));
          }}
          testID="pref-platform"
          value={activeDraft.platform}
        />
        <SwitchRow
          label="Offers"
          onValueChange={(value) => {
            setDraft((current) => ({
              ...(current ?? activeDraft),
              offers: value,
            }));
          }}
          testID="pref-offers"
          value={activeDraft.offers}
        />
      </Card>
      {saveMutation.isError ? (
        <InlineError message={normalizeApiError(saveMutation.error).message} />
      ) : null}
    </KeyboardScreen>
  );
}

export function CustomerPrivacySafetyScreen() {
  const router = useRouter();
  const blockedHostsQuery = useBlockedUsersQuery();
  const reportsQuery = useSafetyReportsQuery();

  return (
    <ScrollScreen testID="customer-privacy-safety-screen">
      <BackHeader
        onPress={() => {
          returnToCustomerProfile(router);
        }}
        title="Privacy & safety"
      />
      <Banner
        message="Blocking applies to your account across devices and prevents future calls. Reports go to the safety team for review."
        title="Safety tools"
        tone="warning"
      />
      <SectionHeader title="Safety history" />
      <View style={styles.stack}>
        <MenuRow
          description="Review currently blocked hosts and unblock them if you want them to return to discovery."
          meta={
            blockedHostsQuery.isError
              ? 'Unavailable'
              : blockedHostsQuery.isPending
                ? 'Loading'
                : `${String(blockedHostsQuery.data?.length ?? 0)}${blockedHostsQuery.hasNextPage ? '+' : ''} blocked`
          }
          onPress={() => {
            pushRoute(
              router,
              routeWithReturnTo(
                appRoutes.customerBlockedUsers.path,
                appRoutes.customerPrivacySafety.path,
              ),
            );
          }}
          title="Blocked hosts"
        />
        <MenuRow
          description="See every submitted customer report and whether it is open, reviewing, resolved, or dismissed."
          meta={
            reportsQuery.isError
              ? 'Unavailable'
              : reportsQuery.isPending
                ? 'Loading'
                : reportsQuery.data
                  ? `${String(reportsQuery.data.pages[0]?.items.length ?? 0)} recent reports`
                  : 'View reports'
          }
          onPress={() => {
            pushRoute(
              router,
              routeWithReturnTo(
                appRoutes.customerReportHistory.path,
                appRoutes.customerPrivacySafety.path,
              ),
            );
          }}
          title="Report history"
        />
        <MenuRow
          description="Read the current community standards that govern conduct and anti-abuse messaging."
          onPress={() => {
            pushRoute(
              router,
              routeWithReturnTo(
                appRoutes.legalCommunityGuidelines.path,
                appRoutes.customerPrivacySafety.path,
              ),
            );
          }}
          title="Community Guidelines"
        />
      </View>
    </ScrollScreen>
  );
}

export function CustomerBlockedUsersScreen() {
  const router = useRouter();
  const haptics = useHaptics();
  const blockedHostsQuery = useBlockedUsersQuery();
  const unblockMutation = useUnblockUserMutation();
  const { gutter } = useResponsiveLayout();
  const insets = useSafeAreaInsets();

  return (
    <Screen
      contentStyle={[{ paddingVertical: 0 }, getLogicalHorizontalPadding(0)]}
    >
      <FlashList
        testID="customer-blocked-hosts-screen"
        data={blockedHostsQuery.data ?? []}
        keyExtractor={(host) => host.userId}
        contentContainerStyle={{
          ...getLogicalHorizontalPadding(gutter),
          paddingTop: ui.spacing[5],
          paddingBottom: ui.spacing[8] + insets.bottom,
        }}
        ItemSeparatorComponent={() => (
          <View style={{ height: ui.spacing[5] }} />
        )}
        ListHeaderComponent={
          <View style={{ paddingBottom: ui.spacing[5] }}>
            <BackHeader
              onPress={() => {
                returnToPrivacySafety(router);
              }}
              title="Blocked hosts"
            />
          </View>
        }
        ListEmptyComponent={
          blockedHostsQuery.isPending ? (
            <Card>
              <Skeleton lines={5} />
            </Card>
          ) : blockedHostsQuery.isError ? (
            <ErrorState
              title="Could not load"
              message={normalizeApiError(blockedHostsQuery.error).message}
              onRetry={() => {
                void blockedHostsQuery.refetch();
              }}
            />
          ) : (
            <EmptyState
              title="No blocked hosts"
              message="Hosts you block will appear here."
            />
          )
        }
        renderItem={({ item: host }) => (
          <Card style={styles.cardStack}>
            <View style={styles.listRowHeader}>
              <View style={styles.flex}>
                <Text style={styles.rowTitle}>{host.displayName}</Text>
                <Text style={styles.helper}>
                  Blocked from discovery and future calls
                </Text>
              </View>
              <Button
                compact
                disabled={unblockMutation.isPending}
                onPress={() => {
                  unblockMutation.mutate(host.userId, {
                    onSuccess: () => {
                      haptics.selection();
                    },
                  });
                }}
                title="Unblock"
                variant="secondary"
              />
            </View>
          </Card>
        )}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (
            blockedHostsQuery.hasNextPage &&
            !blockedHostsQuery.isFetchingNextPage &&
            !blockedHostsQuery.isFetchNextPageError
          )
            void blockedHostsQuery.fetchNextPage({ cancelRefetch: false });
        }}
        ListFooterComponent={
          <View style={{ gap: ui.spacing[5], paddingTop: ui.spacing[5] }}>
            {blockedHostsQuery.isFetchingNextPage ? (
              <Card>
                <Skeleton lines={2} />
              </Card>
            ) : null}
            {blockedHostsQuery.isFetchNextPageError ? (
              <ErrorState
                title="Could not load more blocked hosts"
                message="Your loaded hosts are still available. Please try again."
                onRetry={() => {
                  void blockedHostsQuery.fetchNextPage({
                    cancelRefetch: false,
                  });
                }}
              />
            ) : null}
            {unblockMutation.isError ? (
              <InlineError
                message={normalizeApiError(unblockMutation.error).message}
              />
            ) : null}
          </View>
        }
      />
    </Screen>
  );
}

export function CustomerReportHistoryScreen() {
  const router = useRouter();
  const reportsQuery = useSafetyReportsQuery();
  const reports = reportsQuery.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <ScrollScreen testID="customer-report-history-screen">
      <BackHeader
        onPress={() => {
          returnToPrivacySafety(router);
        }}
        title="Report history"
      />
      {reportsQuery.isPending ? (
        <Card>
          <Skeleton lines={4} />
        </Card>
      ) : null}
      {reportsQuery.isError ? (
        <ErrorState
          title="Could not load reports"
          message="Please try again."
          onRetry={() => void reportsQuery.refetch()}
        />
      ) : null}
      {!reportsQuery.isPending &&
      !reportsQuery.isError &&
      reports.length === 0 ? (
        <EmptyState
          title="No reports yet"
          message="Safety reports you submit will appear here."
        />
      ) : null}
      {reports.length > 0 ? (
        <View style={styles.stack}>
          {reports.map((report) => (
            <Card key={report.id} style={styles.cardStack}>
              <View style={styles.listRowHeader}>
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>
                    {report.category.replace(/_/g, ' ').toLowerCase()}
                  </Text>
                  <Text style={styles.helper}>{report.description}</Text>
                  <Text style={styles.helper}>
                    Submitted {formatCustomerDateTime(report.createdAt)}
                  </Text>
                </View>
                <StatusBadge
                  label={
                    report.status === 'INVESTIGATING'
                      ? 'Reviewing'
                      : report.status.toLowerCase()
                  }
                  tone={
                    report.status === 'RESOLVED'
                      ? 'success'
                      : report.status === 'DISMISSED'
                        ? 'info'
                        : 'warning'
                  }
                />
              </View>
            </Card>
          ))}
        </View>
      ) : null}
      {reportsQuery.hasNextPage ? (
        <Button
          title="Load more reports"
          loading={reportsQuery.isFetchingNextPage}
          onPress={() => void reportsQuery.fetchNextPage()}
        />
      ) : null}
      {reportsQuery.isFetchNextPageError ? (
        <InlineError message="More reports could not be loaded. Try again." />
      ) : null}
    </ScrollScreen>
  );
}

export function CustomerSupportCenterScreen({
  role = 'customer',
}: { role?: 'customer' | 'host' } = {}) {
  const session = useProfileFormSession();
  return (
    <CustomerSupportCenterForm
      key={`${session.userId ?? 'signed-out'}:${session.role ?? 'signed-out'}:${String(session.version)}:${role}`}
      role={role}
      sessionVersion={session.version}
    />
  );
}

function CustomerSupportCenterForm({
  role,
  sessionVersion,
}: {
  role: 'customer' | 'host';
  sessionVersion: number;
}) {
  const supportRoute =
    role === 'host'
      ? appRoutes.hostSupport.path
      : appRoutes.customerSupport.path;
  const ticketRoute =
    role === 'host'
      ? appRoutes.hostSupportTicket.path
      : appRoutes.customerSupportTicket.path;
  const profileRoute =
    role === 'host'
      ? appRoutes.hostProfile.path
      : appRoutes.customerProfile.path;
  const router = useRouter();
  const queryClient = useQueryClient();
  const haptics = useHaptics();
  const customerId =
    useAuthStore((state) => state.sessionId) ??
    (mobileRuntimeConfig.providerMode === 'mock'
      ? mobileDataIds.customerId
      : '');
  const submissionScope = useProfileMutationScope(
    customerId,
    role,
    sessionVersion,
  );
  const params = useLocalSearchParams<{
    callId?: string | string[];
    issue?: string | string[];
    returnTo?: string | string[];
  }>();
  const linkedCallId = readParam(params.callId) ?? null;
  const issue = readParam(params.issue);
  const ticketsQuery = useCustomerSupportTicketsQuery();
  const faqsQuery = useQuery({
    queryKey: ['support', 'faqs', role],
    queryFn: ({ signal }) => getSupportFaqs(signal),
  });
  const draftQuery = useCustomerSupportDraftQuery();
  const initialDraft = useMemo(() => {
    if (draftQuery.data === undefined) return null;
    return prepareLinkedSupportDraft(draftQuery.data, linkedCallId, issue);
  }, [draftQuery.data, issue, linkedCallId]);
  const submitMutation = useMutation({
    retry: false,
    mutationFn: async ({
      draft,
      task,
    }: {
      draft: CustomerSupportDraft;
      task: ProfileMutationTask;
    }) => {
      task.assertCurrent();
      await customerAccountAdapter.saveSupportDraft(task.userId, draft);
      task.assertCurrent();
      const ticket = await customerAccountAdapter.submitSupportTicket(
        task.userId,
        draft,
        task.signal,
      );
      task.assertCurrent();
      return ticket;
    },
    onSuccess: async (ticket, { task }) => {
      task.assertCurrent();
      if (saveTimeoutRef.current !== null) {
        clearTimeout(saveTimeoutRef.current as number);
        saveTimeoutRef.current = null;
      }
      latestDraftRef.current = null;
      setDraft(null);
      try {
        await customerAccountAdapter.saveSupportDraft(
          task.userId,
          defaultCustomerSupportDraft,
        );
      } catch (error) {
        task.assertCurrent();
        setDraftSaveError(normalizeApiError(error).message);
      }
      task.assertCurrent();
      await invalidateCustomerAccountQueries(
        queryClient,
        task.userId,
        ticket.id,
      );
      task.assertCurrent();
      haptics.success();
      replaceRoute(router, {
        params: {
          returnTo: supportRoute,
          ticketId: ticket.id,
        },
        pathname: ticketRoute,
      });
    },
    onError: (error, { task }) => {
      if (task.isCurrent() && !isProfileMutationCancelled(error))
        haptics.reject();
    },
    onSettled: (_data, _error, { task }) => {
      task.finish();
    },
  });
  const [draft, setDraft] = useState<CustomerSupportDraft | null>(null);
  const [draftSaveError, setDraftSaveError] = useState<string | null>(null);
  const saveTimeoutRef = useRef<unknown>(null);
  const latestDraftRef = useRef<CustomerSupportDraft | null>(null);
  const activeDraft = draft ?? initialDraft;

  useEffect(() => {
    latestDraftRef.current = draft;
    if (draft === null) {
      return;
    }

    if (saveTimeoutRef.current !== null) {
      clearTimeout(saveTimeoutRef.current as number);
    }

    saveTimeoutRef.current = setTimeout(() => {
      void customerAccountAdapter
        .saveSupportDraft(customerId, draft)
        .then(() => {
          setDraftSaveError(null);
        })
        .catch((cause: unknown) => {
          setDraftSaveError(normalizeApiError(cause).message);
        });
      saveTimeoutRef.current = null;
    }, 500);

    return () => {
      if (saveTimeoutRef.current !== null) {
        clearTimeout(saveTimeoutRef.current as number);
        saveTimeoutRef.current = null;
      }
    };
  }, [customerId, draft]);

  useEffect(
    () => () => {
      if (latestDraftRef.current !== null) {
        void customerAccountAdapter
          .saveSupportDraft(customerId, latestDraftRef.current)
          .catch(() => undefined);
      }
    },
    [customerId],
  );

  if (customerId === '') {
    return (
      <ScrollScreen testID="customer-support-signed-out">
        <ErrorState
          title="Sign in to contact support"
          message="Your support tickets are available after you sign in."
        />
      </ScrollScreen>
    );
  }

  if (draftQuery.isError) {
    return (
      <ScrollScreen testID="customer-support-error">
        <BackHeader
          onPress={() => {
            returnToRouteOr(router, profileRoute, params.returnTo);
          }}
          title="Support"
        />
        <ErrorState
          message={normalizeApiError(draftQuery.error).message}
          onRetry={() => {
            void draftQuery.refetch();
          }}
          title="Could not load support draft"
        />
      </ScrollScreen>
    );
  }

  if (draftQuery.isPending || activeDraft === null) {
    return (
      <ScrollScreen testID="customer-support-loading">
        <BackHeader
          onPress={() => {
            returnToRouteOr(router, profileRoute, params.returnTo);
          }}
          title="Support"
        />
        <Card>
          <Skeleton lines={9} />
        </Card>
      </ScrollScreen>
    );
  }

  return (
    <KeyboardScreen
      bottomAction={
        <Button
          loading={submitMutation.isPending}
          onPress={() => {
            const task = submissionScope.begin();
            if (task) submitMutation.mutate({ draft: activeDraft, task });
          }}
          testID="support-submit"
          title={submitMutation.isError ? 'Retry submission' : 'Submit ticket'}
        />
      }
      testID="customer-support-screen"
    >
      <BackHeader
        onPress={() => {
          if (linkedCallId !== null && router.canGoBack()) {
            router.back();
            return;
          }
          returnToRouteOr(router, profileRoute, params.returnTo);
        }}
        title="Support"
      />
      <SectionHeader title="FAQs" />
      {faqsQuery.isPending ? (
        <Card>
          <Skeleton lines={4} />
        </Card>
      ) : null}
      {faqsQuery.isError ? (
        <ErrorState
          title="Could not load FAQs"
          message="Try again to load help."
          onRetry={() => {
            void faqsQuery.refetch();
          }}
        />
      ) : null}
      {faqsQuery.data?.map((faq) => (
        <Card key={faq.id}>
          <Text style={styles.cardTitle}>{faq.question}</Text>
          <Text style={styles.helper}>{faq.answer}</Text>
        </Card>
      ))}
      <SectionHeader
        subtitle="Drafts persist locally so temporary submission failures do not lose your work."
        title="New ticket"
      />
      {linkedCallId === null ? null : (
        <Banner
          message={`Linked call: ${linkedCallId}`}
          title="Context attached"
          tone="info"
        />
      )}
      <TextField
        editable={!submitMutation.isPending}
        helperText={`${String(activeDraft.subject.length)}/120 characters`}
        label="Subject"
        maxLength={120}
        onChangeText={(value) => {
          setDraft(
            (current) =>
              ({
                ...(current ?? activeDraft),
                subject: value,
                idempotencyKey: createSupportRequestKey(),
              }) satisfies CustomerSupportDraft,
          );
        }}
        placeholder="Short summary for support"
        testID="support-subject"
        value={activeDraft.subject}
      />
      <Card style={styles.cardStack}>
        <Text style={styles.cardTitle}>Category</Text>
        <View accessibilityRole="radiogroup" style={styles.optionStack}>
          {supportCategoryOptions.map((option) => (
            <RadioCard
              description={
                role === 'host' && option.category === 'payments'
                  ? 'Earnings, bank or UPI verification, and withdrawals.'
                  : option.description
              }
              disabled={submitMutation.isPending}
              key={option.category}
              label={resolveSupportCategoryLabel(option.category)}
              onPress={() => {
                setDraft(
                  (current) =>
                    ({
                      ...(current ?? activeDraft),
                      category: option.category,
                      idempotencyKey: createSupportRequestKey(),
                    }) satisfies CustomerSupportDraft,
                );
              }}
              selected={activeDraft.category === option.category}
              testID={`support-category-${option.category}`}
            />
          ))}
        </View>
      </Card>
      <TextArea
        editable={!submitMutation.isPending}
        helperText={`Explain what happened and when. ${String(activeDraft.body.length)}/4000 characters`}
        label="Details"
        maxLength={4000}
        onChangeText={(value) => {
          setDraft(
            (current) =>
              ({
                ...(current ?? activeDraft),
                body: value,
                idempotencyKey: createSupportRequestKey(),
              }) satisfies CustomerSupportDraft,
          );
        }}
        placeholder="Describe the issue"
        testID="support-body"
        value={activeDraft.body}
      />
      {submitMutation.isError ? (
        <>
          <InlineError
            message={normalizeApiError(submitMutation.error).message}
          />
          <Banner
            message="Your draft is still saved on this device. Review it and retry whenever the issue is recoverable."
            title="Draft retained"
            tone="warning"
          />
        </>
      ) : null}
      {draftSaveError ? (
        <InlineError message={`Draft could not be saved: ${draftSaveError}`} />
      ) : null}
      <SectionHeader title="Existing tickets" />
      <QueryCardState
        emptyMessage="Submitted tickets will appear here after creation."
        emptyTitle="No support tickets"
        query={ticketsQuery}
      >
        {(tickets) =>
          tickets.length === 0 ? (
            <EmptyState
              title="No support tickets"
              message="Submitted tickets will appear here."
            />
          ) : (
            <View style={styles.stack}>
              {tickets.map((ticket) => (
                <GlassSurface
                  contentStyle={styles.glassPressableContent}
                  key={ticket.id}
                  radius={ui.radii.xl}
                  shadow="soft"
                  style={styles.listRowCard}
                  variant="standard"
                >
                  <Pressable
                    accessibilityLabel={`Open support ticket ${ticket.ticketReference}`}
                    accessibilityRole="button"
                    onPress={() => {
                      pushRoute(router, {
                        params: {
                          returnTo: supportRoute,
                          ticketId: ticket.id,
                        },
                        pathname: ticketRoute,
                      });
                    }}
                    style={({ pressed }) => [
                      styles.listRowPressable,
                      pressed ? styles.pressed : null,
                    ]}
                    testID={`support-ticket-${ticket.id}`}
                  >
                    <View style={styles.listRowHeader}>
                      <View style={styles.flex}>
                        <Text style={styles.rowTitle}>{ticket.subject}</Text>
                        <Text style={styles.helper}>
                          {resolveSupportCategoryLabel(ticket.category)} •{' '}
                          {formatCustomerDateTime(ticket.updatedAtIso)}
                        </Text>
                      </View>
                      <StatusBadge
                        label={ticket.status}
                        tone={
                          ticket.status === 'closed' ? 'success' : 'warning'
                        }
                      />
                    </View>
                  </Pressable>
                </GlassSurface>
              ))}
            </View>
          )
        }
      </QueryCardState>
      {ticketsQuery.hasNextPage ? (
        <Button
          title="Load more tickets"
          loading={ticketsQuery.isFetchingNextPage}
          onPress={() => void ticketsQuery.fetchNextPage()}
        />
      ) : null}
      {ticketsQuery.isFetchNextPageError ? (
        <InlineError message="More tickets could not be loaded. Try again." />
      ) : null}
    </KeyboardScreen>
  );
}

export function CustomerSupportTicketDetailScreen({
  role = 'customer',
}: { role?: 'customer' | 'host' } = {}) {
  const supportRoute =
    role === 'host'
      ? appRoutes.hostSupport.path
      : appRoutes.customerSupport.path;
  const router = useRouter();
  const params = useLocalSearchParams<{
    returnTo?: string | string[];
    ticketId?: string | string[];
  }>();
  const ticketId = readParam(params.ticketId) ?? null;
  const ticketQuery = useCustomerSupportTicketQuery(ticketId);

  return (
    <ScrollScreen testID="customer-support-ticket-detail-screen">
      <BackHeader
        onPress={() => {
          returnToRouteOr(router, supportRoute, params.returnTo);
        }}
        title="Support ticket"
      />
      <QueryCardState
        emptyMessage="The selected ticket could not be found."
        emptyTitle="Ticket unavailable"
        query={ticketQuery}
      >
        {(ticket) => (
          <>
            <Card style={styles.cardStack}>
              <View style={styles.listRowHeader}>
                <View style={styles.flex}>
                  <Text style={styles.cardTitle}>{ticket.subject}</Text>
                  <Text style={styles.helper}>{ticket.body}</Text>
                </View>
                <StatusBadge
                  label={ticket.status}
                  tone={ticket.status === 'closed' ? 'success' : 'warning'}
                />
              </View>
              <Text style={styles.helper}>
                Reference: {ticket.ticketReference}
              </Text>
              <Text style={styles.helper}>
                Category: {resolveSupportCategoryLabel(ticket.category)}
              </Text>
              <Text style={styles.helper}>
                Created: {formatCustomerDateTime(ticket.createdAtIso)}
              </Text>
              <Text style={styles.helper}>
                Updated: {formatCustomerDateTime(ticket.updatedAtIso)}
              </Text>
              {ticket.resolution ? (
                <Text style={styles.helper}>
                  Resolution: {ticket.resolution}
                </Text>
              ) : null}
            </Card>
            <Button
              title="Refresh status"
              variant="secondary"
              loading={ticketQuery.isFetching}
              onPress={() => void ticketQuery.refetch()}
            />
            <View style={styles.inlineActionRow}>
              {ticket.linkedCallId === null ? null : (
                <Button
                  icon={LifeBuoy}
                  onPress={() => {
                    pushRoute(router, {
                      params: {
                        callId: ticket.linkedCallId ?? '',
                        returnTo:
                          role === 'host'
                            ? appRoutes.hostSupportTicket.path.replace(
                                '[ticketId]',
                                encodeURIComponent(ticketId ?? ''),
                              )
                            : supportTicketReturnPath(ticketId),
                      },
                      pathname:
                        role === 'host'
                          ? appRoutes.hostCallDetail.path
                          : appRoutes.customerCallDetail.path,
                    });
                  }}
                  title="Open call"
                  variant="secondary"
                />
              )}
            </View>
          </>
        )}
      </QueryCardState>
    </ScrollScreen>
  );
}

const deletionMoney = (paise: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);

export function CustomerDeleteAccountScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const haptics = useHaptics();
  const callerId = useAuthStore((state) => state.sessionId);
  const walletQuery = useWalletQuery();
  const deleteAccountQuery = useDeleteAccountStateQuery(
    callerId ?? mobileDataIds.customerId,
  );
  const requestDeleteMutation = useRequestDeleteAccountMutation(
    callerId ?? mobileDataIds.customerId,
    async () => {
      const cleanup = await Promise.allSettled([
        callerId ? clearCallerSupportDraft(callerId) : Promise.resolve(),
        clearSamvadTokens(),
        clearFirebasePhoneSession(),
      ]);
      if (cleanup.some((result) => result.status === 'rejected')) {
        console.warn(
          'Some local Caller account data could not be cleared after closure.',
        );
      }
      const route = clearNavigationSession();
      try {
        await persistAuthSnapshot(getAuthSnapshot());
      } catch {
        console.warn(
          'Could not persist signed-out state after Caller account closure.',
        );
      }
      queryClient.clear();
      haptics.success();
      replaceRoute(router, route);
    },
  );
  const [confirmVisible, setConfirmVisible] = useState(false);
  const eligibleDeletionState =
    deleteAccountQuery.data &&
    'cashBalancePaise' in deleteAccountQuery.data &&
    deleteAccountQuery.data.status === 'eligible'
      ? deleteAccountQuery.data
      : null;

  return (
    <ScrollScreen testID="customer-delete-account-screen">
      <BackHeader
        onPress={() => {
          returnToCustomerSettings(router);
        }}
        title="Delete account"
      />
      <Banner
        message={
          mobileRuntimeConfig.providerMode === 'mock'
            ? 'Account deletion is irreversible. Support history, legal access, and wallet visibility stay available only until the request is accepted.'
            : 'Account deletion is permanent. Your access ends immediately. Remaining wallet money and promotional credit will be forfeited without a refund. Required financial records are retained.'
        }
        title="Read before continuing"
        tone="warning"
      />
      <QueryCardState
        emptyMessage="Delete-account state is not available."
        emptyTitle="Unavailable"
        query={deleteAccountQuery}
      >
        {(state) => (
          <>
            {state.status === 'pending' ? (
              <Card style={styles.cardStack}>
                <Text style={styles.cardTitle}>Request pending</Text>
                <Text style={styles.helper}>Reference: {state.request.id}</Text>
                <Text style={styles.helper}>
                  Requested:{' '}
                  {formatCustomerDateTime(state.request.requestedAtIso)}
                </Text>
                <Text style={styles.helper}>
                  Wallet and support remain visible until review finishes.
                </Text>
              </Card>
            ) : state.status === 'blocked' ? (
              <Card style={styles.cardStack}>
                <Text style={styles.cardTitle}>Deletion blocked</Text>
                <Text style={styles.helper}>
                  Resolve the following issues before deletion can continue.
                </Text>
                <View style={styles.stack}>
                  {state.reasons.map((reason) => (
                    <Banner
                      key={reason}
                      message={resolveDeleteAccountReasonLabel(
                        reason,
                        walletQuery.data?.balance,
                      )}
                      title={reason}
                      tone="warning"
                    />
                  ))}
                </View>
                {state.reasons.includes('wallet-balance') && (
                  <View style={styles.inlineActionRow}>
                    <Button
                      icon={Wallet}
                      onPress={() => {
                        pushRoute(
                          router,
                          routeWithReturnTo(
                            appRoutes.customerAddMoney.path,
                            appRoutes.customerDeleteAccount.path,
                          ),
                        );
                      }}
                      title="Open add money"
                      variant="secondary"
                    />
                  </View>
                )}
              </Card>
            ) : (
              <Card style={styles.cardStack}>
                <Text style={styles.cardTitle}>Deletion available</Text>
                <Text style={styles.helper}>
                  {mobileRuntimeConfig.providerMode === 'mock'
                    ? 'No unresolved wallet balance is currently preventing a deletion request.'
                    : `Cash: ${deletionMoney(state.cashBalancePaise ?? 0)}. Promotional credit: ${deletionMoney(state.promotionalBalancePaise ?? 0)}. Both amounts will be forfeited without a refund.${(state.pendingCashRestorationPaise ?? 0) > 0 ? ` Pending cash restoration: ${deletionMoney(state.pendingCashRestorationPaise ?? 0)} will also be forfeited.` : ''}${(state.debtBalancePaise ?? 0) > 0 ? ` Chargeback debt of ${deletionMoney(state.debtBalancePaise ?? 0)} remains due after deletion and carries into a new account registered with the same phone number.` : ''}`}
                </Text>
                {mobileRuntimeConfig.providerMode !== 'mock' && (
                  <Text style={styles.helper}>
                    If an unfinished checkout is captured after closure, that
                    payment will also be forfeited and will not restore your
                    wallet.
                  </Text>
                )}
                <Button
                  icon={Trash2}
                  loading={requestDeleteMutation.isPending}
                  onPress={() => {
                    setConfirmVisible(true);
                  }}
                  title={
                    mobileRuntimeConfig.providerMode === 'mock'
                      ? 'Request account deletion'
                      : 'Delete account'
                  }
                  variant="destructive"
                />
              </Card>
            )}
          </>
        )}
      </QueryCardState>
      {requestDeleteMutation.isError ? (
        <InlineError
          message={normalizeApiError(requestDeleteMutation.error).message}
        />
      ) : null}
      <ConfirmationDialog
        confirmLabel={
          mobileRuntimeConfig.providerMode === 'mock'
            ? 'Request deletion'
            : 'Delete permanently'
        }
        destructive
        message={
          mobileRuntimeConfig.providerMode === 'mock'
            ? 'This starts an account-deletion review. Any unresolved wallet value will still block completion.'
            : `Your ${deletionMoney(eligibleDeletionState?.cashBalancePaise ?? 0)} cash and ${deletionMoney(eligibleDeletionState?.promotionalBalancePaise ?? 0)} promotional credit will be forfeited without a refund.${(eligibleDeletionState?.pendingCashRestorationPaise ?? 0) > 0 ? ` Pending cash restoration of ${deletionMoney(eligibleDeletionState?.pendingCashRestorationPaise ?? 0)} is also forfeited.` : ''}${(eligibleDeletionState?.debtBalancePaise ?? 0) > 0 ? ' Chargeback debt remains due after deletion and carries into a new account registered with the same phone number.' : ''} Any later captured checkout payment is also forfeited. Your account and sessions close immediately.`
        }
        onCancel={() => {
          setConfirmVisible(false);
        }}
        onConfirm={() => {
          setConfirmVisible(false);
          const state = deleteAccountQuery.data;
          if (state?.status === 'eligible') {
            requestDeleteMutation.mutate(
              {
                cashPaise: state.cashBalancePaise ?? 0,
                pendingCashRestorationPaise:
                  state.pendingCashRestorationPaise ?? 0,
                promotionalPaise: state.promotionalBalancePaise ?? 0,
              },
              {
                onError: () => {
                  haptics.reject();
                },
              },
            );
          }
        }}
        title={
          mobileRuntimeConfig.providerMode === 'mock'
            ? 'Request account deletion?'
            : 'Delete your Caller account?'
        }
        visible={confirmVisible}
      />
    </ScrollScreen>
  );
}

function LegalDocumentScreen({
  documentKey,
}: {
  documentKey: LegalDocumentKey;
}) {
  const router = useRouter();
  const params = useLocalSearchParams<{
    returnTo?: string | string[];
    revision?: string | string[];
  }>();
  return (
    <LegalDocumentReader
      documentKey={documentKey}
      revision={params.revision}
      styles={styles}
      onBack={() => {
        returnToRouteOr(
          router,
          appRoutes.customerSettings.path,
          params.returnTo,
        );
      }}
    />
  );
}

export const TermsOfServiceScreen = () => (
  <LegalDocumentScreen documentKey="terms" />
);

export const PrivacyPolicyScreen = () => (
  <LegalDocumentScreen documentKey="privacy" />
);

export const CommunityGuidelinesScreen = () => (
  <LegalDocumentScreen documentKey="community-guidelines" />
);

export function NotificationLinkBoundaryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    destination?: string | string[];
    notificationId?: string | string[];
    ticketId?: string | string[];
  }>();
  const destination = readParam(params.destination);
  const notificationId = readParam(params.notificationId);
  const ticketId = readParam(params.ticketId);
  const mockMode = mobileRuntimeConfig.providerMode === 'mock';
  const role = useAuthStore((state) => state.role);
  const liveNotification = useAccountNotification(notificationId ?? null);
  const mockRead = useMarkNotificationReadMutation();
  const liveRead = useReadAccountNotification();
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) {
      return;
    }

    if (
      destination === undefined ||
      (!mockMode && notificationId === undefined)
    ) {
      handledRef.current = true;
      replaceRoute(router, appRoutes.invalidLink.path);
      return;
    }

    const openedNotification = liveNotification.data;
    if (!mockMode && !openedNotification) return;
    const target = mockMode
      ? resolveNotificationLinkTarget({
          destination,
          params: { notificationId, ticketId },
        })
      : openedNotification
        ? role === 'host'
          ? hostNotificationTarget(openedNotification)
          : resolveNotificationLinkTarget({
              destination: openedNotification.destination,
              params: {
                ticketId: openedNotification.resourceId ?? undefined,
                callId: openedNotification.resourceId ?? undefined,
              },
            })
        : null;

    if (target === null) {
      handledRef.current = true;
      replaceRoute(router, appRoutes.invalidLink.path);
      return;
    }

    handledRef.current = true;

    const navigate = () => {
      replaceRoute(router, target);
    };

    if (notificationId === undefined) {
      navigate();
      return;
    }

    if (mockMode) mockRead.mutate(notificationId, { onSettled: navigate });
    else liveRead.mutate(notificationId, { onSettled: navigate });
  }, [
    destination,
    liveNotification.data,
    liveRead,
    mockMode,
    mockRead,
    notificationId,
    role,
    router,
    ticketId,
  ]);

  if (!mockMode && liveNotification.isError) {
    return (
      <ScrollScreen testID="notification-link-error">
        <ErrorState
          title="Could not open notification"
          message="Sign in to the intended account or try again."
          onRetry={() => {
            void liveNotification.refetch();
          }}
        />
      </ScrollScreen>
    );
  }

  if (!mockMode && role === null) {
    return (
      <ScrollScreen testID="notification-link-sign-in">
        <ErrorState
          title="Sign in to view this notification"
          message="Open the notification centre after signing in to the intended account."
          onRetry={() => {
            replaceRoute(router, appRoutes.authLogin.path);
          }}
        />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen testID="notification-link-boundary-screen">
      <Card>
        <Skeleton lines={3} />
      </Card>
    </ScrollScreen>
  );
}

export function SupportTicketLinkBoundaryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ ticketId?: string | string[] }>();
  const ticketId = readParam(params.ticketId);
  const handledRef = useRef(false);

  useEffect(() => {
    if (handledRef.current) {
      return;
    }

    handledRef.current = true;

    if (ticketId === undefined) {
      replaceRoute(router, appRoutes.invalidLink.path);
      return;
    }

    replaceRoute(router, {
      params: { ticketId },
      pathname: appRoutes.customerSupportTicket.path,
    });
  }, [router, ticketId]);

  return (
    <ScrollScreen testID="support-ticket-link-boundary-screen">
      <Card>
        <Skeleton lines={3} />
      </Card>
    </ScrollScreen>
  );
}

const styles = StyleSheet.create({
  avatarPresetButton: {
    alignItems: 'center',
    backgroundColor: ui.glass.surfaceSoft,
    borderColor: ui.glass.border,
    borderRadius: ui.radii.lg,
    borderWidth: 1,
    gap: ui.spacing[1],
    minHeight: 96,
    minWidth: 88,
    padding: ui.spacing[2],
  },
  avatarPresetButtonSelected: {
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: ui.color.brand.primary,
  },
  avatarPresetLabel: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  avatarPresetLabelSelected: {
    color: ui.color.brand.primaryPressed,
    fontFamily: ui.font.bold,
  },
  avatarPresetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[2],
  },
  badgeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[2],
  },
  cardStack: {
    gap: ui.spacing[3],
  },
  cardTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  flex: {
    flex: 1,
  },
  glassPressableContent: {
    padding: 0,
  },
  helper: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  heroCard: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[4],
  },
  heroTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  inlineActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[3],
  },
  languageCard: {
    alignItems: 'center',
    backgroundColor: ui.glass.surface,
    borderColor: ui.color.brand.primary,
    borderRadius: ui.radii.xl,
    borderWidth: 1.5,
    flexBasis: '47.5%',
    flexDirection: 'row',
    gap: ui.spacing[3],
    minHeight: 88,
    overflow: 'hidden',
    paddingHorizontal: ui.spacing[3],
    position: 'relative',
  },
  languageCardCopy: {
    flex: 1,
    gap: ui.spacing[1],
    zIndex: 1,
  },
  languageCardMark: {
    bottom: -18,
    color: ui.color.brand.primarySoft,
    fontFamily: ui.font.bold,
    fontSize: 52,
    lineHeight: 58,
    position: 'absolute',
    right: ui.spacing[2],
  },
  languageCardMarkSelected: {
    color: 'rgba(255, 255, 255, 0.2)',
  },
  languageCardSelected: {
    backgroundColor: ui.color.brand.primary,
  },
  languageCardSubtitle: {
    color: ui.color.text.tertiary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
  },
  languageCardSubtitleSelected: {
    color: ui.color.text.inverse,
    opacity: 0.82,
  },
  languageCardTitle: {
    color: ui.color.brand.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  languageCardTitleSelected: {
    color: ui.color.text.inverse,
  },
  languageChip: {
    backgroundColor: ui.glass.surfaceSoft,
    borderColor: ui.glass.border,
    borderRadius: ui.radii.full,
    borderWidth: 1,
    minHeight: ui.minTouch,
    paddingHorizontal: ui.spacing[4],
    paddingVertical: ui.spacing[2],
  },
  languageChipSelected: {
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: ui.color.brand.primary,
  },
  languageChipText: {
    color: ui.color.text.primary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.label.fontSize,
    lineHeight: ui.type.label.lineHeight,
  },
  languageChipTextSelected: {
    color: ui.color.brand.primaryPressed,
    fontFamily: ui.font.bold,
  },
  languageWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[3],
  },
  languageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[3],
  },
  legalSection: {
    borderTopColor: ui.glass.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: ui.spacing[3],
    paddingTop: ui.spacing[4],
  },
  legalSectionTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: 17,
    lineHeight: 23,
  },
  languageRadio: {
    alignItems: 'center',
    borderColor: ui.color.brand.primary,
    borderRadius: ui.radii.full,
    borderWidth: 2.5,
    height: 32,
    justifyContent: 'center',
    width: 32,
    zIndex: 1,
  },
  languageRadioSelected: {
    backgroundColor: ui.glass.surfaceStrong,
    borderColor: ui.glass.borderStrong,
  },
  languageScreenContent: {
    gap: ui.spacing[5],
  },
  listRowCard: {
    borderRadius: ui.radii.xl,
  },
  listRowPressable: {
    padding: ui.spacing[4],
  },
  listRowHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  menuRow: {
    borderRadius: ui.radii.xxl,
    minHeight: 80,
    overflow: 'hidden',
    position: 'relative',
  },
  menuRowContent: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: ui.spacing[3],
    padding: ui.spacing[4],
  },
  menuRowPressable: {
    flex: 1,
  },
  menuIcon: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 36,
  },
  menuIconDestructive: {
    backgroundColor: ui.color.status.errorSoft,
    borderRadius: ui.radii.full,
    height: 36,
  },
  metaText: {
    color: ui.color.text.tertiary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
    textTransform: 'capitalize',
  },
  optionStack: {
    gap: ui.spacing[3],
  },
  plainIconButton: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    borderRadius: ui.radii.full,
    borderWidth: 0,
    justifyContent: 'center',
    minHeight: ui.minTouch,
    minWidth: ui.minTouch,
  },
  pressed: {
    opacity: ui.opacity.pressed,
    transform: [{ scale: 0.98 }],
  },
  profileAvatar: {
    alignItems: 'center',
    borderRadius: ui.radii.full,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  profileAvatarImage: {
    height: '100%',
    width: '100%',
  },
  profileAvatarText: {
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  profileDetailLine: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
    justifyContent: 'space-between',
  },
  profileDetailValue: {
    color: ui.color.text.primary,
    flex: 1,
    fontFamily: ui.font.semibold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
    textAlign: 'right',
    textTransform: 'capitalize',
  },
  profileHeroActions: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  profileHeroButton: {
    flex: 1,
  },
  profileHeroCard: {
    alignItems: 'center',
    gap: ui.spacing[4],
    paddingVertical: ui.spacing[6],
  },
  profileHeroCopy: {
    alignItems: 'center',
    gap: ui.spacing[1],
  },
  profileHeroMeta: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
    textAlign: 'center',
  },
  profileHeroName: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
    textAlign: 'center',
  },
  profileOverviewHero: {
    padding: ui.spacing[5],
  },
  profileOverviewHeroCopy: {
    flex: 1,
    gap: ui.spacing[2],
    minWidth: 0,
  },
  profileOverviewHeroTop: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: ui.spacing[4],
  },
  profileOverviewEditButton: {
    alignItems: 'center',
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    borderRadius: ui.radii.full,
    borderWidth: 0,
    height: ui.minTouch,
    justifyContent: 'center',
    width: ui.minTouch,
  },
  profileOverviewNameRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[2],
    minWidth: 0,
  },
  profileOverviewLanguagePill: {
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: 'rgba(201,54,116,0.22)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    paddingHorizontal: ui.spacing[3],
    paddingVertical: ui.spacing[1],
  },
  profileOverviewLanguageRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: ui.spacing[2],
  },
  profileOverviewLanguageText: {
    color: ui.color.brand.primaryPressed,
    fontFamily: ui.font.semibold,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  profileOverviewMeta: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  profileOverviewName: {
    color: ui.color.text.primary,
    flexShrink: 1,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  profileOverviewSpotlight: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  profileOverviewSpotlightBody: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  profileOverviewSpotlightIcon: {
    alignItems: 'center',
    backgroundColor: ui.color.brand.primarySoft,
    borderColor: 'rgba(201,54,116,0.22)',
    borderRadius: ui.radii.full,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  profileOverviewSpotlightTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  profileOverviewStatLabel: {
    color: ui.color.text.secondary,
    fontFamily: ui.font.medium,
    fontSize: ui.type.caption.fontSize,
    lineHeight: ui.type.caption.lineHeight,
  },
  profileOverviewStatRow: {
    flexDirection: 'row',
    gap: ui.spacing[3],
  },
  profileOverviewStatTile: {
    backgroundColor: 'rgba(255,255,255,0.34)',
    borderColor: 'rgba(255,255,255,0.58)',
    borderRadius: ui.radii.xl,
    borderWidth: 1,
    flex: 1,
    gap: ui.spacing[2],
    minWidth: 0,
    padding: ui.spacing[4],
  },
  profileOverviewStatValue: {
    color: ui.color.text.primary,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
    textTransform: 'capitalize',
  },
  profileMenuMeta: {
    color: ui.color.brand.primary,
    fontFamily: ui.font.semibold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
    textTransform: 'capitalize',
  },
  profileMenuStack: {
    gap: ui.spacing[4],
  },
  profileScreenContent: {
    flexGrow: 1,
    gap: ui.spacing[4],
  },
  profileScreenTitle: {
    color: ui.color.text.primary,
    flex: 1,
    fontFamily: ui.font.bold,
    fontSize: ui.type.title.fontSize,
    lineHeight: ui.type.title.lineHeight,
  },
  profileTopBar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[2],
  },
  rowTitleDanger: {
    color: ui.color.status.error,
  },
  rowTitle: {
    color: ui.color.text.primary,
    fontFamily: ui.font.semibold,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  safeFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[2],
    justifyContent: 'center',
    marginTop: 'auto',
    paddingTop: ui.spacing[8],
  },
  safeFooterText: {
    color: ui.color.status.success,
    fontFamily: ui.font.medium,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
  },
  settingsFooter: {
    gap: ui.spacing[2],
    marginTop: 'auto',
  },
  settingsHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: ui.spacing[2],
    minHeight: 56,
  },
  settingsScreenContent: {
    flexGrow: 1,
    gap: ui.spacing[4],
  },
  stack: {
    gap: ui.spacing[4],
  },
  trailingColumn: {
    alignItems: 'flex-end',
    gap: ui.spacing[2],
  },
  versionText: {
    color: ui.color.text.primary,
    fontFamily: ui.font.regular,
    fontSize: ui.type.body.fontSize,
    lineHeight: ui.type.body.lineHeight,
    textAlign: 'center',
  },
  walletPill: {
    alignItems: 'center',
    ...ui.shadow.button,
    backgroundColor: 'rgba(62,111,217,0.58)',
    borderColor: ui.glass.borderStrong,
    borderWidth: 1,
    borderRadius: 26,
    flexDirection: 'row',
    gap: 7,
    minHeight: 48,
    paddingLeft: 13,
    paddingRight: 6,
  },
  walletPillAdd: {
    alignItems: 'center',
    backgroundColor: ui.glass.surfaceStrong,
    borderColor: ui.glass.borderStrong,
    borderWidth: 1,
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  walletPillText: {
    color: ui.color.text.inverse,
    fontFamily: ui.font.bold,
    fontSize: 16,
    lineHeight: 20,
  },
});
