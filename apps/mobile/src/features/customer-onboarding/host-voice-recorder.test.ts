import { describe, expect, it, vi } from 'vitest';
import { releaseHostVoiceRecorder } from './host-voice-recorder';

describe('host voice recorder cleanup', () => {
  it('stops an active recording before restoring playback mode', async () => {
    const events: string[] = [];
    const ref = { current: true };
    await releaseHostVoiceRecorder(
      ref,
      () => {
        events.push('stop');
        return Promise.resolve();
      },
      () => {
        events.push('playback');
        return Promise.resolve();
      },
    );
    expect(events).toEqual(['stop', 'playback']);
    expect(ref.current).toBe(false);
  });

  it('restores playback when the native recorder was already released', async () => {
    const restore = vi.fn().mockResolvedValue(undefined);
    await releaseHostVoiceRecorder(
      { current: true },
      () => Promise.reject(new Error('released')),
      restore,
    );
    expect(restore).toHaveBeenCalledOnce();
  });
});
