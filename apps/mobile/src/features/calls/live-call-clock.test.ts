import { describe, expect, it } from 'vitest';
import { formatLiveCallElapsed } from './live-call-clock';

describe('live call elapsed time', () => {
  it('uses the server clock and advances from receipt without using device clock as the start', () => {
    expect(
      formatLiveCallElapsed(
        '2026-01-01T00:00:00Z',
        '2026-01-01T00:01:04Z',
        1000,
        4000,
      ),
    ).toBe('01:07');
    expect(
      formatLiveCallElapsed(
        '2026-01-01T00:00:00Z',
        '2026-01-01T01:01:04Z',
        1000,
        4000,
      ),
    ).toBe('1:01:07');
  });
  it('handles skew and invalid data safely', () => {
    expect(
      formatLiveCallElapsed(
        '2026-01-01T00:00:10Z',
        '2026-01-01T00:00:00Z',
        2000,
        1000,
      ),
    ).toBe('00:00');
    expect(
      formatLiveCallElapsed('bad', '2026-01-01T00:00:00Z', 0, 0),
    ).toBeNull();
  });
});
