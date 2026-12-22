import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ start: vi.fn(), stop: vi.fn() }));
vi.mock('react-native', () => ({
  AppState: { currentState: 'active' },
  NativeModules: { ConnectoCallForeground: native },
  Platform: { OS: 'android' },
}));

describe('Android ongoing-call service', () => {
  beforeEach(() => {
    vi.resetModules();
    native.start.mockReset().mockResolvedValue(undefined);
    native.stop.mockReset().mockResolvedValue(undefined);
  });

  it('allows background video only after the current call service confirms startup', async () => {
    const service = await import('./call-foreground-service');
    expect(service.canContinueCallVideo('call-a')).toBe(false);
    expect(
      await service.startCallForegroundService('call-a', true, () => true),
    ).toBe(true);
    expect(native.start).toHaveBeenCalledWith(true);
    expect(service.canContinueCallVideo('call-a')).toBe(true);
    expect(service.canContinueCallVideo('call-b')).toBe(false);
    service.stopCallForegroundService();
    expect(service.canContinueCallVideo('call-a')).toBe(false);
  });

  it('does not keep a late start alive after call shutdown', async () => {
    const service = await import('./call-foreground-service');
    let finish!: () => void;
    native.start.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const start = service.startCallForegroundService(
      'call-a',
      true,
      () => true,
    );
    await Promise.resolve();
    service.stopCallForegroundService();
    finish();
    expect(await start).toBe(false);
    expect(service.canContinueCallVideo('call-a')).toBe(false);
    expect(native.stop).toHaveBeenCalled();
  });

  it('fails closed if the service cannot start', async () => {
    const service = await import('./call-foreground-service');
    native.start.mockRejectedValue(new Error('denied'));
    expect(
      await service.startCallForegroundService('call-a', true, () => true),
    ).toBe(false);
    expect(service.canContinueCallVideo('call-a')).toBe(false);
  });
});
