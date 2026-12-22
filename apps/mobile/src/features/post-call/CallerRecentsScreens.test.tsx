import React, { act } from 'react';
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
import { Alert, Pressable, Text, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { api, haptics, params, router, safety } = vi.hoisted(() => ({
  api: {
    history: vi.fn(),
    detail: vi.fn(),
    connections: vi.fn(),
    remove: vi.fn(),
  },
  haptics: { selection: vi.fn(), success: vi.fn(), reject: vi.fn() },
  params: { callId: 'call-1' },
  router: { back: vi.fn(), push: vi.fn() },
  safety: { blocked: false },
}));
const focusEffect = vi.hoisted(() => vi.fn<(callback: () => void) => void>());

vi.mock('react-native', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    Alert: { alert: vi.fn() },
    FlatList: ({
      data,
      ListEmptyComponent,
      ListFooterComponent,
      ListHeaderComponent,
      renderItem,
      testID,
      onEndReached,
      onRefresh,
    }: {
      data: unknown[];
      ListEmptyComponent: React.ReactNode;
      ListFooterComponent: React.ReactNode;
      ListHeaderComponent: React.ReactNode;
      renderItem: (input: { item: unknown; index: number }) => React.ReactNode;
      testID: string;
      onEndReached?: () => void;
      onRefresh?: () => void;
    }) =>
      React.createElement(
        'View',
        { testID, onEndReached, onRefresh },
        ListHeaderComponent,
        data.length === 0
          ? ListEmptyComponent
          : data.map((item, index) =>
              React.createElement(
                React.Fragment,
                { key: index },
                renderItem({ item, index }),
              ),
            ),
        ListFooterComponent,
      ),
  };
});

