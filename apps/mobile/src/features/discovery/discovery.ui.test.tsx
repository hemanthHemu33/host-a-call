import React, { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { defaultDiscoveryPreferences } from './discovery.models';
import { createApiError, FrontendApiError } from '@connecto/domain';
import { resetAuthStore, useAuthStore } from '@/store/auth.store';
import { discoveryContinuationDelayMs } from './discovery.continuation';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  more: vi.fn(),
  requestMore: vi.fn(),
  requestPrevious: vi.fn(),
  previous: vi.fn(),
  hostMore: vi.fn(),
  hostPrevious: vi.fn(),
  refresh: vi.fn(),
  preferences: vi.fn(),
  selection: vi.fn(),
  replace: vi.fn(),
  focus: undefined as undefined | (() => () => void),
  blur: undefined as undefined | (() => void),
}));
vi.mock('./discovery.hooks', () => ({ useDiscoveryHomeQuery: mocks.query }));
vi.mock('./discovery.storage', () => ({
  loadDiscoveryPreferences: mocks.preferences,
  persistDiscoveryPreferences: vi.fn(),
}));
vi.mock('@/features/customer/CustomerAccountScreens', () => ({}));
vi.mock('@/features/finance/FinanceScreens', () => ({}));
vi.mock('expo-router', () => ({
  useFocusEffect: (effect: () => () => void) => {
    mocks.focus = effect;
    React.useEffect(() => {
      const cleanup = effect();
      mocks.blur = cleanup;
      return cleanup;
    }, [effect]);
  },
  useRouter: () => ({ push: vi.fn(), replace: mocks.replace }),
}));
vi.mock('expo-audio', () => ({
  useAudioPlayer: () => ({}),
  useAudioPlayerStatus: () => ({ playing: false, didJustFinish: false }),
}));
vi.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children, ...props }: Record<string, unknown>) =>
    React.createElement('LinearGradient', props, children as React.ReactNode),
}));
vi.mock('expo-blur', () => ({
  BlurView: ({ children, ...props }: Record<string, unknown>) =>
    React.createElement('BlurView', props, children as React.ReactNode),
}));
vi.mock('react-native-svg', () => {
  const element =
    (name: string) =>
    ({ children, ...props }: Record<string, unknown>) =>
      React.createElement(name, props, children as React.ReactNode);
  return Object.fromEntries(
    ['Svg', 'Defs', 'LinearGradient', 'Path', 'Stop', 'SvgXml'].map((name) => [
      name,
      element(name),
    ]),
  );
});
vi.mock('@shopify/flash-list', () => ({
  FlashList: ({
    data,
    renderItem,
    ListHeaderComponent,
    ListFooterComponent,
    ListEmptyComponent,
    ...props
  }: {
    data: { id: string }[];
    renderItem: (info: {
      item: { id: string };
      index: number;
    }) => React.ReactNode;
    ListHeaderComponent: React.ReactNode;
    ListFooterComponent: React.ReactNode;
    ListEmptyComponent: React.ReactNode;
  } & Record<string, unknown>) =>
    React.createElement(
      'View',
      props,
      ListHeaderComponent,
      data.map((item, index) =>
        React.createElement(
          React.Fragment,
          { key: item.id },
          renderItem({ item, index }),
        ),
      ),
      data.length === 0 ? ListEmptyComponent : null,
      ListFooterComponent,
    ),
}));
vi.mock('lucide-react-native', () => {
  const icon = (props: Record<string, unknown>) =>
    React.createElement('Icon', props);
  return Object.fromEntries(
    [
      'CirclePlus',
      'MapPin',
      'Mic2',
      'Pause',
      'PhoneCall',
      'Play',
      'AlertCircle',
      'Bell',
      'CheckCircle2',
      'IndianRupee',
      'Phone',
      'RefreshCw',
      'Star',
      'ArrowLeft',
      'Wallet',
      'ChevronDown',
      'Search',
      'X',
    ].map((name) => [name, icon]),
  );
});
vi.mock('@/motion/MotionProvider', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHaptics: () => ({
    selection: mocks.selection,
    lightImpact: vi.fn(),
    success: vi.fn(),
    mediumConfirm: vi.fn(),
  }),
}));

