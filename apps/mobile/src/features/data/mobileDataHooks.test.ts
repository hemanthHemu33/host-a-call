import { describe, expect, it, vi } from 'vitest';

import { queryKeys } from '@connecto/domain';

vi.mock('../finance/finance.adapters', () => ({
  loadCallerWallet: vi.fn().mockResolvedValue({
    balance: { amountPaise: 1_500, currency: 'INR' },
    customerId: 'caller_1',
    id: 'wallet_1',
  }),
  loadWalletTransactions: vi.fn().mockResolvedValue([]),
}));

import {
  formatMoney,
  mobileDataIds,
  mobileDataLoaders,
} from './mobileDataHooks';

describe('mobile service-backed data hooks', () => {
  it('keeps stable ids and query keys for modules not migrated yet', () => {
    expect(queryKeys.wallet.detail(mobileDataIds.customerId)).toEqual([
      'wallet',
      'customer_1',
    ]);
    expect(queryKeys.host.dashboard(mobileDataIds.hostId)).toEqual([
      'host',
      'dashboard',
      'host_anjali',
    ]);
  });

  it('loads the migrated wallet through the authenticated API adapter', async () => {
    await expect(mobileDataLoaders.hosts()).resolves.toHaveLength(500);
    await expect(mobileDataLoaders.hosts()).resolves.toContainEqual(
      expect.objectContaining({
        availability: 'online',
        displayName: 'Anjali',
        id: 'host_anjali',
      }),
    );
    await expect(mobileDataLoaders.wallet()).resolves.toMatchObject({
      balance: { amountPaise: 1_500, currency: 'INR' },
      customerId: 'caller_1',
    });
    await expect(mobileDataLoaders.hostDashboard()).resolves.toMatchObject({
      host: { id: mobileDataIds.hostId },
    });
  });

  it('formats money consistently for mobile screens', () => {
    expect(formatMoney({ amountPaise: 25000, currency: 'INR' })).toBe('₹250');
  });
});
