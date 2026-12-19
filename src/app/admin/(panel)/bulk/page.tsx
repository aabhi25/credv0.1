import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Card, CardHeader, PageIntro } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { summarizeCounts } from "@/lib/bulk/constants";
import { db } from "@/lib/db";
import { programAvailability } from "@/lib/eligibility";
import { formatDateTime } from "@/lib/format";
import { needsIncome } from "@/lib/validation";
import { BatchProgress, BatchStatusBadge } from "./BatchParts";
import { NewBulkUpload } from "./NewBulkUpload";

export const dynamic = "force-dynamic";

const SHOWN = 100;
const n = (v: number) => v.toLocaleString("en-IN");

export default async function BulkPage({ searchParams }: { searchParams: Promise<{ program?: string }> }) {
  const { organizationId } = await requireAdmin();
  const sp = await searchParams;
  const [programs, batches] = await Promise.all([
    db.program.findMany({ where: { organizationId }, orderBy: { name: "asc" } }),
    db.bulkBatch.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: SHOWN,
      include: { program: { select: { name: true } }, createdBy: { select: { name: true } } },
    }),
  ]);
  const groups = batches.length
    ? await db.bulkRow.groupBy({ by: ["batchId", "status", "result"], where: { batchId: { in: batches.map((b) => b.id) } }, _count: { _all: true } })
    : [];
  const countsOf = (id: string) =>
    summarizeCounts(groups.filter((g) => g.batchId === id).map((g) => ({ status: g.status, result: g.result, count: g._count._all })));
  const choices = await Promise.all(
    programs.map(async (p) => {
      const availability = await programAvailability(p);
      return { id: p.id, name: p.name, needsIncome: needsIncome(p), blocked: availability.ok ? null : availability.reason };
    }),
  );

  return (
    <div className="space-y-6">
      {batches.some((b) => b.status === "RUNNING") && <AutoRefresh />}
      <PageIntro>
        Check up to 1,00,000 applicants from one file. Checks run in the background on the server, so you can close this page
        and come back.
      </PageIntro>

      <Card>
        <CardHeader title="New bulk check" subtitle="Upload a CSV; you'll review it before anything is sent to the bureau" />
        <NewBulkUpload programs={choices} initialProgram={sp.program} />
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Uploads" subtitle={batches.length === SHOWN ? `Latest ${SHOWN}` : undefined} />
        {batches.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No bulk checks yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {batches.map((b) => {
              const c = countsOf(b.id);
              return (
                <li key={b.id}>
                  <Link href={`/admin/bulk/${b.id}`} className="group flex items-center gap-4 px-5 py-3 hover:bg-navy-50/50">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium text-navy-900 group-hover:underline">{b.fileName}</span>
                        <BatchStatusBadge status={b.status} />
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {b.program.name} · {n(b.total)} rows · {b.createdBy?.name ?? "a removed account"} · {formatDateTime(b.createdAt)}
                      </div>
                    </div>
                    {["RUNNING", "PAUSED", "DONE", "STOPPED"].includes(b.status) && (
                      <div className="hidden w-64 shrink-0 sm:block">
                        <BatchProgress counts={c} />
                        <div className="mt-1 flex justify-between text-xs tabular-nums text-slate-500">
                          <span>
                            {n(c.done)} of {n(c.done + c.pending)} checked
                          </span>
                          <span className="text-emerald-700">{n(c.approved)} eligible</span>
                        </div>
                      </div>
                    )}
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 group-hover:text-navy-700" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
