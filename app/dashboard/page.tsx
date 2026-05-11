import { insights, mealEntries, placeholderTables, weeklyTrend } from './mock-data';

const statCards = [
  { label: 'Meals analyzed', value: '48', delta: '+12 this week', color: 'bg-emerald-500' },
  { label: 'Avg energy', value: '7.3', delta: '+0.8 vs last week', color: 'bg-sky-500' },
  { label: 'Sleep flags', value: '3', delta: 'mostly late dinners', color: 'bg-rose-500' },
  { label: 'Protein avg', value: '31g', delta: 'per logged meal', color: 'bg-amber-500' },
];

const questionnaire = [
  { label: 'Mood', value: 7, hint: 'calm, positive' },
  { label: 'Energy', value: 8, hint: 'steady' },
  { label: 'Digestion', value: 6, hint: 'mild fullness' },
  { label: 'Sleep readiness', value: 7, hint: 'no caffeine noted' },
];

function ScoreBar({ value }: { value: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-neutral-200">
      <div className="h-full rounded-full bg-neutral-950" style={{ width: `${value * 10}%` }} />
    </div>
  );
}

function MacroBar({
  protein,
  carbs,
  fat,
}: {
  protein: number;
  carbs: number;
  fat: number;
}) {
  const total = protein + carbs + fat;

  return (
    <div className="flex h-2 overflow-hidden rounded-full bg-neutral-200">
      <div className="bg-emerald-500" style={{ width: `${(protein / total) * 100}%` }} />
      <div className="bg-sky-500" style={{ width: `${(carbs / total) * 100}%` }} />
      <div className="bg-amber-500" style={{ width: `${(fat / total) * 100}%` }} />
    </div>
  );
}

