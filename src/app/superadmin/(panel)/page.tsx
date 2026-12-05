import Link from "next/link";
import { Building2, LogIn } from "lucide-react";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { PullSummary } from "@/components/PullSummary";
import { ActiveBadge, Card, CardHeader, PageIntro } from "@/components/ui";
import { requireSuperadmin } from "@/lib/auth";
import { pullTotals } from "@/lib/bureau-pulls";
import { createdIn, describeRange, parseDateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { viewOrganization } from "../view-as";
import { NewOrganizationButton } from "./forms";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ range?: string; from?: string; to?: string }>;

export default async function OrganizationsPage({ searchParams }: { searchParams: SearchParams }) {
  await requireSuperadmin();
  const range = parseDateRange(await searchParams);
  const [orgs, checks, eligible, pullRows, allPulls] = await Promise.all([
    db.organization.findMany({
      orderBy: { createdAt: "asc" },
      include: { _count: { select: { users: { where: { role: "ADMIN" } }, programs: true } } },
    }),
    db.eligibilityCheck.groupBy({ by: ["programId"], _count: true }),
    db.eligibilityCheck.groupBy({ by: ["programId"], where: { status: "APPROVED" }, _count: true }),
    db.bureauPull.groupBy({ by: ["organizationId", "outcome"], where: createdIn(range), _count: true }),
    pullTotals(null, range),
  ]);
  const pullsFor = (orgId: string, outcome?: string) =>
    pullRows.filter((r) => r.organizationId === orgId && (!outcome || r.outcome === outcome)).reduce((s, r) => s + r._count, 0);
  const pulling = orgs.filter((o) => pullsFor(o.id) > 0);
  const programOrg = new Map(
    (await db.program.findMany({ select: { id: true, organizationId: true } })).map((p) => [p.id, p.organizationId]),
  );
  const sumFor = (rows: { programId: string; _count: number }[], orgId: string) =>
    rows.filter((r) => programOrg.get(r.programId) === orgId).reduce((s, r) => s + r._count, 0);

  return (
    <div className="space-y-6">
      <PageIntro actions={<NewOrganizationButton />}>
        Each organization (e.g. an NBFC) has its own admins, programs, applicants and bureau settings.
      </PageIntro>

      <Card className="overflow-hidden">
          <CardHeader title={`${orgs.length} organization(s)`} />
          {orgs.length === 0 ? (
            <p className="px-5 py-12 text-center text-sm text-slate-500">
              No organizations yet. Use <span className="font-medium text-slate-700">New organization</span> to add the first one.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {orgs.map((org) => (
                <li key={org.id} className="flex items-center gap-2 pr-4 hover:bg-slate-50">
                  <Link href={`/superadmin/organizations/${org.id}`} className="flex min-w-0 flex-1 items-center gap-4 px-5 py-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
                      <Building2 className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-navy-900">{org.name}</span>
                        <ActiveBadge active={org.active} on="Active" off="Disabled" />
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {org._count.users} admin(s) · {org._count.programs} program(s) · since {formatDateTime(org.createdAt)}
                      </div>
                    </div>
                    <div className="hidden text-right text-sm sm:block">
                      <div className="font-semibold tabular-nums text-slate-900">{sumFor(checks, org.id)} checks</div>
                      <div className="text-xs tabular-nums text-emerald-700">{sumFor(eligible, org.id)} eligible</div>
                    </div>
                  </Link>
                  <form action={viewOrganization.bind(null, org.id)}>
                    <button
                      title={`Open ${org.name}'s admin panel`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-navy-800 hover:border-navy-300 hover:bg-navy-50"
                    >
                      <LogIn className="h-3.5 w-3.5" /> Open
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
      </Card>

      <Card id="pulls" className="scroll-mt-20 overflow-hidden">
        <CardHeader title="Credit pulls" subtitle="Credit reports requested on each organization's bureau membership, including your tests" />
        <div className="space-y-3 px-5 py-4">
          <DateRangeFilter range={range} anchor="pulls" />
          <PullSummary totals={allPulls} label={describeRange(range)} />
        </div>
        {pulling.length > 0 && (
          <div className="overflow-x-auto border-t border-slate-100">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Organization</th>
                  <th className="px-5 py-2.5 text-right font-medium">Pulls</th>
                  <th className="px-5 py-2.5 text-right font-medium">Report received</th>
                  <th className="px-5 py-2.5 text-right font-medium">No credit file</th>
                  <th className="px-5 py-2.5 text-right font-medium">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pulling.map((org) => (
                  <tr key={org.id}>
                    <td className="px-5 py-2.5">
                      <Link href={`/superadmin/organizations/${org.id}`} className="font-medium text-navy-900 hover:underline">
                        {org.name}
                      </Link>
                    </td>
                    <td className="px-5 py-2.5 text-right font-semibold tabular-nums">{pullsFor(org.id)}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{pullsFor(org.id, "REPORT")}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{pullsFor(org.id, "NO_RECORD")}</td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{pullsFor(org.id, "ERROR")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