import {
  DiscoveryHomeScreen,
  DiscoveryFiltersScreen,
} from './DiscoveryScreens';

const homeResult = () => ({
  data: {
    hosts: [],
    filters: { intents: ['Friendship', 'Advice'], languages: ['English'] },
    preferredLanguages: ['English'],
    wallet: {
      id: 'owned-wallet',
      balance: { amountPaise: 1500, currency: 'INR' },
    },
    nextCursor: null,
  },
  isPending: false,
  isError: false,
  isFetching: false,
  isRefetching: false,
  hasNextPage: false,
  hasPreviousPage: false,
  generation: 0,
  revision: 'home-test',
  hasContinuationPage: false,
  continuationCursor: null,
  fetchContinuationPage: mocks.hostMore,
  fetchPreviousPage: mocks.hostPrevious,
  fetchNextPage: mocks.hostMore,
  refetch: mocks.refresh,
  metadata: {
    generation: 1,
    requestNextPage: mocks.requestMore,
    requestPreviousPage: mocks.requestPrevious,
    fetchPreviousPage: mocks.previous,
    hasPreviousPage: false,
    hasNextPage: true,
    isFetching: false,
    isError: false,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
    fetchNextPage: mocks.more,
    refetch: mocks.refresh,
  },
});

const byLabel = (label: string) => {
  const match = screen
    .getByTestId('__root__')
    .queryAll(
      (node) =>
        (node.props as Record<string, unknown>).accessibilityLabel === label,
    )[0];
  if (!match) throw new Error(`Missing accessible label: ${label}`);
  return match;
};

