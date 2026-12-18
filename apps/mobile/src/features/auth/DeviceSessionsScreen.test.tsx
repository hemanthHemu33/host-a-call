import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const auth: { sessionId: string | null; role: string } = {
    sessionId: 'synthetic-account',
    role: 'host',
  };
  return {
    fetch: vi.fn(),
    revoke: vi.fn(),
    replace: vi.fn(),
    auth,
    version: 10,
    haptics: { selection: vi.fn(), success: vi.fn(), warning: vi.fn() },
  };
});
vi.mock('expo-router', () => ({
  useRouter: () => ({ replace: mocks.replace }),
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: Object.assign(
    (select: (state: typeof mocks.auth) => unknown) => select(mocks.auth),
    { getState: () => mocks.auth },
  ),
}));
vi.mock('@/motion/MotionProvider', () => ({ useHaptics: () => mocks.haptics }));
vi.mock('@/components/layout', () => ({ ScrollScreen: View }));
vi.mock('@/components/ui/controls', () => ({
  Button: ({
    title,
    onPress,
    disabled,
  }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
  }) => (
    <Pressable disabled={disabled} onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/navigation', () => ({
  BackHeader: ({ title, onPress }: { title: string; onPress: () => void }) => (
    <Pressable onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  Skeleton: () => <Text>Loading devices</Text>,
  StatusBadge: ({ label }: { label: string }) => <Text>{label}</Text>,
  ErrorState: ({ title, onRetry }: { title: string; onRetry?: () => void }) => (
    <Pressable onPress={onRetry}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
vi.mock('@/components/ui/feedback', () => ({
  InlineError: ({ message }: { message: string }) => <Text>{message}</Text>,
  ConfirmationDialog: ({
    visible,
    title,
    message,
    onCancel,
    onConfirm,
  }: {
    visible: boolean;
    title: string;
    message: string;
    onCancel: () => void;
    onConfirm: () => void;
  }) =>
    visible ? (
      <View>
        <Text>{title}</Text>
        <Text>{message}</Text>
        <Pressable onPress={onCancel}>
          <Text>Cancel</Text>
        </Pressable>
        <Pressable onPress={onConfirm}>
          <Text>Confirm sign out</Text>
        </Pressable>
      </View>
    ) : null,
}));
vi.mock('./device-sessions.api', () => ({
  getDeviceSessions: mocks.fetch,
  revokeDeviceSession: mocks.revoke,
}));
vi.mock('./samvad-session.storage', () => ({
  getSamvadSessionVersion: () => mocks.version,
}));

import { DeviceSessionsScreen } from './DeviceSessionsScreen';
const id = 'e8108219-55ad-4686-8eb9-220aa468024e';
const record = {
  id,
  current: true,
  deviceName: 'Synthetic Android',
  platform: 'android',
  createdAt: '2026-11-20T00:00:00.000Z',
  lastSeenAt: '2026-11-20T01:00:00.000Z',
};
const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <DeviceSessionsScreen />
    </QueryClientProvider>,
  );

describe('Caller and Host device controls', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetch.mockReset().mockResolvedValue([record]);
    mocks.revoke.mockReset().mockResolvedValue({ success: true });
    mocks.auth.sessionId = 'synthetic-account';
    mocks.auth.role = 'host';
    mocks.version = 10;
  });
  it.each(['host', 'customer'])(
    'shows fetched metadata and returns the %s to their own Settings',
    async (role) => {
      mocks.auth.role = role;
      await show();
      expect(await screen.findByText('Synthetic Android')).toBeTruthy();
      expect(screen.getByText('This device')).toBeTruthy();
      expect(
        screen.getByText(
          'Only your newest sign-in stays active. Signing in on another device signs this device out.',
        ),
      ).toBeTruthy();
      expect(
        screen.getByText(
          `Last recorded activity: ${new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(record.lastSeenAt))}`,
        ),
      ).toBeTruthy();
      void fireEvent.press(screen.getByText('Devices and sessions'));
      expect(mocks.replace).toHaveBeenCalledWith(
        role === 'host' ? '/(host)/settings' : '/(customer)/settings',
      );
      expect(mocks.fetch).toHaveBeenCalledWith(expect.any(AbortSignal));
    },
  );
  it('requires confirmation, allows cancel, then submits only the selected session and captured version', async () => {
    await show();
    await screen.findByText('Synthetic Android');
    void fireEvent.press(screen.getByText('Sign out this device'));
    expect(
      screen.getByText(
        'Any affected call will end and only actual billable usage will be charged. You will need to sign in again.',
      ),
    ).toBeTruthy();
    expect(mocks.revoke).not.toHaveBeenCalled();
    void fireEvent.press(screen.getByText('Cancel'));
    expect(mocks.revoke).not.toHaveBeenCalled();
    void fireEvent.press(screen.getByText('Sign out this device'));
    mocks.version = 11;
    void fireEvent.press(screen.getByText('Confirm sign out'));
    await waitFor(() => {
      expect(mocks.revoke).toHaveBeenCalledWith(id, 10);
    });
    expect(mocks.revoke).toHaveBeenCalledTimes(1);
  });
  it('confirms sign-out everywhere and keeps errors retryable with a server refresh', async () => {
    mocks.revoke.mockRejectedValueOnce(new Error('Offline'));
    await show();
    await screen.findByText('Synthetic Android');
    void fireEvent.press(screen.getByText('Sign out all devices'));
    void fireEvent.press(screen.getByText('Confirm sign out'));
    await screen.findByText(
      'Could not confirm sign-out. Refresh to check your session before trying again.',
    );
    expect(mocks.revoke).toHaveBeenCalledExactlyOnceWith('all', 10);
    void fireEvent.press(screen.getByText('Refresh session'));
    await waitFor(() => {
      expect(mocks.fetch).toHaveBeenCalledTimes(2);
    });
  });
  it('retries loading failures without inventing device rows', async () => {
    mocks.fetch.mockRejectedValueOnce(new Error('Unavailable'));
    await show();
    await screen.findByText('Could not load devices');
    expect(() => screen.getByText('Synthetic Android')).toThrow();
    void fireEvent.press(screen.getByText('Could not load devices'));
    expect(await screen.findByText('Synthetic Android')).toBeTruthy();
  });
  it('does not query the API when signed out', async () => {
    mocks.auth.sessionId = null;
    await show();
    expect(screen.getByText('Sign in to manage devices')).toBeTruthy();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
