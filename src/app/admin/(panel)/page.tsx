import Link from "next/link";
import { Activity, AlertTriangle, IndianRupee, Timer, TrendingUp } from "lucide-react";
import { ApprovalStream } from "@/components/ApprovalStream";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { PullSummary } from "@/components/PullSummary";
import { StatCard } from "@/components/StatCard";
import { BureauStatusBadge, Card, CardHeader, PageIntro, Pill } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { pullTotals } from "@/lib/bureau-pulls";
import { checkInsights, checksByProgram } from "@/lib/check-insights";
import { describeRange, parseDateRange, rangeQuery } from "@/lib/date-range";
import { BUREAU_LABELS, isIntegrated, type BureauCode } from "@/lib/bureaus";
import { bureauSwitchItems } from "@/lib/bureau-switches";
import { orgBureauStatuses } from "@/lib/org-bureaus";
import { db } from "@/lib/db";
import { formatInrCompact } from "@/lib/format";
import { BureauSwitches } from "./BureauSwitches";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ range?: string; from?: string; to?: string }>;

export default async function Dashboard({ searchParams }: { searchParams: SearchParams }) {
  const { organizationId } = await requireAdmin();
  const scope = { program: { organizationId } };
  const range = parseDateRange(await searchParams);
  const pulls = await pullTotals(organizationId, range);

  // Counted from the pull log, so deleting applicants or programs never changes these figures.
  const [settings, insights, byProgram, tests, programs, recent] = await Promise.all([
    db.bureauSetting.findMany({ where: { organizationId, enabled: true } }),
    checkInsights({ organizationId }),
    checksByProgram({ organizationId }),
    db.bureauPull.count({ where: { organizationId, source: "TEST" } }),
    db.program.findMany({ where: { organizationId }, orderBy: { createdAt: "asc" } }),
    db.eligibilityCheck.findMany({ where: scope, orderBy: { createdAt: "desc" }, take: 10, include: { program: { select: { name: true } } } }),
  ]);

  const statuses = await orgBureauStatuses(organizationId);
  // Bureaus switched off here are shown on their switch, not as a problem.
  const blocked = programs.filter((p) => p.active && !["READY", "OFF"].includes(statuses[p.bureau as BureauCode]));
  const usable = settings.filter((s) => isIntegrated(s.bureau as BureauCode));
  const pullTitle = usable.length === 1 ? `${BUREAU_LABELS[usable[0].bureau as BureauCode]} pulls` : "Credit bureau pulls";
  const switches = await bureauSwitchItems(organizationId);
  const total = insights.checks;
  const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);
  const none = { checks: 0, eligible: 0 };
  const live = new Set(programs.map((p) => p.id));
  // Programs deleted since keep their rows, so the table adds up to the total.
  const deleted = [...byProgram.counts].filter(([id]) => !live.has(id));

  return (
    <div className="space-y-6">
      <PageIntro>Eligibility activity across all programs.</PageIntro>

      {switches.length > 0 && <BureauSwitches bureaus={switches} />}

      {blocked.length > 0 && (
        <div className="flex gap-2.5 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p>
            <span className="font-medium">
              {blocked.length} of {programs.length} program(s) can&apos;t run eligibility checks
            </span>{" "}
            because their credit bureau isn&apos;t live yet. Their links show applicants &ldquo;Not available yet&rdquo;.{" "}
            <Link href="/admin/bureaus" className="font-medium underline underline-offset-2">
              See bureau status
            </Link>
          </p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total checks"
          value={String(total)}
          hint="Every bureau enquiry, all time"
          icon={Activity}
        />
        <StatCard label="Conversion rate" value={`${percent(insights.eligible, total)}%`} hint={`${insights.eligible} eligible applicants`} icon={TrendingUp} />
        <StatCard
          label="Limit pre-approved"
          value={formatInrCompact(insights.approvedLimit)}
          hint="Cumulative approved limit"
          icon={IndianRupee}
        />
        <StatCard
          label="Bureau latency"
          value={`${insights.avgLatencyMs}ms`}
          hint="Average response time"
          icon={Timer}
        />
      </div>

      <Card id="pulls" className="scroll-mt-20">
        <CardHeader
          title={pullTitle}
          subtitle="Every credit report requested, kept even when applicant details are deleted"
          action={
            <Link
              href={`/admin/pulls?${new URLSearchParams(rangeQuery(range))}`}
              className="shrink-0 text-sm font-medium text-navy-700 hover:text-navy-900"
            >
              View log →
            </Link>
          }
        />
        <div className="space-y-3 px-5 py-4">
          <DateRangeFilter range={range} anchor="pulls" />
          <PullSummary totals={pulls} label={describeRange(range)} />
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Programs"
          subtitle="Each program runs its own rule engine and shareable link"
          action={
            <Link href="/admin/programs" className="text-sm font-medium text-navy-700 hover:text-navy-900">
              Manage →
            </Link>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-2.5 font-medium">Program</th>
                <th className="px-5 py-2.5 font-medium">Bureau</th>
                <th className="px-5 py-2.5 text-right font-medium">Checks</th>
                <th className="px-5 py-2.5 text-right font-medium">Eligible</th>
                <th className="px-5 py-2.5 text-right font-medium">Conversion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {programs.map((p) => {
                const { checks, eligible } = byProgram.counts.get(p.id) ?? none;
                return (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3">
                      <Link href={`/admin/programs/${p.id}`} className="font-medium text-navy-900 hover:underline">
                        {p.name}
                      </Link>
                      <div className="text-xs text-slate-500">{p.category}</div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Pill>{p.bureau}</Pill>
                        <BureauStatusBadge status={statuses[p.bureau as BureauCode]} />
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums">{checks}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{eligible}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{percent(eligible, checks)}%</td>
                  </tr>
                );
              })}
              {deleted.map(([id, { checks, eligible }]) => (
                <tr key={id} className="text-slate-500">
                  <td className="px-5 py-3">
                    <div className="font-medium">{byProgram.names.get(id) || "Unnamed program"}</div>
                    <div className="text-xs">Deleted program</div>
                  </td>
                  <td className="px-5 py-3">—</td>
                  <td className="px-5 py-3 text-right tabular-nums">{checks}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{eligible}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{percent(eligible, checks)}%</td>
                </tr>
              ))}
              {tests > 0 && (
                <tr className="text-slate-500">
                  <td className="px-5 py-3">
                    <div className="font-medium">Platform test enquiries</div>
                    <div className="text-xs">Run by a superadmin to test the bureau connection</div>
                  </td>
                  <td className="px-5 py-3">—</td>
                  <td className="px-5 py-3 text-right tabular-nums">{tests}</td>
                  <td className="px-5 py-3 text-right tabular-nums">—</td>
                  <td className="px-5 py-3 text-right tabular-nums">—</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader title="Live approval stream" subtitle="Most recent 10 checks" />
        <ApprovalStream checks={recent} />
      </Card>
    </div>
  );
}
