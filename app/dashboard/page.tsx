export default function DashboardPage() {
  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-neutral-500">
          Track your food, symptoms, and insights over time.
        </p>
      </div>

      {/* Top Actions */}
      <div className="flex gap-3">
        <button className="px-4 py-2 rounded bg-black text-white text-sm">
          Upload Food Entry
        </button>
        <button className="px-4 py-2 rounded border text-sm">
          Log Symptoms
        </button>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-3 gap-4">
        {/* Feed */}
        <div className="col-span-2 space-y-4">
          <div className="border rounded p-4 bg-white">
            <h2 className="font-medium mb-2">Recent Entries</h2>

            <div className="space-y-3">
              {/* Placeholder entries */}
              <div className="p-3 border rounded">
                🍜 Ramen — 2 hours ago
              </div>
              <div className="p-3 border rounded">
                🥗 Salad — Yesterday
              </div>
              <div className="p-3 border rounded">
                🍕 Pizza — 2 days ago
              </div>
            </div>
          </div>

          {/* Timeline placeholder */}
          <div className="border rounded p-4 bg-white h-48">
            <h2 className="font-medium mb-2">Timeline</h2>
            <div className="text-sm text-neutral-500">
              (future: scrollable correlation timeline)
            </div>
          </div>
        </div>

        {/* Right Panel */}
        <div className="space-y-4">
          <div className="border rounded p-4 bg-white">
            <h2 className="font-medium mb-2">AI Insights</h2>
            <p className="text-sm text-neutral-500">
              Upload entries to generate insights.
            </p>
          </div>

          <div className="border rounded p-4 bg-white">
            <h2 className="font-medium mb-2">Mood Summary</h2>
            <p className="text-sm text-neutral-500">
              (future: symptom trends over time)
            </p>
          </div>

          <div className="border rounded p-4 bg-white">
            <h2 className="font-medium mb-2">Food Triggers</h2>
            <p className="text-sm text-neutral-500">
              (future: correlation results)
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}