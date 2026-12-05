import type { PullTotals } from "@/lib/bureau-pulls";

/** Total pulls and how many returned a report, no credit file, or an error. */
export function PullSummary({ totals, label }: { totals: PullTotals; label: string }) {
  const tiles = [
    { name: "Total pulls", value: totals.total, tone: "text-slate-900" },
    { name: "Report received", value: totals.REPORT, tone: "text-emerald-700" },
    { name: "No credit file", value: totals.NO_RECORD, tone: "text-slate-700" },
    { name: "Errors", value: totals.ERROR, tone: totals.ERROR ? "text-rose-700" : "text-slate-700" },
  ];
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {tiles.map((t, i) => (
          <div key={t.name} className={`rounded-lg px-3 py-2.5 ${i === 0 ? "bg-navy-50" : "bg-slate-50"}`}>
            <div className="text-xs text-slate-500">{t.name}</div>
            <div className={`mt-0.5 text-xl font-semibold tabular-nums ${t.tone}`}>{t.value.toLocaleString("en-IN")}</div>
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-500">
        {label}
        {totals.testEnvironment > 0 &&
          ` · includes ${totals.testEnvironment.toLocaleString("en-IN")} made with test (sandbox or UAT) credentials`}
      </p>
    </div>
  );
}