export default function DashboardPage() {
  const latestMeal = mealEntries[0];

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
      <section className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="rounded-lg border border-neutral-200 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="text-sm font-medium text-emerald-700">AI food journal prototype</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-normal text-neutral-950">
                Understand what you ate and how it made you feel.
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-neutral-600">
                Capture a meal photo, let the vision pipeline identify food components, then
                connect the meal to mood, sleep, digestion, and energy trends.
              </p>
            </div>
            <div className="grid min-w-48 grid-cols-2 gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm">
              <div>
                <div className="text-neutral-500">Model</div>
                <div className="font-medium">Vision + LLM</div>
              </div>
              <div>
                <div className="text-neutral-500">Storage</div>
                <div className="font-medium">Mock tables</div>
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {statCards.map((stat) => (
              <div key={stat.label} className="rounded-lg border border-neutral-200 bg-white p-4">
                <div className={`mb-4 h-1.5 w-12 rounded-full ${stat.color}`} />
                <div className="text-sm text-neutral-500">{stat.label}</div>
                <div className="mt-1 text-2xl font-semibold">{stat.value}</div>
                <div className="mt-2 text-xs text-neutral-500">{stat.delta}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-neutral-200 bg-neutral-950 p-5 text-white shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Quick capture</h2>
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs text-neutral-200">
              Draft entry
            </span>
          </div>
          <div className="mt-4 rounded-lg border border-white/10 bg-white/5 p-4">
            <div className="flex aspect-[4/3] items-center justify-center rounded-md bg-[radial-gradient(circle_at_35%_35%,#f7d38b_0_18%,transparent_19%),radial-gradient(circle_at_62%_45%,#78c6a3_0_14%,transparent_15%),radial-gradient(circle_at_50%_62%,#f28f70_0_17%,transparent_18%),linear-gradient(135deg,#f7f0dc,#d7eee6)]">
              <div className="rounded-full bg-white/90 px-4 py-2 text-sm font-medium text-neutral-900 shadow-sm">
                Meal preview
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="flex cursor-pointer items-center justify-center rounded-md bg-white px-3 py-2 text-sm font-medium text-neutral-950">
                Take photo
                <input className="sr-only" type="file" accept="image/*" capture="environment" />
              </label>
              <label className="flex cursor-pointer items-center justify-center rounded-md border border-white/20 px-3 py-2 text-sm font-medium text-white">
                Attach image
                <input className="sr-only" type="file" accept="image/*" />
              </label>
            </div>
          </div>
          <ol className="mt-4 space-y-2 text-sm text-neutral-300">
            <li>1. OCR reads labels, menus, or visible packaging.</li>
            <li>2. Vision detects ingredients, portions, and likely preparation.</li>
            <li>3. LLM normalizes the result into structured meal records.</li>
          </ol>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.35fr_0.9fr]">
        <div className="space-y-6">
          <div className="rounded-lg border border-neutral-200 bg-white p-5 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold">Recent food analysis</h2>
                <p className="text-sm text-neutral-500">Placeholder rows for the future database-backed feed.</p>
              </div>
              <button className="rounded-md bg-neutral-950 px-4 py-2 text-sm font-medium text-white">
                New meal entry
              </button>
            </div>

            <div className="mt-5 space-y-4">
              {mealEntries.map((entry, index) => (
                <article key={entry.id} className="rounded-lg border border-neutral-200 p-4">
                  <div className="grid gap-4 md:grid-cols-[9rem_1fr]">
                    <div className="flex aspect-square items-center justify-center rounded-md bg-neutral-100">
                      <div
                        className={`h-20 w-20 rounded-full ${
                          index === 0
                            ? 'bg-emerald-300'
                            : index === 1
                              ? 'bg-rose-300'
                              : 'bg-sky-300'
                        } shadow-inner`}
                      />
                    </div>
                    <div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <h3 className="font-semibold text-neutral-950">{entry.meal}</h3>
                          <p className="text-sm text-neutral-500">
                            {entry.time} · {entry.imageLabel} · {entry.confidence}% confidence
                          </p>
                        </div>
                        <span className="w-fit rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
                          analyzed
                        </span>
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {entry.components.map((component) => (
                          <span
                            key={component}
                            className="rounded-full border border-neutral-200 px-3 py-1 text-xs text-neutral-700"
                          >
                            {component}
                          </span>
                        ))}
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-4">
                        <div>
                          <div className="text-xs text-neutral-500">Calories</div>
                          <div className="font-semibold">{entry.calories}</div>
                        </div>
                        <div>
                          <div className="text-xs text-neutral-500">Protein</div>
                          <div className="font-semibold">{entry.protein}g</div>
                        </div>
                        <div>
                          <div className="text-xs text-neutral-500">Carbs</div>
                          <div className="font-semibold">{entry.carbs}g</div>
                        </div>
                        <div>
                          <div className="text-xs text-neutral-500">Fat</div>
                          <div className="font-semibold">{entry.fat}g</div>
                        </div>
                      </div>
                      <div className="mt-3">
                        <MacroBar protein={entry.protein} carbs={entry.carbs} fat={entry.fat} />
                      </div>
                      <p className="mt-3 text-sm text-neutral-600">{entry.notes}</p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-neutral-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Placeholder database view</h2>
            <p className="mt-1 text-sm text-neutral-500">
              Mock rows only. This shows the data shape without connecting to a database.
            </p>
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              {Object.entries(placeholderTables).map(([tableName, rows]) => (
                <div key={tableName} className="overflow-hidden rounded-lg border border-neutral-200">
                  <div className="border-b border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-medium">
                    {tableName}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[32rem] text-left text-xs">
                      <tbody>
                        {rows.map((row, rowIndex) => (
                          <tr key={`${tableName}-${rowIndex}`} className="border-b border-neutral-100 last:border-b-0">
                            {row.map((cell) => (
                              <td
                                key={cell}
                                className={`px-3 py-2 ${
                                  rowIndex === 0 ? 'font-medium text-neutral-950' : 'text-neutral-600'
                                }`}
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <aside className="space-y-6">
          <div className="rounded-lg border border-neutral-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Post-meal check-in</h2>
            <p className="mt-1 text-sm text-neutral-500">
              Questionnaire values connect meal records to symptoms and recovery signals.
            </p>
            <div className="mt-5 space-y-4">
              {questionnaire.map((item) => (
                <div key={item.label}>
                  <div className="mb-2 flex items-center justify-between text-sm">
                    <span className="font-medium">{item.label}</span>
                    <span className="text-neutral-500">
                      {item.value}/10 · {item.hint}
                    </span>
                  </div>
                  <ScoreBar value={item.value} />
                </div>
              ))}
            </div>
            <div className="mt-5 rounded-lg bg-neutral-50 p-4">
              <label className="text-sm font-medium" htmlFor="meal-notes">
                Notes after {latestMeal.meal}
              </label>
              <textarea
                id="meal-notes"
                className="mt-2 min-h-24 w-full resize-none rounded-md border border-neutral-200 bg-white p-3 text-sm outline-none focus:border-neutral-950"
                defaultValue="Felt full but focused. No headache or cravings after lunch."
              />
            </div>
          </div>

          <div className="rounded-lg border border-neutral-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Weekly signals</h2>
            <div className="mt-5 space-y-3">
              {weeklyTrend.map((day) => (
                <div key={day.day} className="grid grid-cols-[2.5rem_1fr] items-center gap-3 text-sm">
                  <div className="font-medium text-neutral-500">{day.day}</div>
                  <div className="grid gap-1">
                    <div className="h-2 rounded-full bg-neutral-100">
                      <div className="h-full rounded-full bg-sky-500" style={{ width: `${day.energy}%` }} />
                    </div>
                    <div className="h-2 rounded-full bg-neutral-100">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${day.mood}%` }} />
                    </div>
                    <div className="h-2 rounded-full bg-neutral-100">
                      <div className="h-full rounded-full bg-violet-500" style={{ width: `${day.sleep}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-3 text-xs text-neutral-500">
              <span>Energy</span>
              <span>Mood</span>
              <span>Sleep</span>
            </div>
          </div>

          <div className="rounded-lg border border-neutral-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">AI insights</h2>
            <div className="mt-4 space-y-3">
              {insights.map((insight) => (
                <div key={insight.title} className="rounded-lg border border-neutral-200 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-sm font-semibold">{insight.title}</h3>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                        insight.tone === 'positive'
                          ? 'bg-emerald-50 text-emerald-700'
                          : insight.tone === 'watch'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-sky-50 text-sky-700'
                      }`}
                    >
                      {insight.signal}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-neutral-600">{insight.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}
