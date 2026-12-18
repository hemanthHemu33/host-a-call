import { render, waitFor } from '@testing-library/react-native';
import { View } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  auth: { sessionId: null as string | null, role: 'host' },
  getInitialDeepLink: vi.fn(),
  push: vi.fn(),
  subscribeToDeepLinks: vi.fn(),
}));

vi.mock('expo-router', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: (select: (state: typeof mocks.auth) => unknown) =>
    select(mocks.auth),
}));
vi.mock('@/utils/defer', () => ({
  runAfterInitialRender: (callback: () => void) => {
    callback();
    return { cancel: vi.fn() };
  },
}));
vi.mock('@/navigation/typed-navigation', () => ({
  pushAppRoute: (_router: unknown, link: string) => {
    mocks.push(link);
  },
}));
vi.mock('./customer-account.native', () => ({
  customerNotificationNativeBridge: {
    getInitialDeepLink: mocks.getInitialDeepLink,
    subscribeToDeepLinks: mocks.subscribeToDeepLinks,
  },
}));

import { useCustomerNotificationRoutingBoundary } from './customer-notification-routing';

function Harness() {
  useCustomerNotificationRoutingBoundary();
  return <View />;
}

describe('cold-start notification routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.sessionId = null;
    mocks.auth.role = 'host';
    mocks.getInitialDeepLink.mockResolvedValue('/call/incoming');
    mocks.subscribeToDeepLinks.mockReturnValue(vi.fn());
  });

  it('waits for a restored Host session before opening the incoming call', async () => {
    const view = await render(<Harness />);
    expect(mocks.getInitialDeepLink).not.toHaveBeenCalled();
    await view.unmount();
    mocks.auth.sessionId = 'host-session';
    await render(<Harness />);
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith('/call/incoming');
    });
  });

  it('does not open a Host call route for a Caller session', async () => {
    mocks.auth.sessionId = 'caller-session';
    mocks.auth.role = 'customer';
    await render(<Harness />);
    await waitFor(() => {
      expect(mocks.getInitialDeepLink).toHaveBeenCalled();
    });
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it('opens a later incoming call while ignoring duplicate delivery of the same tap', async () => {
    mocks.auth.sessionId = 'host-session';
    mocks.getInitialDeepLink.mockResolvedValue(null);
    await render(<Harness />);
    const listener = mocks.subscribeToDeepLinks.mock.calls[0]?.[0] as (
      link: string,
    ) => void;
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000);
    try {
      listener('/call/incoming');
      listener('/call/incoming');
      expect(mocks.push).toHaveBeenCalledTimes(1);
      now.mockReturnValue(3_000);
      listener('/call/incoming');
      expect(mocks.push).toHaveBeenCalledTimes(2);
    } finally {
      now.mockRestore();
    }
  });
});
