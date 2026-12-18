import { CustomerSupportCenterScreen } from '@/features/customer/CustomerAccountScreens';
import { useAuthStore } from '@/store/auth.store';

export default function HostSupportRoute() {
  const hostId = useAuthStore((state) => state.sessionId);
  return (
    <CustomerSupportCenterScreen key={hostId ?? 'signed-out'} role="host" />
  );
}
