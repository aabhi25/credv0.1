import { Download, Search } from "lucide-react";
import { Card, Chip, inputClass, secondaryLinkClass } from "@/components/ui";
import { applicantWhere } from "@/lib/applicant-filters";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { daysLabel } from "@/lib/retention-options";
import { ApplicantSelection, DeleteSelected } from "./ApplicantSelection";
import { ApplicantTable } from "./ApplicantTable";
import { applicantPage, cleanFilters } from "./rows";

export const dynamic = "force-dynamic";

type SearchParams = Promise<{ program?: string; status?: string; q?: string; by?: string }>;

export default async function ApplicantsPage({ searchParams }: { searchParams: SearchParams }) {
  const { organizationId, viewingAsSuperadmin } = await requireAdmin();
  // Only a superadmin (e.g. clearing test checks) can delete applicants.
  const canDelete = viewingAsSuperadmin;
  const sp = await searchParams;
  const filters = cleanFilters(sp);
  const where = applicantWhere(organizationId, filters);

  const [org, programs, people, total, first, eligibleCount] = await Promise.all([
    db.organization.findUnique({ where: { id: organizationId }, select: { retentionDays: true, employeeLogins: true } }),
    db.program.findMany({ where: { organizationId }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.adminUser.findMany({ where: { organizationId, role: "EMPLOYEE" }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.eligibilityCheck.count({ where }),
    applicantPage(organizationId, filters, null),
    db.eligibilityCheck.count({ where: { ...where, status: "APPROVED" } }),
  ]);

  const qs = (overrides: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, ...overrides })) {
      if (v !== undefined && v !== "") params.set(k, String(v));
    }
    return params.toString();
  };

  const content = (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-3">
        <form className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row">
          {sp.status && <input type="hidden" name="status" value={sp.status} />}
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input name="q" defaultValue={sp.q} placeholder="Search name, mobile or PAN" className={`${inputClass} pl-9`} />
          </div>
          <select name="program" defaultValue={sp.program ?? ""} className={`${inputClass} sm:w-52`}>
            <option value="">All programs</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {(org?.employeeLogins || people.length > 0) && (
            <select name="by" defaultValue={sp.by ?? ""} className={`${inputClass} sm:w-44`}>
              <option value="">Anyone</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <button className={secondaryLinkClass}>Apply</button>
        </form>
        <a href={`/admin/applicants/export?${qs({})}`} className={secondaryLinkClass}>
          <Download className="h-4 w-4" /> Export CSV
        </a>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            ["", "All"],
            ["APPROVED", "Eligible"],
            ["DECLINED", "Not eligible"],
            ["ERROR", "Error"],
          ].map(([value, label]) => (
            <Chip key={label} href={`?${qs({ status: value })}`} active={(sp.status ?? "") === value}>
              {label}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-slate-500">
            {total} check(s) · <span className="text-emerald-700">{eligibleCount} eligible</span>
            {org?.retentionDays && <> · Details are deleted automatically {daysLabel(org.retentionDays)} after each check</>}
          </p>
          {canDelete && <DeleteSelected />}
        </div>
      </div>

      <Card className="overflow-hidden">
        {/* A new key per filter starts the list again from the top. */}
        <ApplicantTable key={qs({})} first={first} filters={filters} />
      </Card>
    </div>
  );

  return canDelete ? <ApplicantSelection key={qs({})}>{content}</ApplicantSelection> : content;
}
