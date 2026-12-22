import { CustomerSupportCenterScreen } from '@/features/customer/CustomerAccountScreens';
import { useAuthStore } from '@/store/auth.store';

export default function SupportRoute() {
  const customerId = useAuthStore((state) => state.sessionId);
  return <CustomerSupportCenterScreen key={customerId ?? 'signed-out'} />;
}
