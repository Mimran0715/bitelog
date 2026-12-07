import Link from 'next/link';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh bg-sand-50 text-sand-900">
      {/* Brand panel */}
      <aside className="relative hidden w-[42%] flex-col justify-between overflow-hidden bg-sand-900 p-10 text-sand-50 lg:flex">
        <Link href="/" className="text-xl font-semibold tracking-tight">
          bite<span className="text-clay-400">log</span>
        </Link>
        <div className="relative z-10 max-w-md">
          <p className="text-3xl font-semibold leading-tight tracking-tight">
            Notice how food makes you feel.
          </p>
          <p className="mt-4 text-sand-300">
            Log a meal in seconds with a sentence or a photo. Check in on your skin, sleep and energy.
            See the patterns over time.
          </p>
        </div>
        <p className="relative z-10 text-sm text-sand-400">A food journal that stays out of your way.</p>
        <div
          aria-hidden
          className="absolute -bottom-32 -right-24 h-96 w-96 rounded-full bg-clay-600/30 blur-3xl"
        />
        <div aria-hidden className="absolute -left-20 top-1/3 h-64 w-64 rounded-full bg-honey/10 blur-3xl" />
      </aside>

      {/* Form */}
      <main className="flex flex-1 flex-col px-6 py-8 sm:px-10">
        <Link href="/" className="text-lg font-semibold tracking-tight lg:invisible">
          bite<span className="text-clay-600">log</span>
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</div>
      </main>
    </div>
  );
}
