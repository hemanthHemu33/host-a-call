import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text, View } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

const { api, router } = vi.hoisted(() => ({
  api: { callerDetail: vi.fn(), hostDetail: vi.fn(), active: vi.fn() },
  router: { replace: vi.fn(), push: vi.fn() },
}));

vi.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ sessionId: 'call-1' }),
  useRouter: () => router,
}));
vi.mock('@/components/layout', () => ({ ScrollScreen: View }));
vi.mock('@/components/ui', () => ({ BackHeader: View }));
vi.mock('@/components/ui/surfaces', () => ({
  Card: View,
  EmptyState: View,
  ErrorState: View,
  Skeleton: View,
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: (selector: (state: { role: string }) => string) =>
    selector({ role: 'host' }),
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  withSamvadTokenRefresh: async (
    operation: (token: string) => Promise<unknown>,
  ) => ({
    result: await operation('host-token'),
  }),
}));
vi.mock('@/features/auth/samvad-auth.api', () => ({
  getSamvadCallHistoryDetail: api.callerDetail,
  getSamvadHostCallHistoryDetail: api.hostDetail,
}));
vi.mock('./voice-call.api', () => ({ getActiveCall: api.active }));
vi.mock('./CallReportComposer', () => ({
  CallReportComposer: ({
    context,
    onSubmitted,
    onSupport,
  }: {
    context: { reportedUserId: string; reportedUserName: string };
    onSubmitted: () => void;
    onSupport?: () => void;
  }) => (
    <View>
      <Text>{context.reportedUserName}</Text>
      <Text>{context.reportedUserId}</Text>
      <Text>{onSupport ? 'Support available' : 'No support action'}</Text>
      <Pressable onPress={onSubmitted}>
        <Text>Submit report</Text>
      </Pressable>
    </View>
  ),
}));

import { CallReportScreen } from './CallReportScreen';

describe('host call report', () => {
  it('gets the reported caller from the host-owned call and returns to host details', async () => {
    api.hostDetail.mockResolvedValue({
      sessionId: 'call-1',
      peerId: 'caller-1',
      peerDisplayName: 'Caller',
      voiceSeconds: 60,
      videoSeconds: 0,
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    await render(
      <QueryClientProvider client={client}>
        <CallReportScreen />
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Caller')).toBeTruthy();
    expect(screen.getByText('caller-1')).toBeTruthy();
    expect(screen.getByText('No support action')).toBeTruthy();
    expect(api.hostDetail).toHaveBeenCalledWith(
      'host-token',
      'call-1',
      expect.any(AbortSignal),
    );
    expect(api.callerDetail).not.toHaveBeenCalled();
    expect(api.active).not.toHaveBeenCalled();
    void fireEvent.press(screen.getByText('Submit report'));
    expect(router.replace).toHaveBeenCalledWith({
      pathname: '/(host)/calls/[callId]',
      params: { callId: 'call-1' },
    });
  });
});
