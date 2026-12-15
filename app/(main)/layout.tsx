import { JournalProvider } from 'app/_lib/journal';
import { DemoBanner } from './demo-banner';
import { Nav } from './nav';

export default function MainLayout({ children }: { children: React.ReactNode }) {
  return (
    <JournalProvider>
      <div className="flex h-dvh flex-col bg-sand-50 text-sand-900">
        <Nav />
        <DemoBanner />
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</main>
      </div>
    </JournalProvider>
  );
}
