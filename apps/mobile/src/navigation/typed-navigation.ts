import type { Href, useRouter } from 'expo-router';

import { appRoutes, getRouteDefinition, type AppRoutePath } from './routes';

export type AppNavigationTarget =
  | string
  | {
      pathname: string;
      params?: Record<string, string>;
    };

type Router = Pick<ReturnType<typeof useRouter>, 'push' | 'replace'>;

export const resolveAppHref = (
  target: AppNavigationTarget,
  fallback: AppRoutePath = appRoutes.invalidLink.path,
): Href => {
  const pathname = (
    typeof target === 'string' ? target : target.pathname
  ).split(/[?#]/, 1)[0];
  const route = getRouteDefinition(pathname);
  if (!route) return fallback;

  const requiredParams = [...route.path.matchAll(/\[([^\]]+)\]/g)].map(
    (match) => match[1],
  );
  if (typeof target === 'string') {
    if (requiredParams.length > 0 && pathname === route.path) return fallback;
  } else if (
    pathname === route.path &&
    requiredParams.some((name) => !target.params?.[name]?.trim())
  ) {
    return fallback;
  }

  // The route manifest validates the path and required dynamic segments; Expo's
  // generated Href union cannot infer that relationship from runtime data.
  return target as Href;
};

export const pushAppRoute = (
  router: Pick<Router, 'push'>,
  target: AppNavigationTarget,
) => {
  router.push(resolveAppHref(target));
};

export const replaceAppRoute = (
  router: Pick<Router, 'replace'>,
  target: AppNavigationTarget,
  fallback?: AppRoutePath,
) => {
  router.replace(resolveAppHref(target, fallback));
};
