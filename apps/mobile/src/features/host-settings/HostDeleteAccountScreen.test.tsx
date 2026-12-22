import React, { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getState: vi.fn(),
  deleteAccount: vi.fn(),
  clearTokens: vi.fn(),
  clearFirebase: vi.fn(),
  clearNavigation: vi.fn(),
  persistSnapshot: vi.fn(),
  replaceRoute: vi.fn(),
  success: vi.fn(),
  reject: vi.fn(),
  router: { replace: vi.fn() },
}));

vi.mock('expo-router', () => ({ useRouter: () => mocks.router }));
vi.mock('@/components/layout', () => ({ ScrollScreen: View }));
vi.mock('@/components/ui/navigation', () => ({ BackHeader: () => null }));
vi.mock('@/components/ui/controls', () => ({
  Button: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <Pressable onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/feedback', () => ({
  Banner: ({ message }: { message: string }) => <Text>{message}</Text>,
  InlineError: ({ message }: { message: string }) => <Text>{message}</Text>,
  ConfirmationDialog: ({
    visible,
    message,
    onConfirm,
    onCancel,
  }: {
    visible: boolean;
    message: string;
    onConfirm: () => void;
    onCancel: () => void;
  }) =>
    visible ? (
      <View>
        <Text>{message}</Text>
        <Pressable onPress={onConfirm}>
          <Text>Confirm deletion</Text>
        </Pressable>
        <Pressable onPress={onCancel}>
          <Text>Cancel deletion</Text>
        </Pressable>
      </View>
    ) : null,
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  Skeleton: View,
  ErrorState: ({ title }: { title: string }) => <Text>{title}</Text>,
}));
vi.mock('@/features/auth/firebase-phone-auth', () => ({
  clearFirebasePhoneSession: mocks.clearFirebase,
}));
vi.mock('@/features/auth/auth.storage', () => ({
  persistAuthSnapshot: mocks.persistSnapshot,
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  clearSamvadTokens: mocks.clearTokens,
}));
vi.mock('@/motion/MotionProvider', () => ({
  useHaptics: () => ({ success: mocks.success, reject: mocks.reject }),
}));
vi.mock('@/navigation/navigation-store', () => ({
  clearNavigationSession: mocks.clearNavigation,
}));
vi.mock('@/navigation/typed-navigation', () => ({
  replaceAppRoute: mocks.replaceRoute,
}));
vi.mock('@/store/auth.store', () => ({
  getAuthSnapshot: () => ({}),
  useAuthStore: (select: (state: { sessionId: string }) => unknown) =>
    select({ sessionId: 'disposable-host-session' }),
}));
vi.mock('./host-account.api', () => ({
  getHostDeletionState: mocks.getState,
  deleteHostAccount: mocks.deleteAccount,
}));

import { HostDeleteAccountScreen } from './HostDeleteAccountScreen';

const renderScreen = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <HostDeleteAccountScreen />
    </QueryClientProvider>,
  );
};

describe('Host deletion confirmation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.clearNavigation.mockReturnValue('/sign-in');
    mocks.clearTokens.mockResolvedValue(undefined);
    mocks.clearFirebase.mockResolvedValue(undefined);
    mocks.persistSnapshot.mockResolvedValue(undefined);
    mocks.deleteAccount.mockResolvedValue({
      deleted: true,
      forfeitedPaise: 1500,
      deletedAtIso: '2026-11-17T00:00:00.000Z',
    });
  });

  it('requires a second confirmation of the live forfeiture amount before deleting', async () => {
    mocks.getState.mockResolvedValue({
      eligible: true,
      reasons: [],
      balancePaise: 1500,
      forfeitablePaise: 1500,
    });
    await renderScreen();
    await act(async () => {
      await Promise.resolve();
    });
    expect(await screen.findByText('Remaining earnings: ₹15.00')).toBeTruthy();
    expect(mocks.deleteAccount).not.toHaveBeenCalled();
    void fireEvent.press(screen.getByText('Delete account'));
    expect(
      screen.getByText(
        'Your remaining earnings of ₹15.00 will be forfeited and cannot be recovered. Your sessions will end immediately.',
      ),
    ).toBeTruthy();
    expect(mocks.deleteAccount).not.toHaveBeenCalled();
    void fireEvent.press(screen.getByText('Confirm deletion'));
    await act(async () => {
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(mocks.deleteAccount).toHaveBeenCalledWith(1500, expect.anything());
    });
    await waitFor(() => {
      expect(mocks.replaceRoute).toHaveBeenCalledWith(mocks.router, '/sign-in');
    });
    expect(mocks.clearTokens).toHaveBeenCalledOnce();
  });

  it('keeps deletion unavailable while a payout is in progress', async () => {
    mocks.getState.mockResolvedValue({
      eligible: false,
      reasons: ['payout_in_progress'],
      balancePaise: 1500,
      forfeitablePaise: 1000,
    });
    await renderScreen();
    await act(async () => {
      await Promise.resolve();
    });
    expect(
      await screen.findByText(
        'Wait for the in-progress withdrawal to finish or contact support.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Refresh status')).toBeTruthy();
    expect(mocks.deleteAccount).not.toHaveBeenCalled();
  });
});
