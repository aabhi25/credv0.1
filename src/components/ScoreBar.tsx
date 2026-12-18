/** Where a credit score sits on the 300–900 scale. */
export function ScoreBar({ score }: { score: number }) {
  const pct = Math.min(100, Math.max(0, ((score - 300) / 600) * 100));
  return (
    <div className="mt-3">
      <div className="relative h-2 rounded-full bg-gradient-to-r from-rose-400 via-amber-300 to-emerald-500">
        <span
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-navy-900 shadow"
          style={{ left: `${pct}%` }}
        />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-slate-400">
        <span>300</span>
        <span>900</span>
      </div>
    </div>
  );
}