vi.mock('expo-router', () => ({
  useFocusEffect: focusEffect,
  useLocalSearchParams: () => params,
  useRouter: () => router,
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: (props: Record<string, unknown>) =>
    React.createElement('View', props),
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
vi.mock('@/components/layout', () => ({
  ScrollScreen: View,
  useResponsiveLayout: () => ({ gutter: 16 }),
}));
vi.mock('@/components/ui/navigation', () => ({ BackHeader: View }));
vi.mock('@/components/ui/controls', () => ({
  Button: ({
    onPress,
    title,
    testID,
    disabled,
  }: {
    onPress: () => void;
    title: string;
    testID?: string;
    disabled?: boolean;
  }) => (
    <Pressable onPress={onPress} testID={testID} disabled={disabled}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/features/safety/safety.hooks', () => ({
  useBlockedUserStatusQuery: () => ({
    data: { blocked: safety.blocked },
    isPending: false,
    isError: false,
  }),
  useBlockUserMutation: () => ({
    mutateAsync: vi.fn().mockResolvedValue({ success: true }),
    isPending: false,
    isError: false,
  }),
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  EmptyState: ({ title }: { title: string }) => <Text>{title}</Text>,
  ErrorState: ({ onRetry, title }: { onRetry: () => void; title: string }) => (
    <Pressable onPress={onRetry}>
      <Text>{title}</Text>
    </Pressable>
  ),
  Skeleton: View,
}));
vi.mock('@/motion/MotionProvider', () => ({ useHaptics: () => haptics }));
vi.mock('./LiveFeedbackCard', () => ({ LiveFeedbackCard: () => null }));
vi.mock('@/features/connections/connections.api', () => ({
  getCallerConnectionsPage: api.connections,
  removeCallerConnection: api.remove,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({
    result: await operation('caller-token'),
  }),
}));
vi.mock('@/features/auth/samvad-auth.api', async () => ({
  ...(await vi.importActual('@/features/auth/samvad-auth.api')),
  getSamvadCallHistory: api.history,
  getSamvadCallHistoryDetail: api.detail,
}));

import {
  CallerCallDetailScreen,
  CallerRecentsScreen,
} from './CallerRecentsScreens';
import { resetAuthStore, useAuthStore } from '@/store/auth.store';

const call = {
  amountKind: 'CALLER_CHARGE' as const,
  amountPaise: 750,
  endedAt: '2026-11-12T00:00:00.000Z',
  isRefunded: false,
  peerDisplayName: 'Asha',
  peerId: 'host-1',
  requestedAt: '2026-11-11T23:58:00.000Z',
  sessionId: 'call-1',
  state: 'ENDED' as const,
  videoSeconds: 0,
  voiceSeconds: 120,
};

let client: QueryClient;
let view: Awaited<ReturnType<typeof render>> | undefined;
async function renderWithQueryClient(element: React.ReactElement) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  view = await render(
    <QueryClientProvider client={client}>{element}</QueryClientProvider>,
  );
  return view;
}

const saved = {
  hostId: 'aaaaaaaaaaaaaaaaaaaaaaaa',
  displayName: 'Saved Host',
  avatarUrl: null,
  languages: ['English'],
  rating: 4.8,
  ratingCount: 10,
  presence: 'ONLINE',
  totalCallsCount: 1,
  totalDurationSeconds: 120,
  lastCallAt: '2026-11-21T00:00:00.000Z',
  myVideoPreference: false,
  mutualVideoEligible: false,
  voiceRatePerMinInr: 5,
  videoRatePerMinInr: 10,
};

describe('caller Recents screens', () => {
  beforeEach(() => {
    notifyManager.setNotifyFunction((callback) => {
      act(callback);
    });
    vi.clearAllMocks();
    resetAuthStore();
    safety.blocked = false;
    useAuthStore.setState({ sessionId: 'caller-A', role: 'customer' });
    params.callId = 'call-1';
    api.history
      .mockReset()
      .mockResolvedValue({ items: [call], nextCursor: null });
    api.connections
      .mockReset()
      .mockResolvedValue({ items: [], nextCursor: null });
    api.remove.mockReset().mockResolvedValue({ success: true });
  });
  afterEach(async () => {
    await view?.unmount();
    await client.cancelQueries();
    client.clear();
    resetAuthStore();
    vi.restoreAllMocks();
    notifyManager.setNotifyFunction((callback) => {
      callback();
    });
  });

  it('refreshes an invalidated mounted Caller detail when navigation focus returns', async () => {
    api.detail.mockResolvedValue(call);
    await renderWithQueryClient(<CallerCallDetailScreen />);
    expect(await screen.findByText('Asha')).toBeTruthy();
    expect(api.detail).toHaveBeenCalledTimes(1);
    api.detail.mockResolvedValue({ ...call, isRefunded: true });
    await act(async () => {
      await client.invalidateQueries({ refetchType: 'none' });
    });
    await act(async () => {
      for (const callback of new Set(
        focusEffect.mock.calls.map(([callback]) => callback),
      ))
        callback();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(api.detail).toHaveBeenCalledTimes(2);
    });
    expect(await screen.findByText('Refunded')).toBeTruthy();
  });

  it('renders persisted history rows and opens their detail route', async () => {
    api.history.mockResolvedValue({ items: [call], nextCursor: null });
    await renderWithQueryClient(<CallerRecentsScreen />);

    expect(await screen.findByText('Asha')).toBeTruthy();
    expect(api.history).toHaveBeenCalledWith(
      'caller-token',
      undefined,
      expect.any(AbortSignal),
      undefined,
    );
    void fireEvent.press(screen.getByTestId('call-row-call-1'));
    expect(haptics.selection).toHaveBeenCalledOnce();
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/(customer)/calls/[callId]',
      params: { callId: 'call-1' },
    });
  });

  it('does not request Caller detail from a Host context', async () => {
    useAuthStore.setState({ role: 'host' });
    api.detail.mockResolvedValue(call);
    await renderWithQueryClient(<CallerCallDetailScreen />);
    expect(api.detail).not.toHaveBeenCalled();
  });

  it.each(['', 'x'.repeat(101)])(
    'does not request an invalid Caller detail route %j',
    async (id) => {
      params.callId = id;
      api.detail.mockResolvedValue(call);
      await renderWithQueryClient(<CallerCallDetailScreen />);
      expect(api.detail).not.toHaveBeenCalled();
    },
  );

  it('shows an empty state when the backend returns no calls', async () => {
    api.history.mockResolvedValue({ items: [], nextCursor: null });
    await renderWithQueryClient(<CallerRecentsScreen />);

    expect(await screen.findByText('No recents yet')).toBeTruthy();
  });

  it('lets the caller retry after a history API failure', async () => {
    api.history
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    await renderWithQueryClient(<CallerRecentsScreen />);

    await screen.findByText('Could not load recents');
    void fireEvent.press(screen.getByText('Could not load recents'));
    expect(await screen.findByText('No recents yet')).toBeTruthy();
    expect(api.history).toHaveBeenCalledTimes(2);
  });

  it('loads an owned call detail from the backend', async () => {
    api.detail.mockResolvedValue(call);
    await renderWithQueryClient(<CallerCallDetailScreen />);

    expect(await screen.findByText('₹7.50')).toBeTruthy();
    expect(api.detail).toHaveBeenCalledWith(
      'caller-token',
      'call-1',
      expect.any(AbortSignal),
    );
    expect(screen.getByText('2m 0s')).toBeTruthy();
    void fireEvent.press(screen.getByTestId('caller-call-again'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/call/outgoing',
      params: { discoveryHostId: 'host-1', discoveryAutoConnect: 'true' },
    });
    void fireEvent.press(screen.getByTestId('caller-call-report'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/call/report',
      params: { sessionId: 'call-1' },
    });
  });

  it('does not allow calling a blocked host', async () => {
    safety.blocked = true;
    api.detail.mockResolvedValue(call);
    await renderWithQueryClient(<CallerCallDetailScreen />);
    await screen.findByText('Asha');
    expect(screen.getByTestId('caller-call-again').props.disabled).toBe(true);
  });

  it('pages back to newer Connections after older pages leave the retained window', async () => {
    const id = (index: number) => (100 - index).toString(16).padStart(24, '0');
    api.connections.mockImplementation(
      (
        before: string | undefined,
        _signal: AbortSignal,
        after: string | undefined,
      ) => {
        const index = after
          ? 100 - Number.parseInt(after, 16) - 1
          : before
            ? 100 - Number.parseInt(before, 16) + 1
            : 0;
        return Promise.resolve({
          items: [
            {
              ...saved,
              hostId: id(index),
              displayName: `Saved ${String(index)}`,
            },
          ],
          nextCursor: index === 7 ? null : id(index),
          previousCursor: index === 0 ? null : id(index),
        });
      },
    );
    await renderWithQueryClient(<CallerRecentsScreen />);
    await screen.findByText('Saved 0');
    for (let index = 1; index <= 5; index += 1) {
      void fireEvent.press(screen.getByTestId('connections-load-more'));
      await screen.findByText(`Saved ${String(index)}`);
    }
    expect(() => screen.getByText('Saved 0')).toThrow();
    void fireEvent.press(screen.getByTestId('connections-load-newer'));
    await screen.findByText('Saved 0');
    expect(api.connections).toHaveBeenLastCalledWith(
      undefined,
      expect.any(AbortSignal),
      id(1),
    );
    expect(api.history).toHaveBeenCalledOnce();
    expect(screen.getByText('Asha')).toBeTruthy();
  });

  it('pages back to newer calls without reloading Connections', async () => {
    const id = (index: number) => (100 - index).toString(16).padStart(24, '0');
    api.history.mockImplementation(
      (
        _token: string,
        before: string | undefined,
        _signal: AbortSignal,
        after: string | undefined,
      ) => {
        const index = after
          ? 100 - Number.parseInt(after, 16) - 1
          : before
            ? 100 - Number.parseInt(before, 16) + 1
            : 0;
        return Promise.resolve({
          items: [
            {
              ...call,
              sessionId: `call-${String(index)}`,
              peerDisplayName: `Host ${String(index)}`,
            },
          ],
          nextCursor: index === 7 ? null : id(index),
          previousCursor: index === 0 ? null : id(index),
        });
      },
    );
    await renderWithQueryClient(<CallerRecentsScreen />);
    await screen.findByText('Host 0');
    for (let index = 1; index <= 5; index += 1) {
      act(() => {
        (
          screen.getByTestId('caller-recents-list').props as {
            onEndReached: () => void;
          }
        ).onEndReached();
      });
      await screen.findByText(`Host ${String(index)}`);
    }
    expect(() => screen.getByText('Host 0')).toThrow();
    void fireEvent.press(screen.getByTestId('recents-load-newer'));
    await screen.findByText('Host 0');
    expect(api.history).toHaveBeenLastCalledWith(
      'caller-token',
      undefined,
      expect.any(AbortSignal),
      id(1),
    );
    expect(api.connections).toHaveBeenCalledOnce();
  });

  it('shows saved Connections alongside history and reuses exact live-call preflight', async () => {
    api.connections.mockResolvedValue({ items: [saved], nextCursor: null });
    await renderWithQueryClient(<CallerRecentsScreen />);
    expect(await screen.findByText('Saved Host')).toBeTruthy();
    expect(await screen.findByText('Asha')).toBeTruthy();
    void fireEvent.press(screen.getByTestId(`connection-call-${saved.hostId}`));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/call/outgoing',
      params: {
        discoveryHostId: saved.hostId,
        discoveryAutoConnect: 'true',
      },
    });
    expect(haptics.selection).toHaveBeenCalledOnce();
  });

  it.each(['OFFLINE', 'BUSY', 'DELETING'])(
    'keeps %s Connections visible without enabling calls',
    async (presence) => {
      api.connections.mockResolvedValue({
        items: [{ ...saved, presence }],
        nextCursor: null,
      });
      await renderWithQueryClient(<CallerRecentsScreen />);
      expect(await screen.findByText('Saved Host')).toBeTruthy();
      void fireEvent.press(
        screen.getByTestId(`connection-call-${saved.hostId}`),
      );
      expect(router.push).not.toHaveBeenCalled();
    },
  );

  it('pages Connections on demand across an empty prefix without refetching history', async () => {
    api.connections
      .mockResolvedValueOnce({
        items: [],
        nextCursor: '222222222222222222222222',
      })
      .mockResolvedValueOnce({ items: [saved], nextCursor: null });
    await renderWithQueryClient(<CallerRecentsScreen />);
    await waitFor(() => {
      expect(screen.getByTestId('connections-load-more')).toBeTruthy();
    });
    expect(() => screen.getByText('No connections yet')).toThrow();
    void fireEvent.press(screen.getByTestId('connections-load-more'));
    expect(await screen.findByText('Saved Host')).toBeTruthy();
    expect(api.connections).toHaveBeenLastCalledWith(
      '222222222222222222222222',
      expect.any(AbortSignal),
      undefined,
    );
    expect(api.history).toHaveBeenCalledOnce();
  });

  it('keeps prior cards on a later Connections failure and retries that page', async () => {
    api.connections
      .mockResolvedValueOnce({
        items: [saved],
        nextCursor: '222222222222222222222222',
      })
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValueOnce({
        items: [
          {
            ...saved,
            hostId: 'bbbbbbbbbbbbbbbbbbbbbbbb',
            displayName: 'Second Host',
          },
        ],
        nextCursor: null,
      });
    await renderWithQueryClient(<CallerRecentsScreen />);
    expect(await screen.findByText('Saved Host')).toBeTruthy();
    void fireEvent.press(screen.getByTestId('connections-load-more'));
    await screen.findByText('Could not load connections');
    expect(screen.getByText('Saved Host')).toBeTruthy();
    expect(screen.getByText('Asha')).toBeTruthy();
    void fireEvent.press(screen.getByText('Could not load connections'));
    expect(await screen.findByText('Second Host')).toBeTruthy();
    expect(api.connections).toHaveBeenCalledTimes(3);
  });

  it('requires confirmation to remove a saved pair and preserves history', async () => {
    const alert = vi.spyOn(Alert, 'alert');
    api.connections
      .mockResolvedValueOnce({ items: [saved], nextCursor: null })
      .mockResolvedValue({ items: [], nextCursor: null });
    await renderWithQueryClient(<CallerRecentsScreen />);
    await screen.findByText('Saved Host');
    void fireEvent.press(
      screen.getByTestId(`connection-remove-${saved.hostId}`),
    );
    expect(api.remove).not.toHaveBeenCalled();
    const confirm = alert.mock.calls[0]?.[2]?.find(
      (button) => button.text === 'Remove',
    );
    expect(confirm).toBeDefined();
    await act(async () => {
      confirm?.onPress?.();
      await Promise.resolve();
    });
    expect(await screen.findByText('No connections yet')).toBeTruthy();
    expect(api.remove).toHaveBeenCalledOnce();
    expect(api.remove).toHaveBeenCalledWith(saved.hostId);
    expect(screen.getByText('Asha')).toBeTruthy();
    expect(api.history).toHaveBeenCalledOnce();
  });

  it('rechecks an uncertain removal without replaying the write', async () => {
    const alert = vi.spyOn(Alert, 'alert');
    api.connections.mockResolvedValue({ items: [saved], nextCursor: null });
    api.remove.mockRejectedValueOnce(new Error('Response lost'));
    await renderWithQueryClient(<CallerRecentsScreen />);
    await screen.findByText('Saved Host');
    void fireEvent.press(
      screen.getByTestId(`connection-remove-${saved.hostId}`),
    );
    const confirm = alert.mock.calls[0]?.[2]?.find(
      (button) => button.text === 'Remove',
    );
    await act(async () => {
      confirm?.onPress?.();
      await Promise.resolve();
    });
    await screen.findByText('Could not confirm removal');
    void fireEvent.press(screen.getByText('Could not confirm removal'));
    await waitFor(() => {
      expect(api.connections).toHaveBeenCalledTimes(3);
    });
    expect(api.remove).toHaveBeenCalledOnce();
    expect(screen.getByText('Saved Host')).toBeTruthy();
  });

  it('keeps saved Connections usable when history fails', async () => {
    api.history.mockRejectedValue(new Error('History unavailable'));
    api.connections.mockResolvedValue({ items: [saved], nextCursor: null });
    await renderWithQueryClient(<CallerRecentsScreen />);
    expect(await screen.findByText('Could not load recents')).toBeTruthy();
    expect(await screen.findByText('Saved Host')).toBeTruthy();
  });

  it('keeps history visible when Connections fails', async () => {
    api.connections.mockRejectedValue(new Error('Connections unavailable'));
    await renderWithQueryClient(<CallerRecentsScreen />);
    expect(await screen.findByText('Could not load connections')).toBeTruthy();
    expect(await screen.findByText('Asha')).toBeTruthy();
  });

  it('refreshes both owned sections with one pull gesture', async () => {
    await renderWithQueryClient(<CallerRecentsScreen />);
    await screen.findByText('Asha');
    await screen.findByText('No connections yet');
    act(() => {
      (
        screen.getByTestId('caller-recents-list').props as {
          onRefresh: () => void;
        }
      ).onRefresh();
    });
    await waitFor(() => {
      expect(api.history).toHaveBeenCalledTimes(2);
      expect(api.connections).toHaveBeenCalledTimes(2);
    });
  });

  it('does not confirm an old accounts removal after switching accounts', async () => {
    const alert = vi.spyOn(Alert, 'alert');
    api.connections
      .mockResolvedValueOnce({ items: [saved], nextCursor: null })
      .mockResolvedValue({
        items: [{ ...saved, displayName: 'Caller B connection' }],
        nextCursor: null,
      });
    api.history
      .mockResolvedValueOnce({ items: [call], nextCursor: null })
      .mockResolvedValue({ items: [], nextCursor: null });
    await renderWithQueryClient(<CallerRecentsScreen />);
    await screen.findByText('Saved Host');
    void fireEvent.press(
      screen.getByTestId(`connection-remove-${saved.hostId}`),
    );
    const confirm = alert.mock.calls[0]?.[2]?.find(
      (button) => button.text === 'Remove',
    );
    act(() => {
      useAuthStore.setState({ sessionId: 'caller-B' });
    });
    await screen.findByText('Caller B connection');
    await screen.findByText('No recents yet');
    await act(async () => {
      confirm?.onPress?.();
      await Promise.resolve();
    });
    expect(api.remove).not.toHaveBeenCalled();
    expect(() => screen.getByText('Asha')).toThrow();
  });

  it('deduplicates saved Hosts without replacing the newest saved row with an older duplicate', async () => {
    api.connections
      .mockResolvedValueOnce({
        items: [saved],
        nextCursor: '222222222222222222222222',
      })
      .mockResolvedValueOnce({
        items: [{ ...saved, displayName: 'Older duplicate' }],
        nextCursor: null,
      });
    await renderWithQueryClient(<CallerRecentsScreen />);
    await screen.findByText('Saved Host');
    void fireEvent.press(screen.getByTestId('connections-load-more'));
    await waitFor(() => {
      expect(api.connections).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByText('Saved Host')).toBeTruthy();
    expect(() => screen.getByText('Older duplicate')).toThrow();
  });

  it('continues and retries history without disturbing the saved Connections section', async () => {
    api.connections.mockResolvedValue({ items: [saved], nextCursor: null });
    api.history
      .mockResolvedValueOnce({ items: [call], nextCursor: 'history-page-2' })
      .mockRejectedValueOnce(new Error('Later history failed'))
      .mockResolvedValueOnce({
        items: [{ ...call, sessionId: 'call-2', peerDisplayName: 'Tara' }],
        nextCursor: null,
      });
    await renderWithQueryClient(<CallerRecentsScreen />);
    await screen.findByText('Asha');
    await screen.findByText('Saved Host');
    act(() => {
      (
        screen.getByTestId('caller-recents-list').props as {
          onEndReached: () => void;
        }
      ).onEndReached();
    });
    await screen.findByText('Could not load recents');
    expect(screen.getByText('Asha')).toBeTruthy();
    expect(screen.getByText('Saved Host')).toBeTruthy();
    void fireEvent.press(screen.getByText('Could not load recents'));
    await screen.findByText('Tara');
    expect(api.history).toHaveBeenLastCalledWith(
      'caller-token',
      'history-page-2',
      expect.any(AbortSignal),
      undefined,
    );
    expect(api.connections).toHaveBeenCalledOnce();
    void fireEvent.press(screen.getByTestId('call-row-call-2'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/(customer)/calls/[callId]',
      params: { callId: 'call-2' },
    });
  });
});
