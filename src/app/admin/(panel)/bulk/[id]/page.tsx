import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, Download } from "lucide-react";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Card, CardHeader, Chip, secondaryLinkClass } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { batchCounts } from "@/lib/bulk/batches";
import { DEFAULT_PARALLEL, pullsFor, RECENT_DAYS, timeLeft } from "@/lib/bulk/constants";
import { BUREAU_LABELS, type BureauCode } from "@/lib/bureaus";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { BatchProgress, BatchStatusBadge } from "../BatchParts";
import { batchRowPage, ROW_FILTERS, rowFilter } from "../rows";
import { BatchRows } from "./BatchRows";
import { DiscardUpload, ReviewStart, RunControls } from "./BatchControls";

export const dynamic = "force-dynamic";

const n = (v: number) => v.toLocaleString("en-IN");
const PACE_MINUTES = 5;

/** Rows checked a minute lately: over the last few minutes, or since the first of them if more recent. */
async function recentPace(batchId: string): Promise<number> {
  const since = new Date(Date.now() - PACE_MINUTES * 60_000);
  const { _count, _min } = await db.bulkRow.aggregate({
    where: { batchId, checkedAt: { gte: since } },
    _count: { _all: true },
    _min: { checkedAt: true },
  });
  if (!_count._all || !_min.checkedAt) return 0;
  const minutes = Math.max((Date.now() - _min.checkedAt.getTime()) / 60_000, 0.25);
  return _count._all / minutes;
}

/** Typical seconds per bureau call for the organization, from its latest pulls. */
async function secondsPerCall(organizationId: string): Promise<number | null> {
  const recent = await db.bureauPull.findMany({
    where: { organizationId, outcome: { not: "ERROR" } },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { latencyMs: true },
  });
  if (recent.length < 5) return null;
  const sorted = recent.map((p) => p.latencyMs).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] / 1000;
}

