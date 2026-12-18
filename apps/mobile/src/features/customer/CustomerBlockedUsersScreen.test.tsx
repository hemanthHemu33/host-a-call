import React, { act } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  selection: vi.fn(),
  fetchNextPage: vi.fn(),
  refetch: vi.fn(),
  unblock:
    vi.fn<(userId: string, options: { onSuccess: () => void }) => void>(),
  query: {
    data: [{ userId: 'aaaaaaaaaaaaaaaaaaaaaaaa', displayName: 'Saved host' }],
    hasNextPage: true,
    isPending: false,
    isError: false,
    error: null as Error | null,
    isFetchingNextPage: false,
    isFetchNextPageError: false,
  },
}));

vi.mock('expo-router', () => ({ useRouter: () => ({ back: vi.fn() }) }));
vi.mock('expo-constants', () => ({
  default: { expoConfig: { version: '1.0.0' } },
}));
vi.mock('expo-status-bar', () => ({ StatusBar: View }));
vi.mock('@/features/auth/firebase-phone-auth', () => ({
  clearFirebasePhoneSession: vi.fn(),
}));
vi.mock('@/features/auth/auth.adapters', () => ({
  logoutCurrentSamvadSession: vi.fn(),
}));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({ selection: mocks.selection }),
  useReducedMotionEnabled: () => true,
}));
vi.mock('@/components/layout', () => ({
  Screen: View,
  ScrollScreen: View,
  KeyboardScreen: View,
  useResponsiveLayout: () => ({ gutter: 16 }),
}));
vi.mock('@/components/ui/navigation', () => ({
  BackHeader: ({ title }: { title: string }) => <Text>{title}</Text>,
}));
vi.mock('@/components/ui/controls', () => ({
  Button: ({
    title,
    ...props
  }: { title: string } & Record<string, unknown>) => (
    <Pressable {...props}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/feedback', () => ({
  InlineError: ({ message }: { message: string }) => <Text>{message}</Text>,
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  Skeleton: () => <View testID="blocked-hosts-loading" />,
  EmptyState: ({ title }: { title: string }) => <Text>{title}</Text>,
  ErrorState: ({ title, onRetry }: { title: string; onRetry: () => void }) => (
    <Pressable onPress={onRetry} testID="retry-blocked-hosts">
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@shopify/flash-list', () => ({
  FlashList: ({
    data,
    ListEmptyComponent,
    ListHeaderComponent,
    ListFooterComponent,
    renderItem,
    ...props
  }: {
    data: { userId: string }[];
    ListEmptyComponent: React.ReactNode;
    ListHeaderComponent: React.ReactNode;
    ListFooterComponent: React.ReactNode;
    renderItem: (input: { item: { userId: string } }) => React.ReactNode;
  } & Record<string, unknown>) =>
    React.createElement(
      'View',
      props,
      ListHeaderComponent,
      data.length
        ? data.map((item) => (
            <React.Fragment key={item.userId}>
              {renderItem({ item })}
            </React.Fragment>
          ))
        : ListEmptyComponent,
      ListFooterComponent,
    ),
}));
vi.mock('@/features/safety/safety.hooks', () => ({
  useBlockedUsersQuery: () => ({
    ...mocks.query,
    fetchNextPage: mocks.fetchNextPage,
    refetch: mocks.refetch,
  }),
  useUnblockUserMutation: () => ({
    mutate: mocks.unblock,
    isPending: false,
    isError: false,
  }),
}));

import { CustomerBlockedUsersScreen } from './CustomerAccountScreens';

let view: Awaited<ReturnType<typeof render>> | undefined;
function reachEnd() {
  const callback = screen.getByTestId('customer-blocked-hosts-screen').props
    .onEndReached as () => void;
  act(callback);
}

describe('Blocked hosts pagination screen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(mocks.query, {
      data: [{ userId: 'aaaaaaaaaaaaaaaaaaaaaaaa', displayName: 'Saved host' }],
      hasNextPage: true,
      isPending: false,
      isError: false,
      error: null,
      isFetchingNextPage: false,
      isFetchNextPageError: false,
    });
    mocks.fetchNextPage.mockResolvedValue(undefined);
    mocks.refetch.mockResolvedValue(undefined);
  });
  afterEach(async () => {
    await view?.unmount();
    view = undefined;
  });

  it('keeps loaded hosts and offers an explicit retry after a later page fails', async () => {
    mocks.query.isFetchNextPageError = true;
    view = await render(<CustomerBlockedUsersScreen />);
    expect(screen.getByText('Saved host')).toBeTruthy();
    reachEnd();
    expect(mocks.fetchNextPage).not.toHaveBeenCalled();
    void fireEvent.press(screen.getByTestId('retry-blocked-hosts'));
    expect(mocks.fetchNextPage).toHaveBeenCalledExactlyOnceWith({
      cancelRefetch: false,
    });
  });

  it.each([
    { hasNextPage: true, isFetchingNextPage: false, expectedCalls: 1 },
    { hasNextPage: true, isFetchingNextPage: true, expectedCalls: 0 },
    { hasNextPage: false, isFetchingNextPage: false, expectedCalls: 0 },
  ])(
    'fetches only an available idle page: %j',
    async ({ expectedCalls, ...state }) => {
      Object.assign(mocks.query, state);
      view = await render(<CustomerBlockedUsersScreen />);
      reachEnd();
      expect(mocks.fetchNextPage).toHaveBeenCalledTimes(expectedCalls);
    },
  );

  it('unblocks the selected database identity and confirms with haptics only after success', async () => {
    view = await render(<CustomerBlockedUsersScreen />);
    void fireEvent.press(screen.getByText('Unblock'));
    expect(mocks.unblock.mock.calls[0]?.[0]).toBe('aaaaaaaaaaaaaaaaaaaaaaaa');
    expect(mocks.selection).not.toHaveBeenCalled();
    const options = mocks.unblock.mock.calls[0]?.[1];
    if (!options)
      throw new Error('Unblock confirmation callback was not provided.');
    act(options.onSuccess);
    expect(mocks.selection).toHaveBeenCalledOnce();
  });

  it.each(['loading', 'empty', 'failure'] as const)(
    'shows the initial %s state without fabricated host rows',
    async (state) => {
      Object.assign(mocks.query, {
        data: [],
        hasNextPage: false,
        isPending: state === 'loading',
        isError: state === 'failure',
        error: state === 'failure' ? new Error('Offline') : null,
      });
      view = await render(<CustomerBlockedUsersScreen />);
      if (state === 'loading')
        expect(screen.getByTestId('blocked-hosts-loading')).toBeTruthy();
      else if (state === 'empty')
        expect(screen.getByText('No blocked hosts')).toBeTruthy();
      else {
        void fireEvent.press(screen.getByTestId('retry-blocked-hosts'));
        expect(mocks.refetch).toHaveBeenCalledOnce();
      }
    },
  );
});
