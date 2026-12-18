import { useEffect } from 'react';
import { usePolicyFeature } from '@/features/platform-policy/platform-policy.state';

export const useRouteAnalytics = (pathname: string) => {
  const enabled = usePolicyFeature('analyticsEnabled');
  useEffect(() => {
    if (!enabled) return;
    void pathname;
  }, [pathname, enabled]);
};
