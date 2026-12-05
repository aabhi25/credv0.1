import Link from "next/link";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { PullSummary } from "@/components/PullSummary";
import { Card, CardHeader, Chip, PageIntro } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import {
  environmentLabel,
  errorLabel,
  OUTCOME_LABELS,
  pullsByDay,
  pullTotals,
  SOURCE_LABELS,
  type PullOutcome,
  type PullSource,
} from "@/lib/bureau-pulls";
import { BUREAU_LABELS, type BureauCode } from "@/lib/bureaus";
import { createdIn, describeRange, parseDateRange, rangeQuery } from "@/lib/date-range";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;
const OUTCOMES = Object.keys(OUTCOME_LABELS) as PullOutcome[];

const OUTCOME_STYLES: Record<PullOutcome, string> = {
  REPORT: "bg-emerald-50 text-emerald-700",
  NO_RECORD: "bg-slate-100 text-slate-700",
  ERROR: "bg-rose-50 text-rose-700",
};

type SearchParams = Promise<{ range?: string; from?: string; to?: string; outcome?: string; page?: string }>;

const dayLabel = (day: string) =>
  new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );

export default async function PullsPage({ searchParams }: { searchParams: SearchParams }) {
  const { organizationId } = await requireAdmin();
  const sp = await searchParams;
  const range = parseDateRange(sp);
  const outcome = OUTCOMES.includes(sp.outcome as PullOutcome) ? (sp.outcome as PullOutcome) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const where = { organizationId, ...createdIn(range), ...(outcome && { outcome }) };

  const [totals, days, count, pulls] = await Promise.all([
    pullTotals(organizationId, range),
    pullsByDay(organizationId, range),
    db.bureauPull.count({ where }),
    db.bureauPull.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
  ]);
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const checkerIds = [...new Set(pulls.map((p) => p.checkedById).filter((id): id is string => Boolean(id)))];
  const checkers = new Map(
    (await db.adminUser.findMany({ where: { id: { in: checkerIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]),
  );
  const qs = (overrides: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const all: Record<string, string | number | undefined> = { ...rangeQuery(range), outcome, ...overrides };
    for (const [k, v] of Object.entries(all)) {
      if (v !== undefined && v !== "") params.set(k, String(v));
    }
    return params.toString();
  };

  return (
    <div className="space-y-6">
      <PageIntro>
        Every credit report requested from the bureau, by eligibility links, bulk uploads and the platform team&apos;s
        tests. It holds no applicant details, so it&apos;s kept even when applicant details are deleted.
      </PageIntro>

      <Card className="space-y-3 px-5 py-4">
        <DateRangeFilter range={range} keep={{ outcome }} />
        <PullSummary totals={totals} label={describeRange(range)} />
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <Card className="self-start overflow-hidden">
          <CardHeader title="By day" subtitle="Indian time" />
          {days.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-500">No pulls in this period.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Day</th>
                  <th className="px-4 py-2 text-right font-medium">Pulls</th>
                  <th className="px-4 py-2 text-right font-medium" title="Errors">
                    Errors
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {days.map((d) => (
                  <tr key={d.day}>
                    <td className="px-4 py-2 text-slate-700">{dayLabel(d.day)}</td>
                    <td className="px-4 py-2 text-right font-medium tabular-nums text-slate-900">{d.total}</td>
                    <td className={`px-4 py-2 text-right tabular-nums ${d.ERROR ? "text-rose-700" : "text-slate-400"}`}>{d.ERROR}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card className="min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
            <h2 className="text-sm font-semibold text-slate-900">Pulls</h2>
            <div className="flex flex-wrap gap-1.5">
              <Chip href={`?${qs({ outcome: undefined, page: undefined })}`} active={!outcome}>
                All
              </Chip>
              {OUTCOMES.map((o) => (
                <Chip key={o} href={`?${qs({ outcome: o, page: undefined })}`} active={outcome === o}>
                  {OUTCOME_LABELS[o]}
                </Chip>
              ))}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Time</th>
                  <th className="px-4 py-2.5 font-medium">Program</th>
                  <th className="px-4 py-2.5 font-medium">Bureau</th>
                  <th className="px-4 py-2.5 font-medium">Result</th>
                  <th className="px-4 py-2.5 text-right font-medium">Response</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pulls.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5 text-xs text-slate-600">{formatDateTime(p.createdAt)}</td>
                    <td className="px-4 py-2.5">
                      <div className="text-slate-800">{p.programName || "—"}</div>
                      <div className="text-xs text-slate-500">
                        {SOURCE_LABELS[p.source as PullSource] ?? p.source}
                        {p.checkedById && ` · by ${checkers.get(p.checkedById) ?? "a removed account"}`}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="text-slate-800">{BUREAU_LABELS[p.bureau as BureauCode] ?? p.bureau}</div>
                      <div className="text-xs text-slate-500">{environmentLabel(p.bureau, p.environment)}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${OUTCOME_STYLES[p.outcome as PullOutcome] ?? "bg-slate-100 text-slate-700"}`}
                      >
                        {OUTCOME_LABELS[p.outcome as PullOutcome] ?? p.outcome}
                      </span>
                      {p.errorCode && <div className="mt-0.5 text-xs text-slate-500">{errorLabel(p.errorCode)}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs tabular-nums text-slate-500">
                      {(p.latencyMs / 1000).toFixed(1)}s
                    </td>
                  </tr>
                ))}
                {pulls.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                      No pulls in this period.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {pages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm">
              <span className="text-slate-500">
                Page {page} of {pages}
              </span>
              <div className="flex gap-2">
                {page > 1 && (
                  <Link href={`?${qs({ page: page - 1 })}`} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50">
                    Previous
                  </Link>
                )}
                {page < pages && (
                  <Link href={`?${qs({ page: page + 1 })}`} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50">
                    Next
                  </Link>
                )}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
