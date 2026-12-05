import { redirect } from "next/navigation";
import { Clock } from "lucide-react";
import { requireEmployee } from "@/lib/auth";
import { db } from "@/lib/db";
import { logout } from "../admin/login/actions";
import { StaffCard } from "./StaffCard";

export const dynamic = "force-dynamic";

/** An employee's home: straight to their program's link, or why it isn't available. */
export default async function StaffHome() {
  const user = await requireEmployee();
  if (user.mustChangePassword) redirect("/staff/password");
  const program = user.programId
    ? await db.program.findUnique({ where: { id: user.programId }, select: { slug: true, name: true, active: true } })
    : null;
  if (program?.active) redirect(`/check/${program.slug}`);

  return (
    <StaffCard>
      <div className="py-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
          <Clock className="h-6 w-6 text-slate-500" />
        </div>
        <h1 className="mt-4 text-lg font-semibold text-navy-900">Hi {user.name.split(" ")[0]}</h1>
        <p className="mx-auto mt-2 max-w-xs text-sm text-slate-500">
          {program
            ? `${program.name} is paused right now, so you can't run checks. Ask your admin when it reopens.`
            : "You haven't been given a program yet. Ask your admin to choose one for you."}
        </p>
        <form action={logout} className="mt-5">
          <button className="text-sm font-medium text-navy-700 hover:text-navy-900">Sign out</button>
        </form>
      </div>
    </StaffCard>
  );
}
