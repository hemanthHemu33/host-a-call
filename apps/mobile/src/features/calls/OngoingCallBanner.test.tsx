import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { View } from 'react-native';

const test = vi.hoisted(() => ({
  push: vi.fn(),
  auth: { sessionId: 'account', role: 'customer', accountStatus: 'active' },
  call: { active: { state: 'ACTIVE_VOICE' }, media: { state: 'ACTIVE_VOICE' } },
}));
vi.mock('expo-router', () => ({ useRouter: () => ({ push: test.push }) }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0 }),
}));
vi.mock('lucide-react-native', () => ({ Phone: View }));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: typeof test.auth) => unknown) =>
    selector(test.auth),
}));
vi.mock('./voice-call.state', () => ({
  useLiveCallStore: (selector: (state: typeof test.call) => unknown) =>
    selector(test.call),
}));

import { OngoingCallBanner } from './OngoingCallBanner';

describe('ongoing call banner', () => {
  beforeEach(() => {
    test.push.mockClear();
    test.auth.sessionId = 'account';
    test.auth.accountStatus = 'active';
    test.call.active.state = 'ACTIVE_VOICE';
    test.call.media.state = 'ACTIVE_VOICE';
  });

  it('returns the customer to the active call', async () => {
    await render(<OngoingCallBanner route="/(customer)/home" />);
    void fireEvent.press(
      screen.getByRole('button', { name: 'Return to ongoing call' }),
    );
    expect(test.push).toHaveBeenCalledWith('/call/voice');
  });

  it('keeps the return action available while viewing legal documents', async () => {
    await render(<OngoingCallBanner route="/legal/terms" />);
    void fireEvent.press(screen.getByTestId('ongoing-call-return'));
    expect(test.push).toHaveBeenCalledWith('/call/voice');
  });

  it('does not show on the call screen, after logout, or after a call ends', async () => {
    const view = await render(<OngoingCallBanner route="/call/voice" />);
    expect(screen.queryByTestId('ongoing-call-return')).toBeNull();
    test.auth.sessionId = null as unknown as string;
    await view.unmount();
    const utils = await render(<OngoingCallBanner route="/(customer)/home" />);
    expect(screen.queryByTestId('ongoing-call-return')).toBeNull();
    test.auth.sessionId = 'account';
    test.call.active.state = 'ENDED';
    await utils.unmount();
    await render(<OngoingCallBanner route="/(customer)/home" />);
    expect(screen.queryByTestId('ongoing-call-return')).toBeNull();
  });
});
