import type * as NativeTypes from 'react-native';
import type * as RuntimeConfig from '@/config/runtime';
import React, { act, useEffect } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react-native';
import { View, Text, Pressable } from 'react-native';
import {
  PlatformPolicyBoundary,
  platformPolicyLoader,
} from './PlatformPolicyBoundary';
import { usePlatformPolicy } from './platform-policy.state';
import { useLiveCallStore } from '@/features/calls/voice-call.state';
import type { SamvadAppConfig } from '@/features/auth/samvad-auth.api';
const mock = vi.hoisted(() => ({
  load: vi.fn(),
  open: vi.fn(),
  replace: vi.fn(),
  dismiss: vi.fn(),
  apps: new Set<(state: string) => void>(),
  links: new Set<() => void>(),
}));
vi.mock('@/config/runtime', async (original) => {
  const config = await original<typeof RuntimeConfig>();
  return {
    ...config,
    mobileRuntimeConfig: {
      ...config.mobileRuntimeConfig,
      providerMode: 'staging',
    },
  };
});
vi.mock('@/features/auth/samvad-auth.api', () => ({
  getSamvadAppConfig: mock.load,
}));
vi.mock('expo-application', () => ({
  nativeApplicationVersion: '2.0.0',
  nativeBuildVersion: '77',
}));
vi.mock('expo-constants', () => ({
  default: { expoConfig: { version: '9.9.9' } },
}));
vi.mock('expo-router', () => ({
  useRouter: () => ({ replace: mock.replace }),
}));
vi.mock('react-native', async (original) => ({
  ...(await original<typeof NativeTypes>()),
  Platform: { OS: 'android' },
  Keyboard: { dismiss: mock.dismiss },
  AppState: {
    currentState: 'active',
    addEventListener: (_event: string, fn: (state: string) => void) => {
      mock.apps.add(fn);
      return { remove: () => mock.apps.delete(fn) };
    },
  },
  Linking: {
    openURL: mock.open,
    addEventListener: (_event: string, fn: () => void) => {
      mock.links.add(fn);
      return { remove: () => mock.links.delete(fn) };
    },
  },
}));
vi.mock('@/components/layout', () => ({ Screen: View }));
vi.mock('@/components/ui/surfaces', () => ({ Card: View }));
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
    <Pressable onPress={onPress} disabled={disabled}>
      <Text>{title}</Text>
    </Pressable>
  ),
}));
const policy = (extra: Partial<SamvadAppConfig> = {}): SamvadAppConfig => ({
  revision: 100,
  serverTimeIso: '2026-12-05T00:00:00.000Z',
  maintenance: { active: false, message: 'Available' },
  featureFlags: { videoCalls: true, referrals: true, analyticsEnabled: false },
  update: {
    required: false,
    minimumVersion: '1.0.0',
    minimumBuild: null,
    url: '',
  },
  ...extra,
});
beforeEach(() => {
  platformPolicyLoader.stop();
  mock.load.mockReset().mockResolvedValue(policy());
  mock.open.mockReset().mockResolvedValue(undefined);
  mock.replace.mockReset();
  mock.apps.clear();
  mock.links.clear();
  usePlatformPolicy.setState({ phase: 'loading', policy: null });
  useLiveCallStore.getState().reset();
});
afterEach(() => {
  platformPolicyLoader.stop();
});
describe('mobile policy boundary', () => {
  it('does not request availability again for navigation while the policy is fresh', async () => {
    function Navigator() {
      const [route, setRoute] = React.useState('/(customer)/home');
      return (
        <PlatformPolicyBoundary route={route}>
          <Pressable
            testID="navigate"
            onPress={() => {
              setRoute('/(customer)/profile');
            }}
          >
            <Text>Navigate</Text>
          </Pressable>
        </PlatformPolicyBoundary>
      );
    }
    const view = await render(<Navigator />);
    try {
      await waitFor(() => {
        expect(usePlatformPolicy.getState().phase).toBe('ready');
      });
      expect(mock.load).toHaveBeenCalledTimes(1);
      void fireEvent.press(screen.getByTestId('navigate'));
      await act(async () => {
        await Promise.resolve();
      });
      expect(mock.load).toHaveBeenCalledTimes(1);
    } finally {
      await view.unmount();
    }
  });
  it('shows a branded loading state instead of an unavailable screen at startup', async () => {
    let resolve!: (value: SamvadAppConfig) => void;
    mock.load.mockReturnValueOnce(
      new Promise<SamvadAppConfig>((done) => {
        resolve = done;
      }),
    );
    const view = await render(
      <PlatformPolicyBoundary route="/(customer)/home">
        <Text>Home</Text>
      </PlatformPolicyBoundary>,
    );
    try {
      expect(screen.getByTestId('platform-policy-loading')).toBeTruthy();
      expect(() => screen.getByText('Checking availability')).toThrow();
      expect(() => screen.getByText('Try again')).toThrow();
      await act(async () => {
        resolve(policy());
        await Promise.resolve();
      });
      expect(screen.queryByTestId('platform-policy-block')).toBeNull();
    } finally {
      await view.unmount();
    }
  });
  it('does not cover an open screen while refreshing a still-fresh policy on return', async () => {
    let resolve!: (value: SamvadAppConfig) => void;
    const pending = new Promise<SamvadAppConfig>((done) => {
      resolve = done;
    });
    const view = await render(
      <PlatformPolicyBoundary route="/(customer)/home">
        <Text>Home</Text>
      </PlatformPolicyBoundary>,
    );
    try {
      await waitFor(() => {
        expect(usePlatformPolicy.getState().phase).toBe('ready');
      });
      mock.load.mockReturnValueOnce(pending);
      await act(async () => {
        mock.apps.forEach((fn) => {
          fn('background');
        });
        mock.apps.forEach((fn) => {
          fn('active');
        });
        await Promise.resolve();
      });
      expect(screen.queryByTestId('platform-policy-block')).toBeNull();
      expect(screen.getByText('Home')).toBeTruthy();
      await act(async () => {
        resolve(
          policy({ maintenance: { active: true, message: 'Maintenance' } }),
        );
        await Promise.resolve();
      });
      expect(await screen.findByText('Maintenance')).toBeTruthy();
    } finally {
      await view.unmount();
    }
  });
  it('uses installed identity, applies maintenance on foreground and rechecks incoming links', async () => {
    let mounts = 0;
    let unmounts = 0;
    function Child() {
      useEffect(() => {
        mounts++;
        return () => {
          unmounts++;
        };
      }, []);
      return <Text>Existing route</Text>;
    }
    const view = await render(
      <PlatformPolicyBoundary route="/(customer)/home">
        <Child />
      </PlatformPolicyBoundary>,
    );
    try {
      await waitFor(() => {
        expect(usePlatformPolicy.getState().phase).toBe('ready');
      });
      expect(mock.load).toHaveBeenCalledWith(
        'android',
        '2.0.0',
        expect.objectContaining({ build: '77' }),
      );
      expect(screen.queryByTestId('platform-policy-block')).toBeNull();
      mock.load.mockResolvedValue(
        policy({
          maintenance: { active: true, message: 'Scheduled maintenance' },
        }),
      );
      await act(async () => {
        mock.apps.forEach((fn) => {
          fn('background');
        });
        mock.apps.forEach((fn) => {
          fn('active');
        });
        await Promise.resolve();
      });
      expect(screen.getByText('Scheduled maintenance')).toBeTruthy();
      expect(screen.getByTestId('platform-policy-content').props.style).toEqual(
        expect.arrayContaining([{ display: 'none' }]),
      );
      expect(mounts).toBe(1);
      expect(unmounts).toBe(0);
      mock.load.mockResolvedValue(policy());
      await act(async () => {
        mock.links.forEach((fn) => {
          fn();
        });
        await Promise.resolve();
      });
      expect(screen.queryByTestId('platform-policy-block')).toBeNull();
      expect(screen.getByText('Existing route')).toBeTruthy();
    } finally {
      await view.unmount();
    }
    expect(unmounts).toBe(1);
    expect(mock.apps.size).toBe(0);
    expect(mock.links.size).toBe(0);
  });
  it('returns to sign in on an availability outage without presenting an error card', async () => {
    mock.load.mockRejectedValueOnce(new Error('synthetic outage'));
    const view = await render(
      <PlatformPolicyBoundary route="/(host)/withdrawal">
        <Text>Withdrawal</Text>
      </PlatformPolicyBoundary>,
    );
    try {
      await waitFor(() => {
        expect(mock.replace).toHaveBeenCalledWith('/(auth)/login');
      });
      expect(usePlatformPolicy.getState().phase).toBe('error');
      expect(() => screen.getByText('Could not check availability')).toThrow();
    } finally {
      await view.unmount();
    }
  });
  it('keeps the sign-in recovery route available during an outage', async () => {
    mock.load.mockRejectedValue(new Error('synthetic outage'));
    const view = await render(
      <PlatformPolicyBoundary route="/(auth)/login">
        <Text>Sign in form</Text>
      </PlatformPolicyBoundary>,
    );
    try {
      await waitFor(() => {
        expect(usePlatformPolicy.getState().phase).toBe('error');
      });
      expect(screen.getByText('Sign in form')).toBeTruthy();
      expect(mock.replace).not.toHaveBeenCalled();
    } finally {
      await view.unmount();
    }
  });
  it('opens only the validated update destination and reports a failed open', async () => {
    const url =
      'https://play.google.com/store/apps/details?id=com.example.synthetic';
    mock.load.mockResolvedValue(
      policy({
        update: {
          required: true,
          minimumVersion: '3.0.0',
          minimumBuild: '78',
          url,
        },
      }),
    );
    mock.open.mockRejectedValue(new Error('unavailable'));
    const view = await render(
      <PlatformPolicyBoundary route="/(customer)/home">
        <Text>Home</Text>
      </PlatformPolicyBoundary>,
    );
    try {
      expect(await screen.findByText('Update required')).toBeTruthy();
      void fireEvent.press(screen.getByText('Open update'));
      await screen.findByText(
        'The app store could not be opened. Please try again.',
      );
      expect(mock.open).toHaveBeenCalledWith(url);
      expect(
        screen.getByText(
          'The app store could not be opened. Please try again.',
        ),
      ).toBeTruthy();
    } finally {
      await view.unmount();
    }
  });
  it('keeps an accepted call accessible during maintenance and a configuration outage', async () => {
    useLiveCallStore.getState().setActive({
      acceptedAt: '2026-12-05T00:00:00.000Z',
      appId: 'synthetic',
      channelName: 'synthetic',
      peerDisplayName: 'Synthetic',
      peerId: 'host',
      requestedAt: '2026-12-05T00:00:00.000Z',
      ringDurationSeconds: 30,
      sessionId: '2ce85052-7d61-45a7-a6b0-a2b3592f72a1',
      state: 'ACTIVE_VOICE',
      token: 'synthetic',
      userId: 'caller',
    });
    mock.load.mockRejectedValue(new Error('synthetic outage'));
    let setRoute!: (route: string) => void;
    function Navigator() {
      const [route, changeRoute] = React.useState('/call/voice');
      setRoute = changeRoute;
      return (
        <PlatformPolicyBoundary route={route}>
          <Text>Call controls</Text>
        </PlatformPolicyBoundary>
      );
    }
    const view = await render(<Navigator />);
    try {
      await waitFor(() => {
        expect(usePlatformPolicy.getState().phase).toBe('error');
      });
      expect(screen.queryByTestId('platform-policy-block')).toBeNull();
      expect(mock.replace).not.toHaveBeenCalled();
      await act(async () => {
        setRoute('/(customer)/home');
        await Promise.resolve();
      });
      await waitFor(() => {
        expect(mock.replace).toHaveBeenCalledWith('/call/voice');
      });
      await act(async () => {
        setRoute('/call/voice');
        await Promise.resolve();
      });
      mock.load.mockResolvedValue(
        policy({ maintenance: { active: true, message: 'Maintenance' } }),
      );
      await act(async () => {
        mock.links.forEach((fn) => {
          fn();
        });
        await Promise.resolve();
      });
      expect(screen.queryByTestId('platform-policy-block')).toBeNull();
      expect(screen.getByText('Call controls')).toBeTruthy();
    } finally {
      await view.unmount();
    }
  });
});
