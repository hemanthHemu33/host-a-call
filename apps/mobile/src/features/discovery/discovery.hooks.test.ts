import { describe, expect, it } from 'vitest';

import { createApiError, FrontendApiError } from '@connecto/domain';

import {
  discoveryApiFilters,
  shouldRetryDiscoveryHome,
} from './discovery.hooks';
import { defaultDiscoveryFilters } from './discovery.models';

describe('discovery Home retries', () => {
  it('sends every existing Home filter to the server', () => {
    expect(discoveryApiFilters(defaultDiscoveryFilters, null)).toEqual({});
    expect(
      discoveryApiFilters(
        {
          language: 'Hindi',
          rank: 'diamond',
          newHostsOnly: true,
          onlineOnly: true,
          topRated: true,
        },
        'Friendship',
      ),
    ).toEqual({
      language: 'Hindi',
      hostLevel: 'ELITE',
      newHostsOnly: true,
      onlineOnly: true,
      minRating: 4.7,
      intent: 'Friendship',
    });
  });
  it('retries transient failures twice without retrying authentication failures', () => {
    const transient = new FrontendApiError(
      createApiError({
        code: 'server',
        message: 'Try again.',
        retryable: true,
      }),
    );
    const unauthorized = new FrontendApiError(
      createApiError({ code: 'unauthorized', message: 'Sign in again.' }),
    );

    expect(shouldRetryDiscoveryHome(0, transient)).toBe(true);
    expect(shouldRetryDiscoveryHome(1, transient)).toBe(true);
    expect(shouldRetryDiscoveryHome(2, transient)).toBe(false);
    expect(shouldRetryDiscoveryHome(0, unauthorized)).toBe(false);
  });
});
