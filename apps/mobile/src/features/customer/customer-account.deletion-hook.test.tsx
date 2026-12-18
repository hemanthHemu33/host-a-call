import React, { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const requestDeleteAccount = vi.hoisted(() => vi.fn());
vi.mock('./customer-account.adapters', () => ({
  customerAccountAdapter: { requestDeleteAccount },
}));

import { useRequestDeleteAccountMutation } from './customer-account.hooks';

describe('Caller deletion mutation', () => {
  beforeEach(() => requestDeleteAccount.mockReset());

  it('submits the reviewed balances and clears the session only after confirmed closure', async () => {
    const onDeleted = vi.fn().mockResolvedValue(undefined);
    requestDeleteAccount.mockResolvedValue({
      deleted: true,
      forfeitedCashPaise: 1500,
      forfeitedPromotionalPaise: 400,
      deletedAtIso: '2026-11-17T00:00:00.000Z',
    });
    const client = new QueryClient({
      defaultOptions: { mutations: { retry: false } },
    });
    let mutation!: ReturnType<typeof useRequestDeleteAccountMutation>;
    function Harness() {
      mutation = useRequestDeleteAccountMutation('caller-1', onDeleted);
      return null;
    }
    await render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    );
    await act(async () => {
      await mutation.mutateAsync({ cashPaise: 1500, promotionalPaise: 400 });
    });
    expect(requestDeleteAccount).toHaveBeenCalledWith('caller-1', {
      cashPaise: 1500,
      promotionalPaise: 400,
    });
    expect(onDeleted).toHaveBeenCalledOnce();
  });
});
