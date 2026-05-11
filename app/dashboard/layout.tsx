import Link from 'next/link';

const navItems = ['Dashboard', 'Capture', 'Insights', 'History', 'Settings'];

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <div className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-4 lg:flex-row lg:items-center lg:justify-between lg:px-6">
          <Link href="/dashboard" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-md bg-neutral-950 text-sm font-semibold text-white">
              BL
            </div>
            <div>
              <div className="text-lg font-semibold leading-tight">Bitelog</div>
              <div className="text-xs text-neutral-500">Food, symptoms, and signals</div>
            </div>
          </Link>
          <nav className="flex gap-1 overflow-x-auto text-sm">
            {navItems.map((item) => (
              <a
                key={item}
                href={item === 'Dashboard' ? '/dashboard' : `#${item.toLowerCase()}`}
                className={`rounded-md px-3 py-2 font-medium ${
                  item === 'Dashboard'
                    ? 'bg-neutral-950 text-white'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'
                }`}
              >
                {item}
              </a>
            ))}
          </nav>
        </div>
      </div>
      <main className="px-4 py-6 lg:px-6">{children}</main>
    </div>
  );
}
