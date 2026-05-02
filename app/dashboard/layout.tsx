 
 export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex bg-neutral-50 text-neutral-900">
      {/* Sidebar */}
      <aside className="w-64 border-r bg-white p-4">
        <div className="text-xl font-semibold mb-6">BiteLog</div>

        <nav className="space-y-2 text-sm">
          <div className="p-2 rounded hover:bg-neutral-100 cursor-pointer">
            Dashboard
          </div>
          <div className="p-2 rounded hover:bg-neutral-100 cursor-pointer">
            Upload Food
          </div>
          <div className="p-2 rounded hover:bg-neutral-100 cursor-pointer">
            Insights
          </div>
          <div className="p-2 rounded hover:bg-neutral-100 cursor-pointer">
            History
          </div>
        </nav>
      </aside>

      {/* Main content */}
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}