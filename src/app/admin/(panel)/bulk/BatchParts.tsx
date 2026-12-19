import { BATCH_STATUS_LABELS, type BatchCounts, type BatchStatus } from "@/lib/bulk/constants";

const STATUS_STYLES: Record<BatchStatus, string> = {
  UPLOADING: "bg-amber-50 text-amber-800",
  READY: "bg-sky-50 text-sky-700",
  RUNNING: "bg-navy-50 text-navy-700",
  PAUSED: "bg-amber-50 text-amber-800",
  DONE: "bg-emerald-50 text-emerald-700",
  STOPPED: "bg-slate-100 text-slate-700",
};

export function BatchStatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[status as BatchStatus] ?? "bg-slate-100 text-slate-700"}`}>
      {status === "RUNNING" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-navy-600" />}
      {BATCH_STATUS_LABELS[status as BatchStatus] ?? status}
    </span>
  );
}

/** Checked so far out of all to check, with eligible, not eligible and failed as coloured parts. */
export function BatchProgress({ counts, size = "sm" }: { counts: BatchCounts; size?: "sm" | "lg" }) {
  const toCheck = counts.done + counts.pending;
  const pct = (n: number) => (toCheck ? `${(n / toCheck) * 100}%` : "0%");
  const fresh = { approved: counts.approved, declined: counts.declined, failed: counts.failed };
  // Reused results aren't part of this run's progress.
  const doneShare = toCheck ? counts.done / toCheck : 0;
  const total = fresh.approved + fresh.declined + fresh.failed || 1;
  return (
    <div className={`flex overflow-hidden rounded-full bg-slate-100 ${size === "lg" ? "h-2.5" : "h-1.5"}`}>
      <div className="bg-emerald-500" style={{ width: `${doneShare * (fresh.approved / total) * 100}%` }} />
      <div className="bg-rose-400" style={{ width: `${doneShare * (fresh.declined / total) * 100}%` }} />
      <div className="bg-amber-400" style={{ width: `${doneShare * (fresh.failed / total) * 100}%` }} />
      <span className="sr-only">{pct(counts.done)} checked</span>
    </div>
  );
}
