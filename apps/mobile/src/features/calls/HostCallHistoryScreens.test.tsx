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
import { Pressable, Text, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { api, auth, haptics, params, router } = vi.hoisted(() => ({
  api: { history: vi.fn(), detail: vi.fn(), requestCall: vi.fn() },
  auth: { sessionId: 'host-session', role: 'host' },
  haptics: { selection: vi.fn() },
  params: { callId: 'call-1' },
  router: {
    back: vi.fn(),
    canGoBack: vi.fn(() => true),
    push: vi.fn(),
    replace: vi.fn(),
  },
}));
const focusEffect = vi.hoisted(() => vi.fn<(callback: () => void) => void>());

vi.mock('react-native', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    FlatList: ({
      data,
      ListEmptyComponent,
      ListFooterComponent,
      ListHeaderComponent,
      onEndReached,
      onRefresh,
      renderItem,
      testID,
    }: {
      data: unknown[];
      ListEmptyComponent: React.ReactNode;
      ListFooterComponent: React.ReactNode;
      ListHeaderComponent: React.ReactNode;
      onEndReached: () => void;
      onRefresh: () => void;
      renderItem: (input: { item: unknown; index: number }) => React.ReactNode;
      testID: string;
    }) =>
      React.createElement(
        'View',
        { testID },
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
        <Pressable key="next" onPress={onEndReached} testID="load-next-page" />,
        <Pressable
          key="refresh"
          onPress={onRefresh}
          testID="refresh-history"
        />,
      ),
  };
});
vi.mock('expo-router', () => ({
  useFocusEffect: focusEffect,
  useLocalSearchParams: () => params,
  useRouter: () => router,
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: View,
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
  }: {
    onPress: () => void;
    title: string;
    testID?: string;
  }) => (
    <Pressable onPress={onPress} testID={testID}>
      <Text>{title}</Text>
    </Pressable>
  ),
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
vi.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: typeof auth) => unknown) => selector(auth),
    { getState: () => auth },
  ),
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  getSamvadSessionVersion: () => 1,
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({
    result: await operation('host-token'),
  }),
}));
vi.mock('@/features/auth/samvad-auth.api', async () => ({
  ...(await vi.importActual('@/features/auth/samvad-auth.api')),
  getSamvadHostCallHistory: api.history,
  getSamvadHostCallHistoryDetail: api.detail,
  requestSamvadCallFromHistory: api.requestCall,
}));

import {
  HostCallDetailScreen,
  HostCallHistoryScreen,
} from './HostCallHistoryScreens';

const call = {
  amountKind: 'HOST_EARNINGS' as const,
  amountPaise: 300,
  endedAt: '2026-11-12T00:00:00.000Z',
  isRefunded: false,
  peerDisplayName: 'Caller',
  peerId: 'caller-1',
  requestedAt: '2026-11-11T23:58:00.000Z',
  sessionId: 'call-1',
  state: 'ENDED' as const,
  videoSeconds: 0,
  voiceSeconds: 120,
};

const mounted: { client: QueryClient; unmount: () => Promise<void> }[] = [];
async function renderWithQueryClient(element: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const view = await render(
    <QueryClientProvider client={client}>{element}</QueryClientProvider>,
  );
  let active = true;
  const result = {
    client,
    unmount: async () => {
      if (active) {
        active = false;
        await view.unmount();
      }
    },
  };
  mounted.push(result);
  return result;
}

