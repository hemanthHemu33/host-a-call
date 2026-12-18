import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-router', () => ({ useRouter: () => ({}) }));
vi.mock('./notification-permission', () => ({
  useDeviceNotificationPermission: () => ({}),
}));

import { hostNotificationTarget } from './HostNotificationScreens';
import type { AccountNotification } from './notifications.api';

const notification = {
  id: '507f1f77bcf86cd799439010',
  recipientId: '507f1f77bcf86cd799439012',
  category: 'platform',
  title: 'Host level decreased',
  body: 'Level update',
  destination: 'rank-change',
  resourceId: '507f1f77bcf86cd799439011',
  createdAtIso: '2026-11-19T00:00:00.000Z',
  readAtIso: null,
} as AccountNotification;

describe('Host rank notification routing', () => {
  it('opens the saved event when present and stays in the inbox without an event ID', () => {
    expect(hostNotificationTarget(notification)).toEqual({
      pathname: '/(host)/rank-events/[eventId]',
      params: { eventId: notification.resourceId },
    });
    expect(hostNotificationTarget({ ...notification, resourceId: null })).toBe(
      '/(host)/notifications',
    );
  });

  it('opens the owned payout detail when a withdrawal notification has an ID', () => {
    expect(
      hostNotificationTarget({
        ...notification,
        destination: 'payouts',
        resourceId: 'p_1',
      }),
    ).toEqual({
      pathname: '/(host)/withdrawals/[payoutId]',
      params: { payoutId: 'p_1' },
    });
    expect(
      hostNotificationTarget({
        ...notification,
        destination: 'payouts',
        resourceId: null,
      }),
    ).toBe('/(host)/withdrawal');
  });
});
