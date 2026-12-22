import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  auth: { sessionId: 'host-a', role: 'host' },
  version: 1,
  send: vi.fn<(online: boolean) => Promise<{ presence: string }>>(),
}));
vi.mock('@/store/auth.store', () => ({
  useAuthStore: { getState: () => state.auth },
}));
vi.mock('@/features/auth/samvad-session.storage', () => ({
  getSamvadSessionVersion: () => state.version,
}));
vi.mock('./voice-call.api', () => ({ setLiveHostPresence: state.send }));

describe('host availability restoration', () => {
  beforeEach(() => {
    state.auth = { sessionId: 'host-a', role: 'host' };
    state.version = 1;
    vi.resetModules();
    state.send
      .mockReset()
      .mockImplementation((online) =>
        Promise.resolve({ presence: online ? 'ONLINE' : 'OFFLINE' }),
      );
  });
  it('defaults online and preserves a host-selected offline state across reconnects', async () => {
    const { updateHostAvailability } = await import('./host-availability');
    await updateHostAvailability('host-a');
    await updateHostAvailability('host-a', false);
    await updateHostAvailability('host-a');
    expect(state.send.mock.calls.map(([online]) => online)).toEqual([
      true,
      false,
      false,
    ]);
  });
  it('defaults online again when a fresh app session starts', async () => {
    const { updateHostAvailability } = await import('./host-availability');
    await updateHostAvailability('host-a', false);
    state.version += 1;
    await updateHostAvailability('host-a');
    expect(state.send.mock.calls.map(([online]) => online)).toEqual([
      false,
      true,
    ]);
  });

  it('defaults online when the app process is started again', async () => {
    const first = await import('./host-availability');
    await first.updateHostAvailability('host-a', false);
    vi.resetModules();
    const restarted = await import('./host-availability');
    await restarted.updateHostAvailability('host-a');
    expect(state.send.mock.calls.map(([online]) => online)).toEqual([
      false,
      true,
    ]);
  });
  it('applies a manual offline change after an in-flight restore', async () => {
    const { updateHostAvailability } = await import('./host-availability');
    let finish!: (value: { presence: string }) => void;
    state.send.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const restore = updateHostAvailability('host-a');
    await vi.waitFor(() => {
      expect(state.send).toHaveBeenCalledTimes(1);
    });
    const offline = updateHostAvailability('host-a', false);
    finish({ presence: 'ONLINE' });
    await Promise.all([restore, offline]);
    expect(state.send.mock.calls.map(([online]) => online)).toEqual([
      true,
      false,
    ]);
  });
  it('does not apply an old host update after an account change', async () => {
    const { updateHostAvailability } = await import('./host-availability');
    state.auth.sessionId = 'host-b';
    await expect(updateHostAvailability('host-a', true)).rejects.toThrow(
      'session changed',
    );
    expect(state.send).not.toHaveBeenCalled();
  });

  it('does not reset the new host offline choice when a stale host retries', async () => {
    const { updateHostAvailability } = await import('./host-availability');
    state.auth.sessionId = 'host-b';
    await updateHostAvailability('host-b', false);
    await expect(updateHostAvailability('host-a')).rejects.toThrow(
      'session changed',
    );
    await updateHostAvailability('host-b');
    expect(state.send.mock.calls.map(([online]) => online)).toEqual([
      false,
      false,
    ]);
  });

  it('does not let an old stalled session block a new host', async () => {
    const { updateHostAvailability } = await import('./host-availability');
    let finish!: (value: { presence: string }) => void;
    state.send.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const old = updateHostAvailability('host-a');
    const cancelled = expect(old).rejects.toThrow('session changed');
    await vi.waitFor(() => {
      expect(state.send).toHaveBeenCalledTimes(1);
    });
    state.auth.sessionId = 'host-b';
    state.version += 1;
    await updateHostAvailability('host-b');
    finish({ presence: 'ONLINE' });
    await cancelled;
    expect(state.send).toHaveBeenCalledTimes(2);
  });
});
