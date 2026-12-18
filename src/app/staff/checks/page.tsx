import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Card, StatusBadge } from "@/components/ui";
import { requireEmployee } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime, formatInr } from "@/lib/format";
import { StaffShell } from "../StaffShell";

export const dynamic = "force-dynamic";

const SHOWN = 100;

/** The checks an employee ran, newest first, each opening its full report. */
export default async function MyChecks() {
  const user = await requireEmployee();
  if (user.mustChangePassword) redirect("/staff/password");
  const checks = await db.eligibilityCheck.findMany({
    where: { checkedById: user.id, program: { organizationId: user.organizationId ?? "" } },
    orderBy: { createdAt: "desc" },
    take: SHOWN,
    select: { id: true, name: true, status: true, score: true, approvedLimit: true, createdAt: true, program: { select: { name: true } } },
  });

  return (
    <StaffShell name={user.name}>
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">My checks</h1>
          <p className="mt-1 text-sm text-slate-500">
            Customers you checked{checks.length === SHOWN ? `, the latest ${SHOWN}` : ""}. Open one to see their full credit report.
          </p>
        </div>
        <Card className="overflow-hidden">
          {checks.length > 0 ? (
            <ul className="divide-y divide-slate-100">
              {checks.map((c) => (
                <li key={c.id}>
                  <Link href={`/staff/checks/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium text-navy-900">{c.name}</span>
                        <StatusBadge status={c.status} />
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {c.program.name}
                        {c.score !== null && ` · score ${c.score}`} · {formatDateTime(c.createdAt)}
                      </div>
                    </div>
                    {c.approvedLimit > 0 && <span className="shrink-0 text-sm font-medium tabular-nums text-slate-900">{formatInr(c.approvedLimit)}</span>}
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-12 text-center text-sm text-slate-500">
              You haven&apos;t checked any customers yet.{" "}
              <Link href="/staff" className="font-medium text-navy-700 hover:text-navy-900">
                Check a customer
              </Link>
            </p>
          )}
        </Card>
      </div>
    </StaffShell>
  );
}
