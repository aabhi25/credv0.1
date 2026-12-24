import Link from "next/link";
import { Lock, Plus } from "lucide-react";
import { CopyLink } from "@/components/CopyLink";
import { BureauStatusBadge, Card, PageIntro, Pill, primaryLinkClass } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { BUREAU_LABELS, type BureauCode } from "@/lib/bureaus";
import { checksByProgram } from "@/lib/check-insights";
import { orgBureauStatuses } from "@/lib/org-bureaus";
import { db } from "@/lib/db";
import { formatInr } from "@/lib/format";
import { getBaseUrl } from "@/lib/url";
import { ProgramActiveSwitch } from "./ProgramActiveSwitch";

export const dynamic = "force-dynamic";

export default async function ProgramsPage() {
  const { organizationId } = await requireAdmin();
  const [programs, byProgram, baseUrl] = await Promise.all([
    db.program.findMany({ where: { organizationId }, orderBy: { createdAt: "asc" } }),
    // From the pull log, so deleting applicants never lowers a program's count.
    checksByProgram({ organizationId }),
    getBaseUrl(),
  ]);
  const statuses = await orgBureauStatuses(organizationId);

  return (
    <div className="space-y-6">
      <PageIntro
        actions={
          <Link href="/admin/programs/new" className={primaryLinkClass}>
            <Plus className="h-4 w-4" /> New program
          </Link>
        }
      >
        Each program is its own rule engine with its own bureau and shareable link.
      </PageIntro>

      <div className="grid gap-3 md:grid-cols-2">
        {programs.map((p) => (
          <Card key={p.id} className={`flex flex-col p-5 ${p.active ? "" : "bg-slate-50/70"}`}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-gold-500">{p.category}</p>
                <Link href={`/admin/programs/${p.id}`} className="mt-0.5 block text-base font-semibold text-slate-900 hover:underline">
                  {p.name}
                </Link>
              </div>
              <ProgramActiveSwitch id={p.id} name={p.name} active={p.active} />
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Pill>{BUREAU_LABELS[p.bureau as BureauCode] ?? p.bureau}</Pill>
              <BureauStatusBadge status={statuses[p.bureau as BureauCode]} />
              {p.employeesOnly && (
                <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                  <Lock className="h-3 w-3" /> Employees only
                </span>
              )}
            </div>
            <dl className="mt-5 grid grid-cols-3 gap-4 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Min score</dt>
                <dd className="font-semibold text-slate-900">{p.minScore}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Max FOIR</dt>
                <dd className="font-semibold text-slate-900">{p.maxDtiPct === null ? "Not checked" : `${p.maxDtiPct}%`}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Max defaults</dt>
                <dd className="font-semibold text-slate-900">{p.maxDefaults ?? "Not checked"}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Age</dt>
                <dd className="font-semibold text-slate-900">
                  {p.minAge}–{p.maxAge}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Limit</dt>
                <dd className="font-semibold text-slate-900">{formatInr(p.approvedLimit)}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Checks</dt>
                <dd className="font-semibold text-slate-900">{byProgram.counts.get(p.id)?.checks ?? 0}</dd>
              </div>
            </dl>
            <div className="mt-6 border-t border-slate-100 pt-4">
              <CopyLink url={`${baseUrl}/check/${p.slug}`} />
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
