import React, { act, useState } from 'react';
import {
  QueryClient,
  QueryClientProvider,
  notifyManager,
  useQuery,
} from '@tanstack/react-query';
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const focusCallbacks = vi.hoisted(() => new Set<() => void>());
vi.mock('expo-router', async () => {
  const { useEffect } = await import('react');
  return {
    useFocusEffect: (callback: () => void) => {
      useEffect(() => {
        focusCallbacks.add(callback);
        callback();
        return () => {
          focusCallbacks.delete(callback);
        };
      }, [callback]);
    },
  };
});

import { useFocusedQueryRefresh } from './focused-query';

const load = vi.fn<() => Promise<string>>();
let client: QueryClient;
let view: Awaited<ReturnType<typeof render>> | undefined;
function Probe({ enabled = true }: { enabled?: boolean }) {
  const [active, setActive] = useState(enabled);
  const query = useQuery({
    queryKey: ['focus-test'],
    queryFn: load,
    enabled: active,
  });
  useFocusedQueryRefresh(query, ['focus-test']);
  return (
    <>
      <Text>{query.data ?? (query.isError ? 'Failed' : 'Pending')}</Text>
      <Pressable
        onPress={() => {
          setActive(false);
        }}
      >
        <Text>Disable query</Text>
      </Pressable>
    </>
  );
}
const element = (enabled: boolean) => (
  <QueryClientProvider client={client}>
    <Probe enabled={enabled} />
  </QueryClientProvider>
);
async function mount(enabled = true) {
  view = await render(element(enabled));
}
async function focus() {
  await act(async () => {
    for (const callback of focusCallbacks) callback();
    await Promise.resolve();
  });
}

describe('navigation query freshness', () => {
  beforeEach(() => {
    notifyManager.setNotifyFunction((callback) => {
      act(callback);
    });
    load.mockReset().mockResolvedValue('Saved data');
    client = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: 30_000, gcTime: Infinity },
      },
    });
  });
  afterEach(async () => {
    await view?.unmount();
    view = undefined;
    await client.cancelQueries();
    client.clear();
    expect(focusCallbacks.size).toBe(0);
    notifyManager.setNotifyFunction((callback) => {
      callback();
    });
  });

  it('keeps fresh cached data through initial and repeated focus without transport', async () => {
    client.setQueryData(['focus-test'], 'Fresh cached data');
    await mount();
    expect(await screen.findByText('Fresh cached data')).toBeTruthy();
    await focus();
    await focus();
    expect(load).not.toHaveBeenCalled();
  });

  it('joins a pending initial read across repeated focus instead of restarting it', async () => {
    let complete!: (value: string) => void;
    load.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    await mount();
    await focus();
    await focus();
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => {
      complete('Loaded once');
      await Promise.resolve();
    });
    expect(await screen.findByText('Loaded once')).toBeTruthy();
  });

  it('waits for focus after becoming stale and coalesces repeated refreshes', async () => {
    client.setQueryData(['focus-test'], 'Old cached data');
    let complete!: (value: string) => void;
    load.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    await mount();
    await act(async () => {
      await client.invalidateQueries({ refetchType: 'none' });
    });
    expect(load).not.toHaveBeenCalled();
    await focus();
    await focus();
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => {
      complete('New server data');
      await Promise.resolve();
    });
    expect(await screen.findByText('New server data')).toBeTruthy();
    await focus();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reads expired cache age at focus without waiting for an observer render', async () => {
    client.setQueryData(['focus-test'], 'Fresh cached data');
    await mount();
    expect(load).not.toHaveBeenCalled();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31_000);
    try {
      await focus();
      expect(load).toHaveBeenCalledTimes(1);
    } finally {
      clock.mockRestore();
    }
    expect(await screen.findByText('Saved data')).toBeTruthy();
  });

  it('retries a failed read when focus returns and keeps the existing data flow', async () => {
    load.mockRejectedValueOnce(new Error('Temporary failure'));
    await mount();
    expect(await screen.findByText('Failed')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
    await focus();
    expect(await screen.findByText('Saved data')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('does not force an initially disabled stale query to fetch', async () => {
    client.setQueryData(['focus-test'], 'Cached data');
    await client.invalidateQueries({ refetchType: 'none' });
    await mount(false);
    await focus();
    expect(load).not.toHaveBeenCalled();
  });

  it('uses the latest disabled state without registering another focus callback', async () => {
    await mount();
    expect(await screen.findByText('Saved data')).toBeTruthy();
    void fireEvent.press(screen.getByText('Disable query'));
    await act(async () => {
      await client.invalidateQueries({ refetchType: 'none' });
    });
    expect(focusCallbacks.size).toBe(1);
    await focus();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('removes the focus callback on unmount and performs no later read', async () => {
    await mount();
    await waitFor(() => {
      expect(load).toHaveBeenCalledTimes(1);
    });
    await view?.unmount();
    view = undefined;
    expect(focusCallbacks.size).toBe(0);
    await client.invalidateQueries({ refetchType: 'none' });
    await focus();
    expect(load).toHaveBeenCalledTimes(1);
  });
});
