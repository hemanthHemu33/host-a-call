import { describe, expect, it, vi } from 'vitest';
import type { Href } from 'expo-router';

import { appRoutes } from './routes';
import {
  pushAppRoute,
  replaceAppRoute,
  resolveAppHref,
} from './typed-navigation';

describe('typed navigation boundary', () => {
  it('requires generated route types and rejects invalid destinations', () => {
    const valid = {
      pathname: appRoutes.customerSupportTicket.path,
      params: { ticketId: 'ticket-1' },
    } satisfies Href;
    const unknown = '/__missing_route__';
    const incomplete = { pathname: appRoutes.customerSupportTicket.path };
    // @ts-expect-error Generated routes must reject an unknown internal path.
    const invalidPath: Href = unknown;
    // @ts-expect-error Generated routes must require the dynamic ticket ID.
    const missingParameter: Href = incomplete;
    void invalidPath;
    void missingParameter;

    expect(resolveAppHref(appRoutes.bootstrap.path)).toBe(
      appRoutes.bootstrap.path,
    );
    expect(resolveAppHref(valid)).toEqual(valid);
    expect(resolveAppHref(unknown)).toBe(appRoutes.invalidLink.path);
    expect(resolveAppHref(incomplete)).toBe(appRoutes.invalidLink.path);
  });

  it('accepts a declared route and its required dynamic parameter', () => {
    expect(resolveAppHref(appRoutes.customerHome.path)).toBe(
      appRoutes.customerHome.path,
    );
    expect(
      resolveAppHref({
        pathname: appRoutes.customerSupportTicket.path,
        params: { ticketId: 'ticket-1' },
      }),
    ).toEqual({
      pathname: appRoutes.customerSupportTicket.path,
      params: { ticketId: 'ticket-1' },
    });
    expect(resolveAppHref('/link/support-ticket/ticket-1')).toBe(
      '/link/support-ticket/ticket-1',
    );
  });

  it('keeps unknown or incomplete navigation away from the router', () => {
    expect(resolveAppHref('/sign-in')).toBe(appRoutes.invalidLink.path);
    expect(resolveAppHref(appRoutes.customerSupportTicket.path)).toBe(
      appRoutes.invalidLink.path,
    );
    expect(
      resolveAppHref({
        pathname: appRoutes.customerSupportTicket.path,
        params: { ticketId: '' },
      }),
    ).toBe(appRoutes.invalidLink.path);
  });

  it('passes only resolved destinations to Expo Router', () => {
    const router = { push: vi.fn(), replace: vi.fn() };
    pushAppRoute(router, '/link/support-ticket/ticket-1');
    replaceAppRoute(router, '/outdated', appRoutes.customerHome.path);
    expect(router.push).toHaveBeenCalledWith('/link/support-ticket/ticket-1');
    expect(router.replace).toHaveBeenCalledWith(appRoutes.customerHome.path);
  });
});
