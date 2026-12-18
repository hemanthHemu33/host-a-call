import { describe, expect, it } from 'vitest';

import { appRoutes } from '@/navigation/routes';

import { resolveLegacySamvadHref } from './navigation.routes';

describe('retained Samvad screens', () => {
  it('maps sign-in and account paths into the active route tree', () => {
    expect(resolveLegacySamvadHref('/sign-in')).toBe(appRoutes.authLogin.path);
    expect(resolveLegacySamvadHref('/account', 'CALLER')).toBe(
      appRoutes.customerProfile.path,
    );
    expect(resolveLegacySamvadHref('/account', 'HOST')).toBe(
      appRoutes.hostProfile.path,
    );
  });

  it('sends unsupported legacy destinations to the invalid-link screen', () => {
    expect(resolveLegacySamvadHref('/sessions', 'CALLER')).toBe(
      appRoutes.invalidLink.path,
    );
  });
});