export default async function BatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ filter?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const filter = rowFilter((await searchParams).filter);
  const batch = await db.bulkBatch.findFirst({
    where: { id, organizationId: admin.organizationId },
    include: { program: { select: { name: true, bureau: true } }, createdBy: { select: { name: true } } },
  });
  if (!batch) notFound();

  const bureau = BUREAU_LABELS[batch.program.bureau as BureauCode] ?? batch.program.bureau;
  const counts = await batchCounts(batch.id);
  const started = !["UPLOADING", "READY"].includes(batch.status);
  const running = batch.status === "RUNNING";
  const [first, fixable, pace, perCall, ahead] = await Promise.all([
    batch.status === "UPLOADING" ? null : batchRowPage(batch.id, filter, null),
    db.bulkRow.count({ where: { batchId: batch.id, status: "INVALID", input: { not: null } } }),
    running ? recentPace(batch.id) : 0,
    batch.status === "READY" ? secondsPerCall(admin.organizationId) : null,
    // One batch per organization runs at a time; later ones wait their turn.
    running && batch.startedAt
      ? db.bulkBatch.findFirst({
          where: { organizationId: admin.organizationId, status: "RUNNING", id: { not: batch.id }, startedAt: { lt: batch.startedAt } },
          orderBy: { startedAt: "asc" },
          select: { fileName: true },
        })
      : null,
  ]);
  const toCheck = counts.done + counts.pending;
  const percent = toCheck ? Math.floor((counts.done / toCheck) * 100) : 0;
  const perMinute = pace;
  const parallel = batch.parallel || DEFAULT_PARALLEL;
  const estimateFor = (pulls: number) => (perCall ? timeLeft(pulls, (60 / perCall) * parallel) : null);
  const download = (kind: string) => `/admin/bulk/${batch.id}/download?kind=${kind}`;

  return (
    <div className="space-y-6">
      {running && <AutoRefresh />}
      <div>
        <Link href="/admin/bulk" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-navy-800">
          <ArrowLeft className="h-4 w-4" /> Bulk checks
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-semibold text-slate-900">{batch.fileName}</h1>
          <BatchStatusBadge status={batch.status} />
        </div>
        <p className="mt-1 text-sm text-slate-500">
          {batch.program.name} · {n(batch.total)} rows · uploaded by {batch.createdBy?.name ?? "a removed account"} on {formatDateTime(batch.createdAt)}
          {batch.consentAt && <> · consent confirmed {formatDateTime(batch.consentAt)}</>}
        </p>
      </div>

      {batch.status === "UPLOADING" && (
        <Card className="space-y-3 p-5">
          <p className="text-sm text-slate-700">
            This upload didn&apos;t finish: {n(counts.invalid + counts.duplicate + counts.recent + counts.pending)} of {n(batch.total)} rows arrived. Nothing
            was sent to the bureau. Discard it and upload the file again.
          </p>
          <DiscardUpload batchId={batch.id} />
        </Card>
      )}

      {batch.status === "READY" && (
        <Card>
          <CardHeader title="Review before starting" subtitle={`Nothing has been sent to ${bureau} yet`} />
          <div className="space-y-5 p-5">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
              <Stat label="Rows in the file" value={n(batch.total)} />
              <Stat label="Couldn't be read" value={n(counts.invalid)} tone={counts.invalid ? "amber" : undefined} />
              <Stat label="Same PAN earlier in the file" value={n(counts.duplicate)} />
              <Stat label={`Checked in the last ${RECENT_DAYS} days`} value={n(counts.recent)} />
            </dl>
            {counts.invalid > 0 && (
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-amber-800">
                <AlertTriangle className="h-4 w-4" /> {n(counts.invalid)} row{counts.invalid === 1 ? "" : "s"} won&apos;t be checked.
                <a href={download("fix")} className="font-medium underline underline-offset-2">
                  Download them with the reasons
                </a>
                to fix and upload separately.
              </p>
            )}
            <ReviewStart
              batchId={batch.id}
              bureau={bureau}
              recent={counts.recent}
              pullsIfReuse={pullsFor(counts, true)}
              pullsIfNot={pullsFor(counts, false)}
              estimate={{ reuse: estimateFor(pullsFor(counts, true)), noReuse: estimateFor(pullsFor(counts, false)) }}
            />
          </div>
        </Card>
      )}

      {started && (
        <Card className="space-y-4 p-5">
          {batch.status === "PAUSED" && (
            <div className="flex gap-2.5 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <p>{batch.pauseReason ? `Paused: ${batch.pauseReason}` : "Paused. Nothing more is sent until you resume."}</p>
            </div>
          )}
          <div>
            <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-slate-700">
                <span className="text-lg font-semibold tabular-nums text-slate-900">{n(counts.done)}</span> of {n(toCheck)} checked ({percent}%)
              </p>
              <p className="text-xs text-slate-500">
                {running && perMinute > 0 && <>{n(Math.round(perMinute))} a minute · {timeLeft(counts.pending, perMinute)} left</>}
                {running && perMinute === 0 && (ahead ? `Queued: starts when ${ahead.fileName} finishes` : "Starting…")}
                {batch.finishedAt && <>Finished {formatDateTime(batch.finishedAt)}</>}
              </p>
            </div>
            <BatchProgress counts={counts} size="lg" />
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="Eligible" value={n(counts.approved)} tone="emerald" />
            <Stat label="Not eligible" value={n(counts.declined)} tone="rose" />
            <Stat label="Failed" value={n(counts.failed)} tone={counts.failed ? "amber" : undefined} />
            <Stat label="Earlier results used" value={n(batch.reuseRecent ? counts.recent : 0)} />
            <Stat label="Couldn't be read" value={n(counts.invalid)} />
            <Stat label="Skipped" value={n(counts.duplicate + counts.cancelled)} />
          </dl>
          {(running || batch.status === "PAUSED") && (
            <RunControls batchId={batch.id} status={batch.status} parallel={parallel} canSetSpeed={admin.viewingAsSuperadmin} pending={counts.pending} />
          )}
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <a href={download("results")} className={secondaryLinkClass}>
              <Download className="h-4 w-4" /> Download results
            </a>
            {fixable > 0 && (
              <a href={download("fix")} className={secondaryLinkClass}>
                <Download className="h-4 w-4" /> Rows to fix ({n(fixable)})
              </a>
            )}
          </div>
        </Card>
      )}

      {first && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900">{started ? "Rows" : "Rows that won't be sent as they are"}</h2>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(ROW_FILTERS).map(([key, label]) => (
                <Chip key={key} href={key === "all" ? "?" : `?filter=${key}`} active={filter === key}>
                  {label}
                </Chip>
              ))}
            </div>
          </div>
          <BatchRows key={filter} batchId={batch.id} filter={filter} first={first} />
          {running && <p className="border-t border-slate-100 px-5 py-2.5 text-xs text-slate-500">Rows appear here once checked. Reload to see the latest.</p>}
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "emerald" | "rose" | "amber" }) {
  const color = { emerald: "text-emerald-700", rose: "text-rose-700", amber: "text-amber-700" }[tone ?? "emerald"];
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={`mt-0.5 text-base font-semibold tabular-nums ${tone ? color : "text-slate-900"}`}>{value}</dd>
    </div>
  );
}