describe('Discovery category strip integration', () => {
  let view: Awaited<ReturnType<typeof render>> | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    resetAuthStore();
    useAuthStore.setState({ sessionId: 'caller-A', role: 'customer' });
    mocks.preferences.mockResolvedValue(defaultDiscoveryPreferences);
    mocks.more.mockResolvedValue({});
    mocks.hostMore.mockResolvedValue({});
    mocks.refresh.mockResolvedValue({});
    mocks.query.mockReturnValue(homeResult());
  });
  afterEach(async () => {
    await view?.unmount();
    resetAuthStore();
    vi.useRealTimers();
  });

  it('keeps category labels and haptics while scrolling loads more metadata', async () => {
    view = await render(<DiscoveryHomeScreen />);
    await waitFor(() => {
      expect(byLabel('Filter Friendship')).toBeTruthy();
    });
    void fireEvent.press(byLabel('Filter Advice'));
    expect(mocks.selection).toHaveBeenCalledTimes(1);
    expect(mocks.query).toHaveBeenLastCalledWith(
      defaultDiscoveryPreferences.filters,
      'Advice',
      true,
    );
    act(() => {
      const props = screen.getByTestId('discovery-category-list').props as {
        onEndReached: () => void;
      };
      props.onEndReached();
    });
    expect(mocks.requestMore).toHaveBeenCalledOnce();
  });

  it('retains loaded category choices and exposes retry for a later metadata failure', async () => {
    const value = homeResult();
    mocks.query.mockReturnValue({
      ...value,
      metadata: {
        ...value.metadata,
        isError: true,
        isFetchNextPageError: true,
      },
    });
    view = await render(<DiscoveryHomeScreen />);
    await waitFor(() => {
      expect(byLabel('Filter Friendship')).toBeTruthy();
    });
    void fireEvent.press(screen.getByText('Retry'));
    expect(mocks.more).toHaveBeenCalledWith({ cancelRefetch: false });
  });

  it('reaches earlier categories with the existing strip and retries reverse failures', async () => {
    const value = homeResult();
    mocks.query.mockReturnValue({
      ...value,
      metadata: { ...value.metadata, hasPreviousPage: true },
    });
    view = await render(<DiscoveryHomeScreen />);
    await waitFor(() => {
      expect(byLabel('Filter Friendship')).toBeTruthy();
    });
    act(() => {
      const props = screen.getByTestId('discovery-category-list').props as {
        onStartReached: () => void;
      };
      props.onStartReached();
    });
    expect(mocks.requestPrevious).toHaveBeenCalledOnce();
  });

  it('retries reverse failures while retaining loaded categories', async () => {
    const value = homeResult();
    mocks.query.mockReturnValue({
      ...value,
      metadata: {
        ...value.metadata,
        hasPreviousPage: true,
        isError: true,
        isFetchPreviousPageError: true,
      },
    });
    view = await render(<DiscoveryHomeScreen />);
    await waitFor(() => {
      expect(byLabel('Filter Friendship')).toBeTruthy();
    });
    void fireEvent.press(screen.getByText('Retry'));
    expect(mocks.previous).toHaveBeenCalledWith({ cancelRefetch: false });
    expect(mocks.more).not.toHaveBeenCalled();
    expect(byLabel('Filter Friendship')).toBeTruthy();
  });

  it('loads earlier Host ranges with the existing button', async () => {
    mocks.query.mockReturnValue({ ...homeResult(), hasPreviousPage: true });
    view = await render(<DiscoveryHomeScreen />);
    await waitFor(() => {
      expect(screen.getByText('Load earlier hosts')).toBeTruthy();
    });
    void fireEvent.press(screen.getByText('Load earlier hosts'));
    expect(mocks.hostPrevious).toHaveBeenCalledWith({ cancelRefetch: false });
    expect(mocks.hostMore).not.toHaveBeenCalled();
  });

  it('retries an earlier Host failure without changing paging direction', async () => {
    mocks.query.mockReturnValue({
      ...homeResult(),
      hasPreviousPage: true,
      isError: true,
      isFetchPreviousPageError: true,
      error: new Error('Earlier Hosts unavailable'),
    });
    view = await render(<DiscoveryHomeScreen />);
    await waitFor(() => {
      expect(screen.getByText('Could not load earlier hosts')).toBeTruthy();
    });
    void fireEvent.press(screen.getByText('Retry'));
    expect(mocks.hostPrevious).toHaveBeenCalledWith({ cancelRefetch: false });
    expect(mocks.hostMore).not.toHaveBeenCalled();
  });

  it('exposes a manual forward action after reaching an empty earliest range', async () => {
    mocks.query.mockReturnValue({
      ...homeResult(),
      hasNextPage: true,
      hasContinuationPage: false,
      continuationIsPrevious: true,
    });
    view = await render(<DiscoveryHomeScreen />);
    await waitFor(() => {
      expect(screen.getByText('No hosts in this range')).toBeTruthy();
    });
    void fireEvent.press(byLabel('Load more hosts'));
    expect(mocks.hostMore).toHaveBeenCalledWith({ cancelRefetch: false });
    expect(mocks.hostPrevious).not.toHaveBeenCalled();
  });

  it('continues an empty later range even when earlier Host cards remain visible', async () => {
    vi.useFakeTimers();
    const value = homeResult();
    mocks.query.mockReturnValue({
      ...value,
      needsContinuation: true,
      hasContinuationPage: true,
      continuationCursor: '111111111111111111111111',
      data: {
        ...value.data,
        hosts: [
          {
            id: 'host-1',
            displayName: 'Kept Host',
            language: 'English',
            languages: ['English'],
            availability: 'online',
            rank: 'bronze',
            rating: null,
            voiceRate: { currency: 'INR', amountPaise: 500 },
            videoRate: { currency: 'INR', amountPaise: 1000 },
          },
        ],
      },
    });
    view = await render(<DiscoveryHomeScreen />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(screen.getByText('Kept Host')).toBeTruthy();
    expect(byLabel('Loading more hosts')).toBeTruthy();
    expect(mocks.hostMore).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(discoveryContinuationDelayMs + 1);
    });
    expect(mocks.hostMore).toHaveBeenCalledOnce();
  });

  it('retains Host cards and stops paced continuation while the read budget is busy', async () => {
    vi.useFakeTimers();
    const value = homeResult(),
      message = 'Discovery is busy. Please wait 7 seconds and try again.';
    mocks.query.mockReturnValue({
      ...value,
      isError: true,
      needsContinuation: true,
      hasContinuationPage: true,
      continuationCursor: '111111111111111111111111',
      error: new FrontendApiError(
        createApiError({ code: 'validation', message, retryable: false }),
      ),
      data: {
        ...value.data,
        hosts: [
          {
            id: 'host-1',
            displayName: 'Kept Host',
            language: 'English',
            languages: ['English'],
            availability: 'online',
            rank: 'bronze',
            rating: null,
            voiceRate: { currency: 'INR', amountPaise: 500 },
            videoRate: { currency: 'INR', amountPaise: 1000 },
          },
        ],
      },
    });
    view = await render(<DiscoveryHomeScreen />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(discoveryContinuationDelayMs * 2);
    });
    expect(screen.getByText('Kept Host')).toBeTruthy();
    expect(screen.getByText(message)).toBeTruthy();
    expect(mocks.hostMore).not.toHaveBeenCalled();
    expect(useAuthStore.getState().sessionId).toBe('caller-A');
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('disables background screen queries on blur and resumes on focus', async () => {
    view = await render(<DiscoveryHomeScreen />);
    await waitFor(() => {
      expect(mocks.query).toHaveBeenLastCalledWith(
        defaultDiscoveryPreferences.filters,
        null,
        true,
      );
    });
    act(() => {
      mocks.blur?.();
    });
    expect(mocks.query).toHaveBeenLastCalledWith(
      defaultDiscoveryPreferences.filters,
      null,
      false,
    );
    act(() => {
      mocks.focus?.();
    });
    expect(mocks.query).toHaveBeenLastCalledWith(
      defaultDiscoveryPreferences.filters,
      null,
      true,
    );
  });

  it('shows the existing loading indicator while a metadata continuation is paced', async () => {
    const value = homeResult();
    mocks.query.mockReturnValue({
      ...value,
      metadata: { ...value.metadata, isContinuingAutomatically: true },
    });
    view = await render(<DiscoveryHomeScreen />);
    await waitFor(() => {
      expect(byLabel('Loading more categories')).toBeTruthy();
    });
    expect(byLabel('Filter Friendship')).toBeTruthy();
    expect(mocks.more).not.toHaveBeenCalled();
  });

  it('keeps the signed-in account when initial data is unavailable offline', async () => {
    mocks.query.mockReturnValue({
      ...homeResult(),
      data: undefined,
      isPending: false,
      isError: true,
      error: new FrontendApiError(
        createApiError({
          code: 'offline',
          message: 'Connect to the internet and try again.',
          retryable: true,
        }),
      ),
    });
    view = await render(<DiscoveryHomeScreen />);
    await waitFor(() => {
      expect(screen.getByText('Offline')).toBeTruthy();
    });
    expect(useAuthStore.getState().sessionId).toBe('caller-A');
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it.each(['home', 'filters'])(
    'only advances an empty Host prefix on the focused Home list: %s',
    async (screenName) => {
      vi.useFakeTimers();
      const value = homeResult();
      mocks.query.mockReturnValue({
        ...value,
        hasNextPage: true,
        hasContinuationPage: true,
        continuationCursor: '111111111111111111111111',
        data: { ...value.data, nextCursor: '111111111111111111111111' },
      });
      view = await render(
        screenName === 'home' ? (
          <DiscoveryHomeScreen />
        ) : (
          <DiscoveryFiltersScreen />
        ),
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1);
      });
      expect(mocks.hostMore).not.toHaveBeenCalled();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(discoveryContinuationDelayMs + 1);
      });
      expect(mocks.hostMore).toHaveBeenCalledTimes(
        screenName === 'home' ? 1 : 0,
      );
    },
  );
});
