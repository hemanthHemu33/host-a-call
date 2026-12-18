import { appRoutes } from '@/navigation/routes';
import { resolveAppHref } from '@/navigation/typed-navigation';

type LegacyRole = 'CALLER' | 'HOST' | null;

export const resolveLegacySamvadHref = (
  path: string,
  role: LegacyRole = null,
) => {
  if (path === '/sign-in') return appRoutes.authLogin.path;
  if (path === '/account') {
    return role === 'HOST'
      ? appRoutes.hostProfile.path
      : appRoutes.customerProfile.path;
  }
  if (path === '/edit-profile') {
    return role === 'HOST'
      ? appRoutes.hostProfileEdit.path
      : appRoutes.customerProfileEdit.path;
  }
  return resolveAppHref(path);
};
