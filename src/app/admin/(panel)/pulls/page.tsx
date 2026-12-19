import { DateRangeFilter } from "@/components/DateRangeFilter";
import { PullSummary } from "@/components/PullSummary";
import { Card, CardHeader, Chip, PageIntro } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { OUTCOME_LABELS, pullsByDay, pullTotals, type PullOutcome } from "@/lib/bureau-pulls";
import { describeRange, parseDateRange, rangeQuery } from "@/lib/date-range";
import { PullTable } from "./PullTable";
import { OUTCOMES, pullPage, type PullFilters } from "./rows";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ range?: string; from?: string; to?: string; outcome?: string }>;

const dayLabel = (day: string) =>
  new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );

export default async function PullsPage({ searchParams }: { searchParams: SearchParams }) {
  const { organizationId } = await requireAdmin();
  const sp = await searchParams;
  const range = parseDateRange(sp);
  const outcome = OUTCOMES.includes(sp.outcome as PullOutcome) ? (sp.outcome as PullOutcome) : undefined;
  const filters: PullFilters = { ...rangeQuery(range), outcome };

  const [totals, days, first] = await Promise.all([
    pullTotals(organizationId, range),
    pullsByDay(organizationId, range),
    pullPage(organizationId, filters, null),
  ]);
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
              <Chip href={`?${qs({ outcome: undefined })}`} active={!outcome}>
                All
              </Chip>
              {OUTCOMES.map((o) => (
                <Chip key={o} href={`?${qs({ outcome: o })}`} active={outcome === o}>
                  {OUTCOME_LABELS[o]}
                </Chip>
              ))}
            </div>
          </div>
          {/* A new key per filter starts the log again from the top. */}
          <PullTable key={qs({})} first={first} filters={filters} />
        </Card>
      </div>
    </div>
  );
}
