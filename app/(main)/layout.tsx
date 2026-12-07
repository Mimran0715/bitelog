import { auth } from 'app/auth';
import { Nav } from './nav';
import type { NavUser } from './account-menu';

async function currentUser(): Promise<NavUser | null> {
  try {
    const session = await auth();
    const email = session?.user?.email;
    return email ? { email, name: session.user?.name ?? null } : null;
  } catch {
    return null; // e.g. AUTH_SECRET missing in local dev: render signed out
  }
}

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh flex-col bg-sand-50 text-sand-900">
      <Nav user={await currentUser()} />
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
    </div>
  );
}