describe('host call history', () => {
  beforeEach(() => {
    notifyManager.setNotifyFunction((callback) => {
      act(callback);
    });
    vi.clearAllMocks();
    api.history.mockReset();
    api.detail.mockReset();
    api.requestCall.mockReset().mockResolvedValue({ success: true });
    auth.sessionId = 'host-session';
    auth.role = 'host';
    params.callId = 'call-1';
  });
  afterEach(async () => {
    const views = mounted.splice(0);
    for (const view of views) await view.unmount();
    for (const client of new Set(views.map((view) => view.client))) {
      await client.cancelQueries();
      client.clear();
    }
    notifyManager.setNotifyFunction((callback) => {
      callback();
    });
  });

  it('refreshes an invalidated mounted detail when navigation focus returns', async () => {
    api.detail.mockResolvedValue(call);
    const { client } = await renderWithQueryClient(<HostCallDetailScreen />);
    expect(await screen.findByText('Call earnings')).toBeTruthy();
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
    expect(await screen.findByText('Caller refund recorded')).toBeTruthy();
  });

  it('shows database records with host earnings and opens the detail route', async () => {
    api.history.mockResolvedValue({ items: [call], nextCursor: null });
    await renderWithQueryClient(<HostCallHistoryScreen />);

    expect(await screen.findByText('Caller')).toBeTruthy();
    expect(screen.getByText('₹3.00')).toBeTruthy();
    expect(api.history).toHaveBeenCalledWith(
      'host-token',
      undefined,
      expect.any(AbortSignal),
      undefined,
    );
    void fireEvent.press(screen.getByTestId('host-call-row-call-1'));
    expect(haptics.selection).toHaveBeenCalledOnce();
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/(host)/calls/[callId]',
      params: { callId: 'call-1' },
    });
  });

  it('does not request Host detail from a Caller context', async () => {
    auth.role = 'customer';
    api.detail.mockResolvedValue(call);
    await renderWithQueryClient(<HostCallDetailScreen />);
    expect(api.detail).not.toHaveBeenCalled();
  });

  it.each(['', 'x'.repeat(101)])(
    'does not request an invalid Host detail route %j',
    async (id) => {
      params.callId = id;
      api.detail.mockResolvedValue(call);
      await renderWithQueryClient(<HostCallDetailScreen />);
      expect(api.detail).not.toHaveBeenCalled();
    },
  );

  it('shows a true empty state without sample callers', async () => {
    api.history.mockResolvedValue({ items: [], nextCursor: null });
    await renderWithQueryClient(<HostCallHistoryScreen />);
    expect(await screen.findByText('No calls yet')).toBeTruthy();
  });

  it('uses the server cursor to load another page', async () => {
    api.history
      .mockResolvedValueOnce({
        items: [call],
        nextCursor: 'aaaaaaaaaaaaaaaaaaaaaaaa',
      })
      .mockResolvedValueOnce({
        items: [
          { ...call, sessionId: 'call-2', peerDisplayName: 'Second caller' },
        ],
        nextCursor: null,
      });
    await renderWithQueryClient(<HostCallHistoryScreen />);
    expect(await screen.findByText('Caller')).toBeTruthy();
    void fireEvent.press(screen.getByTestId('load-next-page'));
    expect(await screen.findByText('Second caller')).toBeTruthy();
    expect(api.history).toHaveBeenNthCalledWith(
      2,
      'host-token',
      'aaaaaaaaaaaaaaaaaaaaaaaa',
      expect.any(AbortSignal),
      undefined,
    );
  });

  it('refreshes only the newest page after loading older calls', async () => {
    api.history
      .mockResolvedValueOnce({
        items: [call],
        nextCursor: 'aaaaaaaaaaaaaaaaaaaaaaaa',
      })
      .mockResolvedValueOnce({
        items: [
          { ...call, sessionId: 'call-2', peerDisplayName: 'Older caller' },
        ],
        nextCursor: null,
      })
      .mockResolvedValueOnce({
        items: [call],
        nextCursor: 'aaaaaaaaaaaaaaaaaaaaaaaa',
      });
    await renderWithQueryClient(<HostCallHistoryScreen />);
    expect(await screen.findByText('Caller')).toBeTruthy();
    void fireEvent.press(screen.getByTestId('load-next-page'));
    expect(await screen.findByText('Older caller')).toBeTruthy();
    expect(api.history).toHaveBeenCalledTimes(2);

    void fireEvent.press(screen.getByTestId('refresh-history'));
    expect(api.history).toHaveBeenNthCalledWith(
      3,
      'host-token',
      undefined,
      expect.any(AbortSignal),
      undefined,
    );
  });

  it('lets the host retry a failed list request', async () => {
    api.history
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    await renderWithQueryClient(<HostCallHistoryScreen />);
    void fireEvent.press(await screen.findByText('Could not load calls'));
    expect(await screen.findByText('No calls yet')).toBeTruthy();
    expect(api.history).toHaveBeenCalledTimes(2);
  });

  it('recovers newer calls after the first page leaves the window', async () => {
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
              peerDisplayName: `Caller ${String(index)}`,
            },
          ],
          nextCursor: index === 7 ? null : id(index),
          previousCursor: index === 0 ? null : id(index),
        });
      },
    );
    await renderWithQueryClient(<HostCallHistoryScreen />);
    await screen.findByText('Caller 0');
    for (let index = 1; index <= 5; index += 1) {
      void fireEvent.press(screen.getByTestId('load-next-page'));
      await screen.findByText(`Caller ${String(index)}`);
    }
    expect(() => screen.getByText('Caller 0')).toThrow();
    void fireEvent.press(screen.getByTestId('host-history-load-newer'));
    await screen.findByText('Caller 0');
    expect(api.history).toHaveBeenLastCalledWith(
      'host-token',
      undefined,
      expect.any(AbortSignal),
      id(1),
    );
  });

  it('keeps older loaded calls visible when a refresh fails', async () => {
    api.history
      .mockResolvedValueOnce({
        items: [call],
        nextCursor: 'aaaaaaaaaaaaaaaaaaaaaaaa',
        previousCursor: null,
      })
      .mockResolvedValueOnce({
        items: [
          { ...call, sessionId: 'older', peerDisplayName: 'Older caller' },
        ],
        nextCursor: null,
        previousCursor: 'bbbbbbbbbbbbbbbbbbbbbbbb',
      })
      .mockRejectedValueOnce(new Error('Refresh failed'));
    await renderWithQueryClient(<HostCallHistoryScreen />);
    await screen.findByText('Caller');
    void fireEvent.press(screen.getByTestId('load-next-page'));
    await screen.findByText('Older caller');
    void fireEvent.press(screen.getByTestId('refresh-history'));
    await screen.findByText('Could not refresh calls');
    expect(screen.getByText('Caller')).toBeTruthy();
    expect(screen.getByText('Older caller')).toBeTruthy();
  });

  it('shows a refresh failure while retaining previously loaded records', async () => {
    api.history
      .mockResolvedValueOnce({ items: [call], nextCursor: null })
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce({ items: [call], nextCursor: null });
    const { client } = await renderWithQueryClient(<HostCallHistoryScreen />);
    expect(await screen.findByText('Caller')).toBeTruthy();

    await client.invalidateQueries({
      queryKey: ['host', 'call-history', 'host-session'],
    });
    expect(await screen.findByText('Could not refresh calls')).toBeTruthy();
    expect(screen.getByText('Caller')).toBeTruthy();
    void fireEvent.press(screen.getByText('Could not refresh calls'));
    expect(api.history).toHaveBeenCalledTimes(3);
  });

  it('does not display one session history after a host account switch', async () => {
    api.history
      .mockResolvedValueOnce({ items: [call], nextCursor: null })
      .mockResolvedValueOnce({ items: [], nextCursor: null });
    const { client, unmount } = await renderWithQueryClient(
      <HostCallHistoryScreen />,
    );
    expect(await screen.findByText('Caller')).toBeTruthy();

    await unmount();
    auth.sessionId = 'another-host-session';
    const view = await render(
      <QueryClientProvider client={client}>
        <HostCallHistoryScreen />
      </QueryClientProvider>,
    );
    mounted.push({ client, unmount: view.unmount });
    expect(await screen.findByText('No calls yet')).toBeTruthy();
    expect(() => screen.getByText('Caller')).toThrow();
  });

  it('loads an owned detail and labels the amount as earnings', async () => {
    api.detail.mockResolvedValue(call);
    await renderWithQueryClient(<HostCallDetailScreen />);
    expect(await screen.findByText('Call earnings')).toBeTruthy();
    expect(screen.getByText('₹3.00')).toBeTruthy();
    expect(api.detail).toHaveBeenCalledWith(
      'host-token',
      'call-1',
      expect.any(AbortSignal),
    );
    void fireEvent.press(screen.getByTestId('host-call-report-caller'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/call/report',
      params: { sessionId: 'call-1' },
    });
  });

  it('requests a call from the owned detail and reports queued delivery', async () => {
    api.detail.mockResolvedValue(call);
    await renderWithQueryClient(<HostCallDetailScreen />);
    await screen.findByText('Call earnings');
    void fireEvent.press(screen.getByTestId('host-request-call'));
    expect(
      await screen.findByText('Request recorded, or already requested today.'),
    ).toBeTruthy();
    expect(api.requestCall).toHaveBeenCalledWith('host-token', 'call-1');
  });

  it('shows a retryable failure when the request cannot be queued', async () => {
    api.detail.mockResolvedValue(call);
    api.requestCall.mockRejectedValueOnce(new Error('Unavailable'));
    await renderWithQueryClient(<HostCallDetailScreen />);
    await screen.findByText('Call earnings');
    void fireEvent.press(screen.getByTestId('host-request-call'));
    expect(
      await screen.findByText('Could not send the request. Please try again.'),
    ).toBeTruthy();
  });
});
