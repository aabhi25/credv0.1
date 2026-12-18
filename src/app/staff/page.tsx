import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Clock } from "lucide-react";
import { requireEmployee } from "@/lib/auth";
import { db } from "@/lib/db";
import { logout } from "../admin/login/actions";
import { StaffCard } from "./StaffCard";

export const dynamic = "force-dynamic";

/**
 * An employee's home: straight to their program's link when they have just one open, otherwise a
 * list to choose from (?all=1 shows the list even with one).
 */
export default async function StaffHome({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const user = await requireEmployee();
  if (user.mustChangePassword) redirect("/staff/password");
  const programs = await db.program.findMany({
    where: { id: { in: user.programIds } },
    select: { slug: true, name: true, category: true, active: true },
    orderBy: { name: "asc" },
  });
  const open = programs.filter((p) => p.active);
  if (open.length === 1 && !(await searchParams).all) redirect(`/check/${open[0].slug}`);
  const firstName = user.name.split(" ")[0];

  return (
    <StaffCard>
      {open.length > 0 ? (
        <div>
          <h1 className="text-lg font-semibold text-navy-900">Hi {firstName}, choose a program</h1>
          <p className="mt-1 text-sm text-slate-500">Check a customer&apos;s eligibility for one of your programs.</p>
          <ul className="mt-5 space-y-2">
            {programs.map((p) =>
              p.active ? (
                <li key={p.slug}>
                  <Link
                    href={`/check/${p.slug}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 hover:border-navy-300 hover:bg-navy-50"
                  >
                    <span>
                      <span className="block text-[11px] font-semibold uppercase tracking-wider text-gold-500">{p.category}</span>
                      <span className="block font-medium text-navy-900">{p.name}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
                  </Link>
                </li>
              ) : (
                <li key={p.slug} className="rounded-xl border border-dashed border-slate-200 px-4 py-3 text-slate-400">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider">{p.category}</span>
                  <span className="block font-medium">{p.name} · paused</span>
                </li>
              ),
            )}
          </ul>
        </div>
      ) : (
        <div className="py-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
            <Clock className="h-6 w-6 text-slate-500" />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-navy-900">Hi {firstName}</h1>
          <p className="mx-auto mt-2 max-w-xs text-sm text-slate-500">
            {programs.length
              ? "Your programs are paused right now, so you can't run checks. Ask your admin when they reopen."
              : "You haven't been given a program yet. Ask your admin to choose one for you."}
          </p>
        </div>
      )}
      <div className="mt-6 flex items-center justify-center gap-5 text-sm font-medium">
        <Link href="/staff/checks" className="text-navy-700 hover:text-navy-900">
          My checks
        </Link>
        <form action={logout}>
          <button className="text-slate-500 hover:text-navy-900">Sign out</button>
        </form>
      </div>
    </StaffCard>
  );
}
