import { redirect } from 'next/navigation';

// The old dashboard prototype now lives at /analytics.
export default function DashboardPage() {
  redirect('/analytics');
}
