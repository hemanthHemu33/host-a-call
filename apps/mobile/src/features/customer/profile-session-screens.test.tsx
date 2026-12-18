import React, { act, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
} from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import type * as Runtime from '@/config/runtime';
import * as Session from '@/features/auth/samvad-session.storage';

const mocks = vi.hoisted(() => ({
  auth: { sessionId: 'caller-a', role: 'customer' },
  customer: {
    id: 'caller-a',
    displayName: 'Caller A',
    gender: 'man',
    dateOfBirthIso: '2000-01-01',
    profileImageUri: 'asset://connecto/customer-avatar/male/01',
    preferredLanguages: ['English', 'Hindi'],
  },
  runtime: { providerMode: 'staging' },
  updateCaller: vi.fn(),
  updateHost: vi.fn(),
  saveUpi: vi.fn(),
  hostProfile: vi.fn(),
  payoutMethods: vi.fn(),
  invalidateAccounts: vi.fn(),
  replace: vi.fn(),
  mockSave: vi.fn(),
  primary: vi.fn(),
  addBank: vi.fn(),
  removeBank: vi.fn(),
  verifyBank: vi.fn(),
  refreshBank: vi.fn(),
  verifyUpi: vi.fn(),
  refreshUpi: vi.fn(),
  blur: null as (() => void) | null,
  supportDraft: {
    attachments: [],
    body: 'Private support details for the original account.',
    category: 'technical' as const,
    idempotencyKey: 'stable-support-draft',
    linkedCallId: null,
    subject: 'Original support subject',
  },
  supportSuccess: vi.fn(),
  supportReject: vi.fn(),
}));
vi.mock('react-native', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  Alert: { alert: vi.fn() },
}));
vi.mock('expo-router', () => ({
  useRouter: () => ({ replace: mocks.replace, push: vi.fn(), back: vi.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: (effect: () => (() => void) | undefined) => {
    React.useEffect(() => {
      const release = effect();
      mocks.blur = release ?? null;
      return release;
    }, [effect]);
  },
}));
vi.mock('expo-constants', () => ({
  default: { expoConfig: { version: '0.1.0' } },
}));
vi.mock('@/config/runtime', async (original) => {
  const actual = await original<typeof Runtime>();
  Object.assign(mocks.runtime, actual.mobileRuntimeConfig, {
    providerMode: 'staging',
  });
  return { ...actual, mobileRuntimeConfig: mocks.runtime };
});
vi.mock('@/store/auth.store', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useAuthStore: Object.assign(
    (select: (state: typeof mocks.auth) => unknown) => select(mocks.auth),
    { getState: () => mocks.auth },
  ),
  getAuthSnapshot: () => mocks.auth,
}));
vi.mock('@/features/customer/customer-account.hooks', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useCustomerProfileSettingsQuery: () => ({
    data: mocks.customer,
    isPending: false,
    isError: false,
  }),
  invalidateCustomerAccountQueries: mocks.invalidateAccounts,
  useCustomerSupportDraftQuery: () => ({
    data: mocks.supportDraft,
    isPending: false,
    isError: false,
  }),
  useCustomerSupportTicketsQuery: () => ({
    data: [],
    isPending: false,
    isError: false,
  }),
}));
vi.mock('./support.api', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getSupportFaqs: () => Promise.resolve([]),
}));
vi.mock('@/features/auth/samvad-auth.api', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  updateSamvadCallerProfile: mocks.updateCaller,
  updateSamvadHostProfile: mocks.updateHost,
  saveSamvadHostPendingUpi: mocks.saveUpi,
  getSamvadHostProfile: mocks.hostProfile,
  getSamvadHostPayoutMethods: mocks.payoutMethods,
  setSamvadHostPrimaryBank: mocks.primary,
  addSamvadHostPendingBank: mocks.addBank,
  removeSamvadHostUnverifiedBank: mocks.removeBank,
  verifySamvadHostBank: mocks.verifyBank,
  refreshSamvadHostBankVerification: mocks.refreshBank,
  verifySamvadHostUpi: mocks.verifyUpi,
  refreshSamvadHostUpiVerification: mocks.refreshUpi,
}));
vi.mock('@/features/safety/safety.api', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  getSafetyReports: () => Promise.resolve({ items: [], nextCursor: null }),
}));
vi.mock('@/features/auth/auth.adapters', () => ({
  logoutCurrentSamvadSession: vi.fn(),
}));
vi.mock('@/features/auth/firebase-phone-auth', () => ({
  clearFirebasePhoneSession: vi.fn(),
}));
vi.mock('@/features/notifications/HostNotificationScreens', () => ({
  hostNotificationTarget: vi.fn(),
}));
vi.mock('@/features/legal/LegalDocumentReader', () => ({
  LegalDocumentReader: () => null,
}));
vi.mock('@/features/finance/HostWithdrawalReviewSheet', () => ({
  HostWithdrawalReviewSheet: () => null,
}));
vi.mock('@/services/adapters', () => ({
  frontendServices: { customer: { updateProfile: mocks.mockSave } },
}));
vi.mock('@shopify/flash-list', () => ({ FlashList: View }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({
    selection: vi.fn(),
    success: mocks.supportSuccess,
    reject: mocks.supportReject,
  }),
  useMotion: () => ({}),
}));
vi.mock('lucide-react-native', () => {
  const Icon = () => null;
  return {
    ArrowLeft: Icon,
    Bell: Icon,
    Check: Icon,
    ChevronRight: Icon,
    Clock3: Icon,
    Edit3: Icon,
    FileQuestion: Icon,
    FileText: Icon,
    Gift: Icon,
    Languages: Icon,
    LifeBuoy: Icon,
    LogOut: Icon,
    Mail: Icon,
    MonitorSmartphone: Icon,
    Settings: Icon,
    Share2: Icon,
    Shield: Icon,
    ShieldCheck: Icon,
    Sparkles: Icon,
    Trash2: Icon,
    Wallet: Icon,
    IndianRupee: Icon,
    Landmark: Icon,
    MapPin: Icon,
    Calendar: Icon,
    Plus: Icon,
    Phone: Icon,
    PhoneIncoming: Icon,
    RefreshCw: Icon,
    Smartphone: Icon,
    Star: Icon,
    UserRound: Icon,
  };
});
vi.mock('@/components/layout', () => {
  const Layout = ({
    children,
    bottomAction,
    testID,
  }: {
    children: React.ReactNode;
    bottomAction?: React.ReactNode;
    testID?: string;
  }) => (
    <View testID={testID}>
      {children}
      {bottomAction}
    </View>
  );
  return {
    KeyboardScreen: Layout,
    Screen: Layout,
    ScrollScreen: Layout,
    useResponsiveLayout: () => ({ readableContentWidth: 380 }),
  };
});
vi.mock('@/components/ui/controls', () => ({
  Button: ({
    title,
    onPress,
    disabled,
    loading,
    testID,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
    loading?: boolean;
    testID?: string;
  }) => (
    <Pressable
      accessibilityRole="button"
      testID={testID ?? title}
      disabled={disabled || loading}
      onPress={onPress}
    >
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/fields', () => ({
  TextField: ({
    label,
    testID,
    value,
    onChangeText,
  }: {
    label: string;
    testID?: string;
    value: string;
    onChangeText: (value: string) => void;
  }) => (
    <TextInput
      accessibilityLabel={label}
      testID={testID ?? label}
      value={value}
      onChangeText={onChangeText}
    />
  ),
  TextArea: View,
  RadioCard: View,
  SwitchRow: View,
}));
vi.mock('@/components/ui/navigation', () => {
  const Heading = ({ title }: { title: string }) => <Text>{title}</Text>;
  return {
    BackHeader: Heading,
    AppHeader: Heading,
    SectionHeader: Heading,
    WalletHeader: Heading,
  };
});
vi.mock('@/components/ui/surfaces', () => {
  const Message = ({ title, message }: { title: string; message?: string }) => (
    <View>
      <Text>{title}</Text>
      <Text>{message}</Text>
    </View>
  );
  return {
    Avatar: View,
    Card: View,
    EmptyState: Message,
    ErrorState: Message,
    GlassSurface: View,
    Skeleton: View,
    StatusBadge: View,
    HostCard: View,
    ListRow: View,
    MetricCard: View,
    RankBadge: View,
    TransactionRow: View,
    WalletCard: View,
  };
});
vi.mock('@/components/ui/feedback', () => ({
  Banner: ({ title, message }: { title: string; message: string }) => (
    <View>
      <Text>{title}</Text>
      <Text>{message}</Text>
    </View>
  ),
  InlineError: ({ message }: { message: string }) => <Text>{message}</Text>,
  ConfirmationDialog: () => null,
}));

import {
  CustomerLanguageSettingsScreen,
  CustomerProfileEditScreen,
  CustomerSupportCenterScreen,
} from './CustomerAccountScreens';
import { customerAccountAdapter } from './customer-account.adapters';
import type { CustomerSupportTicket } from './customer-account.models';
import {
  HostProfileEditScreen,
  HostProfileScreen,
  HostBankAccountAddScreen,
} from '@/features/data/MobileDataScreens';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const hostResponse = (id = 'host-a') => ({
  user: { id, role: 'HOST' },
  profile: {
    displayName: id === 'host-a' ? 'Host A' : 'Host B',
    avatarUrl: 'asset://connecto/customer-avatar/female/01',
    languages: ['English', 'Telugu'],
    categories: ['Conversation'],
    stateCity: 'Pune',
    payoutUpiId: '',
    bio: '',
    payoutUpiStatus: 'NOT_SET',
    status: 'APPROVED',
    currentLevel: 'STARTER',
    rating: null,
    ratingCount: 0,
    joinedAt: '2026-01-01T00:00:00Z',
    voiceRatePerMinInr: 5,
    videoRatePerMinInr: 10,
  },
});

describe('profile drafts and live save session ownership', () => {
  let view: Awaited<ReturnType<typeof render>> | undefined;
  let client: QueryClient;
  let redraw: () => void;
  let tokenSequence = 0;
  async function signIn(id: string, role = 'customer') {
    mocks.auth.sessionId = id;
    mocks.auth.role = role;
    await Session.saveSamvadTokens({
      accessToken: `access-${id}-${String(++tokenSequence)}`,
      refreshToken: `refresh-${id}-${String(tokenSequence)}`,
      tokenType: 'Bearer',
    });
  }
  async function show(Component: React.ComponentType) {
    function Harness() {
      const [, setRender] = useState(0);
      redraw = () => {
        setRender((value) => value + 1);
      };
      return <Component />;
    }
    view = await render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    );
  }
  async function switchCaller() {
    await signIn('caller-b');
    mocks.customer = {
      ...mocks.customer,
      id: 'caller-b',
      displayName: 'Caller B',
      preferredLanguages: ['Telugu'],
      profileImageUri: 'asset://connecto/customer-avatar/male/02',
    };
    act(() => {
      redraw();
    });
  }
  beforeEach(async () => {
    notifyManager.setScheduler((callback) => {
      act(() => {
        callback();
      });
    });
    vi.restoreAllMocks();
    vi.mocked(Alert.alert).mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.reject(
          new Error('Unexpected transport in a profile screen fixture.'),
        ),
      ),
    );
    mocks.runtime.providerMode = 'staging';
    mocks.customer = {
      id: 'caller-a',
      displayName: 'Caller A',
      gender: 'man',
      dateOfBirthIso: '2000-01-01',
      profileImageUri: 'asset://connecto/customer-avatar/male/01',
      preferredLanguages: ['English', 'Hindi'],
    };
    mocks.replace.mockReset();
    mocks.supportSuccess.mockReset();
    mocks.supportReject.mockReset();
    mocks.supportDraft = {
      attachments: [],
      body: 'Private support details for the original account.',
      category: 'technical',
      idempotencyKey: 'stable-support-draft',
      linkedCallId: null,
      subject: 'Original support subject',
    };
    mocks.invalidateAccounts.mockReset().mockResolvedValue(undefined);
    mocks.updateCaller.mockReset().mockImplementation(() =>
      Promise.resolve({
        user: { id: mocks.auth.sessionId },
        profile: {},
      }),
    );
    mocks.hostProfile
      .mockReset()
      .mockImplementation(() =>
        Promise.resolve(hostResponse(mocks.auth.sessionId)),
      );
    mocks.updateHost.mockReset().mockResolvedValue(hostResponse());
    mocks.saveUpi.mockReset().mockResolvedValue({ saved: true });
    mocks.primary
      .mockReset()
      .mockResolvedValue({ banks: [], upiId: '', upiStatus: 'NOT_SET' });
    mocks.addBank.mockReset().mockResolvedValue({
      banks: [],
      createdBankId: 'saved-bank',
      upiId: '',
      upiStatus: 'NOT_SET',
    });
    mocks.removeBank
      .mockReset()
      .mockResolvedValue({ banks: [], upiId: '', upiStatus: 'NOT_SET' });
    for (const api of [
      mocks.verifyBank,
      mocks.refreshBank,
      mocks.verifyUpi,
      mocks.refreshUpi,
    ]) {
      api.mockReset().mockResolvedValue({ status: 'PENDING_VERIFICATION' });
    }
    mocks.blur = null;
    mocks.payoutMethods
      .mockReset()
      .mockResolvedValue({ banks: [], upiId: '', upiStatus: 'NOT_SET' });
    mocks.mockSave.mockReset().mockResolvedValue(mocks.customer);
    await Session.clearSamvadTokens();
    await signIn('caller-a');
    client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 0 },
        mutations: { retry: false },
      },
    });
  });
  afterEach(async () => {
    await view?.unmount();
    view = undefined;
    client.clear();
    notifyManager.setScheduler((callback) => {
      setTimeout(callback, 0);
    });
    await Session.clearSamvadTokens();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const bank = (id = 'bank-a') => ({
    id,
    bankName: id === 'bank-a' ? 'A Bank' : 'B Bank',
    holderName: 'Synthetic Host',
    ifsc: 'TEST0001234',
    accountNumberLast4: '9012',
    primary: false,
    status: 'PENDING_VERIFICATION',
    verificationSubmitted: false,
  });
  async function showHostPayouts(Component = HostProfileScreen) {
    await signIn('host-a', 'host');
    mocks.payoutMethods.mockImplementation((token: string) =>
      Promise.resolve({
        banks: [bank(token.includes('host-a') ? 'bank-a' : 'bank-b')],
        upiId: '',
        upiStatus: 'NOT_SET',
      }),
    );
    await show(Component);
    await waitFor(() => {
      expect(client.isFetching()).toBe(0);
    });
  }
  function fillBank() {
    void fireEvent.changeText(
      screen.getByTestId('host-bank-holder-name'),
      'Synthetic Host',
    );
    void fireEvent.changeText(
      screen.getByTestId('host-bank-name'),
      'Test Bank',
    );
    void fireEvent.changeText(
      screen.getByTestId('host-bank-account-number'),
      '123456789012',
    );
    void fireEvent.changeText(
      screen.getByTestId('host-bank-ifsc'),
      'TEST0001234',
    );
  }
  async function pressAction(id: string) {
    await act(async () => {
      void fireEvent.press(screen.getByTestId(id));
      await new Promise<void>((done) => {
        setTimeout(done, 0);
      });
    });
  }
  async function switchHost(id = 'host-b') {
    await act(async () => {
      await signIn(id, 'host');
    });
    act(() => {
      redraw();
    });
    await waitFor(() => {
      expect(client.isFetching()).toBe(0);
    });
  }

  it('clears the full bank draft when switching accounts in the existing Add bank screen', async () => {
    await showHostPayouts(HostBankAccountAddScreen);
    fillBank();
    await switchHost();
    expect(screen.getByTestId('host-bank-account-number').props.value).toBe('');
    expect(screen.getByTestId('host-bank-holder-name').props.value).toBe('');
  });

  it('clears a Host verification number and selection on account replacement', async () => {
    await showHostPayouts();
    void fireEvent.press(screen.getByTestId('Verify bank'));
    void fireEvent.changeText(
      screen.getByTestId('host-verify-bank-number'),
      '123456789012',
    );
    await switchHost();
    expect(screen.queryByTestId('host-verify-bank-number')).toBeNull();
  });

  it('does not submit an old bank-removal confirmation for the replacement Host', async () => {
    await showHostPayouts();
    const alert = vi.spyOn(Alert, 'alert');
    void fireEvent.press(screen.getByTestId('Remove'));
    const confirm = alert.mock.calls[0]?.[2]?.find(
      (item) => item.text === 'Remove',
    )?.onPress;
    expect(confirm).toBeTypeOf('function');
    await switchHost();
    act(() => {
      confirm?.();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.removeBank).not.toHaveBeenCalled();
  });

  it('submits a bank-removal confirmation only once', async () => {
    await showHostPayouts();
    const pending = deferred<{
      banks: never[];
      upiId: string;
      upiStatus: string;
    }>();
    mocks.removeBank.mockImplementation(() => pending.promise);
    const alert = vi.spyOn(Alert, 'alert');
    void fireEvent.press(screen.getByTestId('Remove'));
    const confirm = alert.mock.calls[0]?.[2]?.find(
      (item) => item.text === 'Remove',
    )?.onPress;
    act(() => {
      confirm?.();
      confirm?.();
    });
    await waitFor(() => {
      expect(mocks.removeBank).toHaveBeenCalledTimes(1);
    });
    await act(async () => {
      pending.resolve({ banks: [], upiId: '', upiStatus: 'NOT_SET' });
      await Promise.resolve();
    });
  });

  it('does not fetch Host payout methods for a Caller role', async () => {
    await show(HostProfileScreen);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.payoutMethods).not.toHaveBeenCalled();
  });

  it('does not recapture replacement credentials when refetching the old payout query', async () => {
    await showHostPayouts();
    mocks.payoutMethods.mockClear();
    await Session.saveSamvadTokens({
      accessToken: 'access-host-b-handoff',
      refreshToken: 'refresh-host-b-handoff',
      tokenType: 'Bearer',
    });
    act(() => {
      redraw();
    });
    await act(async () => {
      await client.invalidateQueries({
        queryKey: ['host', 'host-a', 'payout-accounts'],
      });
    });
    expect(mocks.payoutMethods).not.toHaveBeenCalled();
  });

  it('does not navigate a replacement account after Add bank waits for invalidation', async () => {
    await showHostPayouts(HostBankAccountAddScreen);
    fillBank();
    const release = deferred<undefined>();
    const invalidate = vi
      .spyOn(client, 'invalidateQueries')
      .mockImplementation(() => release.promise);
    await pressAction('host-bank-account-save');
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalled();
    });
    await switchHost();
    await act(async () => {
      release.resolve(undefined);
      await Promise.resolve();
    });
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('resumes an acknowledged bank save after primary failure without creating another bank', async () => {
    await showHostPayouts(HostBankAccountAddScreen);
    fillBank();
    void fireEvent.press(screen.getByTestId('host-bank-make-primary'));
    mocks.primary.mockRejectedValueOnce(new Error('Synthetic primary failure'));
    await pressAction('host-bank-account-save');
    await waitFor(() => {
      expect(mocks.primary).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId('host-bank-account-save').props.disabled).toBe(
        false,
      );
    });
    await pressAction('host-bank-account-save');
    await waitFor(() => {
      expect(mocks.primary).toHaveBeenCalledTimes(2);
    });
    expect(mocks.addBank).toHaveBeenCalledTimes(1);
  });

  it.each(['cancel', 'dismiss'])(
    'does not submit a closed removal confirmation after %s',
    async (mode) => {
      await showHostPayouts();
      const alert = vi.spyOn(Alert, 'alert');
      await pressAction('Remove');
      const call = alert.mock.calls[0];
      const confirm = call?.[2]?.find(
        (item) => item.text === 'Remove',
      )?.onPress;
      act(() => {
        if (mode === 'cancel')
          call?.[2]?.find((item) => item.text === 'Cancel')?.onPress?.();
        else call?.[3]?.onDismiss?.();
        confirm?.();
      });
      expect(mocks.removeBank).not.toHaveBeenCalled();
      await pressAction('Remove');
      act(() => {
        alert.mock.calls[1]?.[2]
          ?.find((item) => item.text === 'Remove')
          ?.onPress?.();
      });
      await waitFor(() => {
        expect(mocks.removeBank).toHaveBeenCalledTimes(1);
      });
    },
  );

  it.each([
    'bank-verify',
    'bank-refresh',
    'primary',
    'upi-verify',
    'upi-refresh',
  ] as const)(
    'cancels %s and its late effects when the Host account changes',
    async (kind) => {
      await signIn('host-a', 'host');
      const isUpi = kind.startsWith('upi-');
      mocks.hostProfile.mockImplementation(() =>
        Promise.resolve({
          ...hostResponse(mocks.auth.sessionId),
          profile: {
            ...hostResponse(mocks.auth.sessionId).profile,
            payoutUpiId: isUpi ? 'synthetic@bank' : '',
            payoutUpiStatus: isUpi ? 'PENDING_VERIFICATION' : 'NOT_SET',
          },
        }),
      );
      mocks.payoutMethods.mockImplementation((token: string) =>
        Promise.resolve({
          banks: isUpi
            ? []
            : [bank(token.includes('host-a') ? 'bank-a' : 'bank-b')],
          upiId: isUpi ? 'synthetic@bank' : '',
          upiStatus: isUpi ? 'PENDING_VERIFICATION' : 'NOT_SET',
          upiVerificationSubmitted: false,
        }),
      );
      const api =
        kind === 'bank-verify'
          ? mocks.verifyBank
          : kind === 'bank-refresh'
            ? mocks.refreshBank
            : kind === 'primary'
              ? mocks.primary
              : kind === 'upi-verify'
                ? mocks.verifyUpi
                : mocks.refreshUpi;
      const pending = deferred<unknown>();
      api.mockImplementation(() => pending.promise);
      await show(HostProfileScreen);
      await waitFor(() => {
        expect(client.isFetching()).toBe(0);
      });
      if (kind === 'bank-verify') {
        await pressAction('Verify bank');
        void fireEvent.changeText(
          screen.getByTestId('host-verify-bank-number'),
          '123456789012',
        );
        await pressAction('Submit bank verification');
      } else
        await pressAction(
          kind === 'primary'
            ? 'host-payout-primary-bank-a'
            : kind === 'upi-verify'
              ? 'Verify UPI ID'
              : 'Check status',
        );
      await waitFor(() => {
        expect(api).toHaveBeenCalledTimes(1);
      });
      const signal: unknown =
        api.mock.calls[0]?.[kind === 'bank-verify' ? 3 : isUpi ? 1 : 2];
      expect(signal).toBeInstanceOf(AbortSignal);
      await switchHost();
      if (signal instanceof AbortSignal) expect(signal.aborted).toBe(true);
      const invalidate = vi.spyOn(client, 'invalidateQueries');
      await act(async () => {
        pending.resolve(
          kind === 'primary'
            ? { banks: [], upiId: '', upiStatus: 'NOT_SET' }
            : { status: 'PENDING_VERIFICATION' },
        );
        await Promise.resolve();
      });
      expect(invalidate).not.toHaveBeenCalled();
      expect(
        JSON.stringify(
          client
            .getMutationCache()
            .getAll()
            .map((item) => item.state.variables),
        ),
      ).not.toContain('123456789012');
    },
  );

  it('keeps an acknowledged bank identity when the user edits a partial-save draft', async () => {
    await showHostPayouts(HostBankAccountAddScreen);
    fillBank();
    void fireEvent.press(screen.getByTestId('host-bank-make-primary'));
    mocks.primary.mockRejectedValueOnce(new Error('Synthetic primary failure'));
    await pressAction('host-bank-account-save');
    await waitFor(() => {
      expect(mocks.primary).toHaveBeenCalledTimes(1);
    });
    void fireEvent.changeText(
      screen.getByTestId('host-bank-holder-name'),
      'Changed Host',
    );
    await pressAction('host-bank-account-save');
    await screen.findByText(
      'This bank account was saved. Return to Profile to change its details.',
    );
    expect(mocks.addBank).toHaveBeenCalledTimes(1);
    expect(mocks.primary).toHaveBeenCalledTimes(1);
  });

  it('replaces Caller A name/avatar drafts with Caller B data on an account switch', async () => {
    await show(CustomerProfileEditScreen);
    void fireEvent.changeText(
      screen.getByTestId('profile-display-name'),
      'Private Caller A draft',
    );
    void fireEvent.press(screen.getByTestId('profile-avatar-male-03'));
    await switchCaller();
    expect(screen.getByTestId('profile-display-name').props.value).toBe(
      'Caller B',
    );
    expect(
      screen.getByTestId('profile-avatar-male-02').props.accessibilityState,
    ).toMatchObject({ selected: true });
  });
  it('replaces Caller A language selection with Caller B primary language', async () => {
    await show(CustomerLanguageSettingsScreen);
    void fireEvent.press(screen.getByTestId('primary-language-Hindi'));
    await switchCaller();
    expect(
      screen.getByTestId('primary-language-Telugu').props.accessibilityState,
    ).toMatchObject({ checked: true });
  });
  it('requires an explicit language selection when the database has no primary language', async () => {
    mocks.customer.preferredLanguages = [];
    await show(CustomerLanguageSettingsScreen);
    expect(
      screen.getByTestId('primary-language-Telugu').props.accessibilityState,
    ).toMatchObject({ checked: false });
    expect(screen.getByTestId('language-save').props.disabled).toBe(true);
    void fireEvent.press(screen.getByTestId('primary-language-Telugu'));
    expect(screen.getByTestId('language-save').props.disabled).toBe(false);
  });
  it.each([
    ['profile', CustomerProfileEditScreen],
    ['language', CustomerLanguageSettingsScreen],
  ] as const)(
    'does not navigate or invalidate a new account after a late Caller save callback: %s',
    async (_name, Component) => {
      await show(Component);
      if (Component === CustomerProfileEditScreen)
        void fireEvent.changeText(
          screen.getByTestId('profile-display-name'),
          'Changed caller',
        );
      else void fireEvent.press(screen.getByTestId('primary-language-Hindi'));
      const invalidation = deferred<undefined>();
      const invalidate = vi
        .spyOn(client, 'invalidateQueries')
        .mockReturnValueOnce(invalidation.promise);
      void fireEvent.press(
        screen.getByTestId(
          Component === CustomerProfileEditScreen
            ? 'profile-save'
            : 'language-save',
        ),
      );
      await waitFor(() => {
        expect(invalidate).toHaveBeenCalled();
      });
      await switchCaller();
      await act(async () => {
        invalidation.resolve(undefined);
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(mocks.updateCaller).toHaveBeenCalledOnce();
      });
      expect(mocks.replace).not.toHaveBeenCalled();
      expect(mocks.invalidateAccounts).not.toHaveBeenCalled();
    },
  );
  it('does not navigate the replacement Host account after a late save callback', async () => {
    await signIn('host-a', 'host');
    await show(HostProfileEditScreen);
    await waitFor(() => {
      expect(screen.getByTestId('Display name').props.value).toBe('Host A');
    });
    const invalidation = deferred<undefined>();
    const invalidate = vi
      .spyOn(client, 'invalidateQueries')
      .mockReturnValue(invalidation.promise);
    void fireEvent.press(screen.getByTestId('host-profile-save'));
    await waitFor(() => {
      expect(invalidate).toHaveBeenCalled();
    });
    await signIn('host-b', 'host');
    await act(async () => {
      redraw();
      invalidation.resolve(undefined);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mocks.updateHost).toHaveBeenCalledOnce();
    });
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  it('does not reuse a Host draft after leaving and signing in to that Host again', async () => {
    await signIn('host-a', 'host');
    await show(HostProfileEditScreen);
    await waitFor(() => {
      expect(screen.getByTestId('Display name').props.value).toBe('Host A');
    });
    void fireEvent.changeText(
      screen.getByTestId('Display name'),
      'Old session draft',
    );
    await signIn('host-b', 'host');
    act(() => {
      redraw();
    });
    await signIn('host-a', 'host');
    act(() => {
      redraw();
    });
    expect(screen.getByTestId('Display name').props.value).toBe('Host A');
  });
  it('saves the live Caller name/avatar and invalidates only that account', async () => {
    await show(CustomerProfileEditScreen);
    void fireEvent.changeText(
      screen.getByTestId('profile-display-name'),
      'Saved caller',
    );
    void fireEvent.press(screen.getByTestId('profile-avatar-male-03'));
    void fireEvent.press(screen.getByTestId('profile-save'));
    await waitFor(() => {
      expect(mocks.replace).toHaveBeenCalledOnce();
    });
    expect(mocks.updateCaller).toHaveBeenCalledWith(
      expect.stringContaining('access-caller-a'),
      {
        displayName: 'Saved caller',
        avatarUri: 'asset://connecto/customer-avatar/male/03',
        preferredLanguages: ['English', 'Hindi'],
      },
      expect.any(AbortSignal),
    );
    expect(mocks.invalidateAccounts).toHaveBeenCalledWith(client, 'caller-a');
  });
  it('does not recapture replacement credentials when typing into an old account form', async () => {
    await show(CustomerProfileEditScreen);
    await Session.saveSamvadTokens({
      accessToken: 'replacement-caller-b',
      refreshToken: 'replacement-refresh-b',
      tokenType: 'Bearer',
    });
    act(() => {
      redraw();
    });
    void fireEvent.changeText(
      screen.getByTestId('profile-display-name'),
      'Old account private draft',
    );
    void fireEvent.press(screen.getByTestId('profile-save'));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mocks.updateCaller).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
  it('keeps stored secondary languages when changing the live Caller primary language', async () => {
    await show(CustomerLanguageSettingsScreen);
    void fireEvent.press(screen.getByTestId('primary-language-Telugu'));
    void fireEvent.press(screen.getByTestId('language-save'));
    await waitFor(() => {
      expect(mocks.replace).toHaveBeenCalledOnce();
    });
    expect(mocks.updateCaller).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        preferredLanguages: ['Telugu', 'English', 'Hindi'],
      }),
      expect.any(AbortSignal),
    );
    expect(mocks.invalidateAccounts).toHaveBeenCalledWith(client, 'caller-a');
  });
  it('submits Host profile and UPI through the same captured account before navigating', async () => {
    await signIn('host-a', 'host');
    await show(HostProfileEditScreen);
    await waitFor(() => {
      expect(screen.getByTestId('Display name').props.value).toBe('Host A');
    });
    void fireEvent.changeText(
      screen.getByTestId('Fast withdrawal UPI ID'),
      'synthetic@bank',
    );
    void fireEvent.press(screen.getByTestId('host-profile-save'));
    await waitFor(() => {
      expect(mocks.replace).toHaveBeenCalledOnce();
    });
    expect(mocks.updateHost).toHaveBeenCalledWith(
      expect.stringContaining('access-host-a'),
      expect.objectContaining({ languages: ['English', 'Telugu'] }),
      expect.any(AbortSignal),
    );
    expect(mocks.saveUpi).toHaveBeenCalledWith(
      expect.stringContaining('access-host-a'),
      'synthetic@bank',
      expect.any(AbortSignal),
    );
    expect(mocks.updateHost.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.saveUpi.mock.invocationCallOrder[0] ?? 0,
    );
  });
  it('keeps the acknowledged profile and typed UPI after a partial failure and permits an explicit retry', async () => {
    await signIn('host-a', 'host');
    await show(HostProfileEditScreen);
    await waitFor(() => {
      expect(screen.getByTestId('Display name').props.value).toBe('Host A');
    });
    mocks.saveUpi.mockRejectedValueOnce(new Error('Synthetic UPI outage'));
    void fireEvent.changeText(
      screen.getByTestId('Fast withdrawal UPI ID'),
      'synthetic@bank',
    );
    void fireEvent.press(screen.getByTestId('host-profile-save'));
    await screen.findByText(
      'Public profile saved, but UPI could not be saved. Check the UPI ID and try again.',
    );
    expect(mocks.saveUpi).toHaveBeenCalledOnce();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(screen.getByTestId('Fast withdrawal UPI ID').props.value).toBe(
      'synthetic@bank',
    );
    void fireEvent.press(screen.getByTestId('host-profile-save'));
    await waitFor(() => {
      expect(mocks.replace).toHaveBeenCalledOnce();
    });
    expect(mocks.saveUpi).toHaveBeenCalledTimes(2);
  });
  it('does not issue duplicate Caller saves while one is pending', async () => {
    const late = deferred<{ user: { id: string }; profile: object }>();
    mocks.updateCaller.mockReturnValueOnce(late.promise);
    await show(CustomerProfileEditScreen);
    void fireEvent.press(screen.getByTestId('profile-save'));
    void fireEvent.press(screen.getByTestId('profile-save'));
    await waitFor(() => {
      expect(mocks.updateCaller).toHaveBeenCalledOnce();
    });
    await act(async () => {
      late.resolve({ user: { id: 'caller-a' }, profile: {} });
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mocks.replace).toHaveBeenCalledOnce();
    });
    expect(mocks.updateCaller).toHaveBeenCalledOnce();
  });
  it.each(['blur', 'unmount'] as const)(
    'cancels the Caller save and its late effects on %s',
    async (reason) => {
      const late = deferred<{ user: { id: string }; profile: object }>();
      mocks.updateCaller.mockReturnValueOnce(late.promise);
      await show(CustomerProfileEditScreen);
      void fireEvent.press(screen.getByTestId('profile-save'));
      await waitFor(() => {
        expect(mocks.updateCaller).toHaveBeenCalledOnce();
      });
      const signal: unknown = mocks.updateCaller.mock.calls[0]?.[2];
      if (reason === 'blur')
        act(() => {
          mocks.blur?.();
        });
      else {
        await view?.unmount();
        view = undefined;
      }
      expect(signal).toBeInstanceOf(AbortSignal);
      if (signal instanceof AbortSignal) expect(signal.aborted).toBe(true);
      await act(async () => {
        late.resolve({ user: { id: 'caller-a' }, profile: {} });
        await Promise.resolve();
      });
      expect(mocks.replace).not.toHaveBeenCalled();
      expect(mocks.invalidateAccounts).not.toHaveBeenCalled();
    },
  );
  it('keeps explicit development mock saving isolated from live profile APIs', async () => {
    mocks.runtime.providerMode = 'mock';
    await show(CustomerProfileEditScreen);
    void fireEvent.press(screen.getByTestId('profile-save'));
    await waitFor(() => {
      expect(mocks.mockSave).toHaveBeenCalledOnce();
    });
    expect(mocks.updateCaller).not.toHaveBeenCalled();
    expect(mocks.updateHost).not.toHaveBeenCalled();
  });
  const savedSupportTicket = (): CustomerSupportTicket => ({
    ...mocks.supportDraft,
    id: 'aaaaaaaaaaaaaaaaaaaaaaaa',
    ticketReference: 'SUP-AAAAAAAA',
    requesterId: mocks.auth.sessionId,
    source: 'account',
    status: 'open',
    resolution: null,
    createdAtIso: '2026-11-25T00:00:00.000Z',
    updatedAtIso: '2026-11-25T00:00:00.000Z',
  });
  function supportServices() {
    const save = vi
      .spyOn(customerAccountAdapter, 'saveSupportDraft')
      .mockImplementation((_id, draft) => Promise.resolve(draft));
    const submit = vi
      .spyOn(customerAccountAdapter, 'submitSupportTicket')
      .mockImplementation(() => Promise.resolve(savedSupportTicket()));
    return { save, submit };
  }

  it.each(['customer', 'host'] as const)(
    'opens the saved %s support ticket through the existing success flow',
    async (role) => {
      await signIn(`${role}-a`, role);
      const { submit } = supportServices();
      await show(() => <CustomerSupportCenterScreen role={role} />);
      void fireEvent.press(screen.getByTestId('support-submit'));
      await waitFor(() => {
        expect(mocks.replace).toHaveBeenCalledOnce();
      });
      expect(submit).toHaveBeenCalledOnce();
      expect(mocks.replace).toHaveBeenCalledWith(
        expect.objectContaining({
          pathname: `/(${role})/support-ticket/[ticketId]`,
        }),
      );
      expect(mocks.supportSuccess).toHaveBeenCalledOnce();
    },
  );

  it('does not navigate or invalidate a replacement account after delayed support draft cleanup', async () => {
    const { save } = supportServices();
    const clear = deferred<typeof mocks.supportDraft>();
    save.mockImplementation((_id, draft) =>
      draft.subject === '' ? clear.promise : Promise.resolve(draft),
    );
    await show(CustomerSupportCenterScreen);
    void fireEvent.press(screen.getByTestId('support-submit'));
    await waitFor(() => {
      expect(save).toHaveBeenCalledTimes(2);
    });
    await act(async () => {
      await signIn('caller-b');
      redraw();
    });
    await act(async () => {
      clear.resolve(mocks.supportDraft);
      await Promise.resolve();
    });
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.invalidateAccounts).not.toHaveBeenCalled();
    expect(mocks.supportSuccess).not.toHaveBeenCalled();
    expect(mocks.supportReject).not.toHaveBeenCalled();
  });

  it('does not navigate after account replacement during support query invalidation', async () => {
    supportServices();
    const invalidation = deferred<undefined>();
    mocks.invalidateAccounts.mockReturnValueOnce(invalidation.promise);
    await show(CustomerSupportCenterScreen);
    void fireEvent.press(screen.getByTestId('support-submit'));
    await waitFor(() => {
      expect(mocks.invalidateAccounts).toHaveBeenCalledOnce();
    });
    await act(async () => {
      await signIn('caller-b');
      redraw();
    });
    await act(async () => {
      invalidation.resolve(undefined);
      await Promise.resolve();
    });
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.supportSuccess).not.toHaveBeenCalled();
  });

  it('aborts support submission on blur and ignores its late saved response', async () => {
    const { submit, save } = supportServices();
    const pending = deferred<CustomerSupportTicket>();
    const saved = savedSupportTicket();
    submit.mockReturnValueOnce(pending.promise);
    await show(CustomerSupportCenterScreen);
    void fireEvent.press(screen.getByTestId('support-submit'));
    await waitFor(() => {
      expect(submit).toHaveBeenCalledOnce();
    });
    const signal: unknown = submit.mock.calls[0]?.[2];
    act(() => {
      mocks.blur?.();
    });
    await act(async () => {
      pending.resolve(saved);
      await Promise.resolve();
    });
    expect(signal).toBeInstanceOf(AbortSignal);
    if (signal instanceof AbortSignal) expect(signal.aborted).toBe(true);
    expect(save).toHaveBeenCalledOnce();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.supportReject).not.toHaveBeenCalled();
  });

  it('refuses support submission using credentials that replaced the same account form', async () => {
    const { submit, save } = supportServices();
    await show(CustomerSupportCenterScreen);
    await act(async () => {
      await signIn('caller-a');
    });
    void fireEvent.press(screen.getByTestId('support-submit'));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(submit).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it('coalesces rapid support submission taps before the loading render', async () => {
    const { submit } = supportServices();
    const pending = deferred<CustomerSupportTicket>();
    submit.mockReturnValue(pending.promise);
    await show(CustomerSupportCenterScreen);
    const press = screen.getByTestId('support-submit').props
      .onPress as () => void;
    act(() => {
      press();
      press();
    });
    await waitFor(() => {
      expect(submit).toHaveBeenCalled();
    });
    await act(async () => {
      pending.resolve(savedSupportTicket());
      await Promise.resolve();
    });
    expect(submit).toHaveBeenCalledOnce();
  });

  it('replaces an edited support draft when the signed-in account changes', async () => {
    const { save } = supportServices();
    await show(CustomerSupportCenterScreen);
    void fireEvent.changeText(
      screen.getByTestId('support-subject'),
      'Private original account edit',
    );
    mocks.supportDraft = {
      ...mocks.supportDraft,
      subject: 'Replacement account draft',
    };
    await act(async () => {
      await signIn('caller-b');
      redraw();
    });
    expect(screen.getByTestId('support-subject').props.value).toBe(
      'Replacement account draft',
    );
    expect(
      save.mock.calls.some(
        ([id, draft]) =>
          id === 'caller-b' &&
          draft.subject === 'Private original account edit',
      ),
    ).toBe(false);
  });

  it('opens an acknowledged support ticket even if local draft cleanup fails', async () => {
    const { save, submit } = supportServices();
    save.mockImplementation((_id, draft) =>
      draft.subject === ''
        ? Promise.reject(new Error('Local draft storage unavailable'))
        : Promise.resolve(draft),
    );
    await show(CustomerSupportCenterScreen);
    void fireEvent.press(screen.getByTestId('support-submit'));
    await waitFor(() => {
      expect(mocks.replace).toHaveBeenCalledOnce();
    });
    expect(submit).toHaveBeenCalledOnce();
    expect(mocks.supportSuccess).toHaveBeenCalledOnce();
    expect(mocks.supportReject).not.toHaveBeenCalled();
  });

  it('retains the support retry identity after a failed request and explicit retry', async () => {
    const { submit } = supportServices();
    submit.mockRejectedValueOnce(new Error('Support temporarily unavailable'));
    await show(CustomerSupportCenterScreen);
    void fireEvent.press(screen.getByTestId('support-submit'));
    await waitFor(() => {
      expect(screen.getByText('Retry submission')).toBeTruthy();
    });
    expect(mocks.replace).not.toHaveBeenCalled();
    void fireEvent.press(screen.getByTestId('support-submit'));
    await waitFor(() => {
      expect(mocks.replace).toHaveBeenCalledOnce();
    });
    expect(submit).toHaveBeenCalledTimes(2);
    for (const [, draft] of submit.mock.calls)
      expect(draft.idempotencyKey).toBe('stable-support-draft');
  });

  it('cancels a primary-bank request instead of invalidating or navigating a replacement account', async () => {
    await signIn('host-a', 'host');
    const bank = {
      id: '11111111-1111-4111-8111-111111111111',
      bankName: 'Synthetic bank',
      holderName: 'Synthetic host',
      ifsc: 'TEST0000001',
      accountNumberLast4: '1234',
      primary: false,
      status: 'PENDING_VERIFICATION',
    };
    mocks.payoutMethods.mockImplementation((token: string) =>
      Promise.resolve({
        banks: token.includes('host-a') ? [bank] : [],
        upiId: '',
        upiStatus: 'NOT_SET',
      }),
    );
    const late = deferred<object>();
    mocks.primary.mockReturnValueOnce(late.promise);
    await show(HostProfileEditScreen);
    await waitFor(() => {
      expect(screen.getByTestId(`host-payout-primary-${bank.id}`)).toBeTruthy();
    });
    void fireEvent.press(screen.getByTestId(`host-payout-primary-${bank.id}`));
    await waitFor(() => {
      expect(mocks.primary).toHaveBeenCalledOnce();
    });
    const signal: unknown = mocks.primary.mock.calls[0]?.[2];
    await act(async () => {
      await signIn('host-b', 'host');
      redraw();
    });
    expect(signal).toBeInstanceOf(AbortSignal);
    if (signal instanceof AbortSignal) expect(signal.aborted).toBe(true);
    await act(async () => {
      late.resolve({ banks: [] });
      await Promise.resolve();
    });
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
