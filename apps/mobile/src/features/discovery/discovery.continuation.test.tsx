import React, { act, useEffect, useState } from 'react';
import { focusManager, onlineManager } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAuthStore, useAuthStore } from '@/store/auth.store';
import {
  discoveryContinuationDelayMs,
  usePacedDiscoveryContinuation,
} from './discovery.continuation';

type Options = Parameters<typeof usePacedDiscoveryContinuation>[0];
let update: (options: Partial<Options>) => void;
let waiting = false;
let view: Awaited<ReturnType<typeof render>> | undefined;
function Harness({ options }: { options: Options }) {
  const [current, setCurrent] = useState(options);
  const currentWaiting = usePacedDiscoveryContinuation(current);
  useEffect(() => {
    update = (changes) => {
      setCurrent((old) => ({ ...old, ...changes }));
    };
    waiting = currentWaiting;
  }, [currentWaiting]);
  return null;
}
const advance = async (milliseconds: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });
};
describe('paced automatic discovery continuation', () => {
  let load: ReturnType<typeof vi.fn<Options['fetchNextPage']>>;
  beforeEach(() => {
    vi.useFakeTimers();
    resetAuthStore();
    useAuthStore.setState({ sessionId: 'caller-A' });
    focusManager.setFocused(true);
    onlineManager.setOnline(true);
    load = vi.fn<Options['fetchNextPage']>().mockResolvedValue({});
  });
  afterEach(async () => {
    await view?.unmount();
    view = undefined;
    focusManager.setFocused(undefined);
    onlineManager.setOnline(true);
    resetAuthStore();
    vi.useRealTimers();
  });
  async function mount(options?: Partial<Options>) {
    view = await render(
      <Harness
        options={{
          enabled: true,
          sessionId: 'caller-A',
          identity: 'scope-A',
          cursor: 'cursor-A',
          fetchNextPage: load,
          ...options,
        }}
      />,
    );
  }

  it('waits one second per committed continuation and never overlaps the same page', async () => {
    await mount();
    expect(waiting).toBe(true);
    await advance(discoveryContinuationDelayMs - 1);
    expect(load).not.toHaveBeenCalled();
    await advance(1);
    expect(load).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledWith({ cancelRefetch: false });
    await advance(5000);
    expect(load).toHaveBeenCalledOnce();
    act(() => {
      update({ cursor: 'cursor-B' });
    });
    await advance(discoveryContinuationDelayMs - 1);
    expect(load).toHaveBeenCalledOnce();
    await advance(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('uses the current callback without postponing a waiting cursor on unrelated renders', async () => {
    await mount();
    await advance(500);
    const updated = vi.fn<Options['fetchNextPage']>().mockResolvedValue({});
    act(() => {
      update({ fetchNextPage: updated });
    });
    await advance(discoveryContinuationDelayMs - 500);
    expect(updated).toHaveBeenCalledOnce();
    expect(load).not.toHaveBeenCalled();
  });

  it.each(['background', 'offline'])(
    'cancels while %s and resumes with a fresh delay',
    async (state) => {
      await mount();
      await advance(500);
      act(() => {
        if (state === 'background') focusManager.setFocused(false);
        else onlineManager.setOnline(false);
      });
      expect(waiting).toBe(false);
      await advance(5000);
      expect(load).not.toHaveBeenCalled();
      act(() => {
        if (state === 'background') focusManager.setFocused(true);
        else onlineManager.setOnline(true);
      });
      await advance(discoveryContinuationDelayMs - 1);
      expect(load).not.toHaveBeenCalled();
      await advance(1);
      expect(load).toHaveBeenCalledOnce();
    },
  );

  it('cancels when a screen blurs or a fetch/error makes continuation ineligible', async () => {
    await mount();
    await advance(500);
    act(() => {
      update({ enabled: false });
    });
    await advance(5000);
    expect(load).not.toHaveBeenCalled();
    act(() => {
      update({ enabled: true });
    });
    await advance(discoveryContinuationDelayMs);
    expect(load).toHaveBeenCalledOnce();
  });

  it('cancels the prior filter/cursor callback before scheduling its replacement', async () => {
    await mount();
    await advance(500);
    const replacement = vi.fn().mockResolvedValue({});
    act(() => {
      update({
        identity: 'scope-B',
        cursor: 'cursor-B',
        fetchNextPage: replacement,
      });
    });
    await advance(discoveryContinuationDelayMs - 1);
    expect(load).not.toHaveBeenCalled();
    expect(replacement).not.toHaveBeenCalled();
    await advance(1);
    expect(replacement).toHaveBeenCalledOnce();
    expect(load).not.toHaveBeenCalled();
  });

  it('does not send an old accounts scheduled request even before React commits a new identity', async () => {
    await mount();
    useAuthStore.setState({ sessionId: 'caller-B' });
    await advance(discoveryContinuationDelayMs);
    expect(load).not.toHaveBeenCalled();
    act(() => {
      update({ sessionId: 'caller-B', identity: 'scope-B' });
    });
    await advance(discoveryContinuationDelayMs);
    expect(load).toHaveBeenCalledOnce();
  });

  it.each([{ sessionId: null }, { cursor: null }, { cursor: undefined }])(
    'does not schedule without an account and continuation %#',
    async (options) => {
      await mount(options);
      expect(waiting).toBe(false);
      await advance(5000);
      expect(load).not.toHaveBeenCalled();
    },
  );

  it('removes its timer on unmount', async () => {
    await mount();
    await view?.unmount();
    view = undefined;
    await advance(5000);
    expect(load).not.toHaveBeenCalled();
  });
});
