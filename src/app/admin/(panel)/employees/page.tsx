import { Lock, Search, Users } from "lucide-react";
import { DateRangeFilter } from "@/components/DateRangeFilter";
import { ActiveBadge, Card, CardHeader, inputClass, PageIntro, secondaryLinkClass } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { createdIn, describeRange, parseDateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { cleanEmployeeFilters, EMPLOYEE_STATUSES, employeeWhere } from "@/lib/employee-filters";
import { hasRunChecks } from "@/lib/employees";
import { formatDateTime } from "@/lib/format";
import { getBaseUrl } from "@/lib/url";
import { AddEmployeeButton, EmployeeActions } from "./EmployeeForms";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ range?: string; from?: string; to?: string; q?: string; program?: string; status?: string }>;

export default async function EmployeesPage({ searchParams }: { searchParams: SearchParams }) {
  const { organizationId, organization } = await requireAdmin();
  if (!organization.employeeLogins) {
    return (
      <Card className="px-6 py-12 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
          <Users className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-sm font-semibold text-slate-900">Employee logins aren&apos;t turned on</h2>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">Ask the platform team to turn them on for your organization.</p>
      </Card>
    );
  }

  const sp = await searchParams;
  const range = parseDateRange(sp);
  const filters = cleanEmployeeFilters(sp);
  const filtered = Boolean(filters.q || filters.program || filters.status);
  const [employees, everyone, programs, baseUrl] = await Promise.all([
    db.adminUser.findMany({
      where: employeeWhere(organizationId, filters),
      orderBy: { name: "asc" },
      include: { programs: { select: { id: true }, orderBy: { name: "asc" } } },
    }),
    db.adminUser.count({ where: { organizationId, role: "EMPLOYEE" } }),
    db.program.findMany({
      where: { organizationId },
      select: { id: true, name: true, active: true, employeesOnly: true },
      orderBy: { name: "asc" },
    }),
    getBaseUrl(),
  ]);
  // Counted from the pull log, which holds no applicant details, so counts outlive deleted applicants.
  const rows = await db.bureauPull.groupBy({
    by: ["checkedById", "outcome", "decision"],
    where: { organizationId, checkedById: { in: employees.map((e) => e.id) }, ...createdIn(range) },
    _count: true,
  });
  const count = (id: string, match: (r: (typeof rows)[number]) => boolean = () => true) =>
    rows.filter((r) => r.checkedById === id && match(r)).reduce((s, r) => s + r._count, 0);
  const programById = new Map(programs.map((p) => [p.id, p]));
  const checked = await hasRunChecks(employees.map((e) => e.id));
  const total = rows.reduce((s, r) => s + r._count, 0);
  // The date range survives a new search, and the search survives a new date range.
  const dates = { range: sp.range, from: sp.from, to: sp.to };
  const shown = filtered ? `${employees.length} of ${everyone} employees` : `${everyone} employee${everyone === 1 ? "" : "s"}`;

  return (
    <div className="space-y-6">
      <PageIntro actions={<AddEmployeeButton programs={programs} />}>
        People such as salespeople who sign in at{" "}
        <span className="font-medium text-slate-700">{baseUrl.replace(/^https?:\/\//, "")}/login</span> and run checks for
        customers on the programs you choose for them.
      </PageIntro>

      {everyone > 0 && (
        <form className="flex flex-col gap-2 sm:flex-row">
          {Object.entries(dates).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              name="q"
              type="search"
              defaultValue={filters.q}
              placeholder="Name or email"
              aria-label="Search employees by name or email"
              className={`${inputClass} pl-9`}
            />
          </div>
          <select name="program" defaultValue={filters.program ?? ""} aria-label="Program" className={`${inputClass} sm:w-52`}>
            <option value="">All programs</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select name="status" defaultValue={filters.status ?? ""} aria-label="Status" className={`${inputClass} sm:w-48`}>
            <option value="">Any status</option>
            {EMPLOYEE_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
          <button className={secondaryLinkClass}>Apply</button>
          {filtered && (
            <a href={`?${new URLSearchParams(Object.entries(dates).filter((e): e is [string, string] => Boolean(e[1])))}`} className={secondaryLinkClass}>
              Clear
            </a>
          )}
        </form>
      )}

      <Card className="overflow-hidden">
        <CardHeader
          title="Checks by employee"
          subtitle={`${describeRange(range)} · ${shown} · ${total} check${total === 1 ? "" : "s"}${filtered ? " by them" : " in all"}`}
        />
        <div className="border-b border-slate-100 px-5 py-3">
          <DateRangeFilter range={range} keep={{ q: filters.q, program: filters.program, status: filters.status }} />
        </div>
        {everyone === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-500">No employees yet. Use Add employee to create the first one.</p>
        ) : employees.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-500">No employees match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-sm">
              <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-5 py-2.5 font-medium">Employee</th>
                  <th className="px-5 py-2.5 font-medium">Program</th>
                  <th className="px-3 py-2.5 text-right font-medium">Checks</th>
                  <th className="px-3 py-2.5 text-right font-medium">Eligible</th>
                  <th className="px-3 py-2.5 text-right font-medium">Not eligible</th>
                  <th className="px-3 py-2.5 text-right font-medium">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.map((e) => {
                  const mine = e.programs.map((p) => programById.get(p.id)).filter((p) => p !== undefined);
                  return (
                    <tr key={e.id} className={`align-top hover:bg-slate-50/60 ${e.active ? "" : "text-slate-400"}`}>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`font-medium ${e.active ? "text-slate-900" : "text-slate-500"}`}>{e.name}</span>
                          {!e.active && <ActiveBadge active={false} off="Disabled" />}
                          {e.active && e.mustChangePassword && (
                            <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">Temporary password</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          {e.email} · {e.lastLoginAt ? `last sign-in ${formatDateTime(e.lastLoginAt)}` : "never signed in"}
                        </div>
                        <EmployeeActions
                          employee={{ id: e.id, name: e.name, email: e.email, active: e.active, programIds: mine.map((p) => p.id) }}
                          programs={programs}
                          canDelete={!checked.has(e.id)}
                        />
                      </td>
                      <td className="px-5 py-3">
                        {mine.length ? (
                          <ul className="space-y-1">
                            {mine.map((program) => (
                              <li key={program.id}>
                                <div className="text-slate-800">
                                  {program.name}
                                  {!program.active && <span className="text-xs text-amber-700"> · paused</span>}
                                </div>
                                <div
                                  className={`flex items-center gap-1 text-xs ${program.employeesOnly ? "text-emerald-700" : "text-amber-700"}`}
                                >
                                  {program.employeesOnly && <Lock className="h-3 w-3" />}
                                  {program.employeesOnly ? "Link for employees only" : "Link open to anyone"}
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-xs text-amber-700">No programs: choose some with Edit</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900">{count(e.id)}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-emerald-700">{count(e.id, (r) => r.decision === "APPROVED")}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{count(e.id, (r) => r.decision === "DECLINED")}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{count(e.id, (r) => r.outcome === "ERROR")}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
