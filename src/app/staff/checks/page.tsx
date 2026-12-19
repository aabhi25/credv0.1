import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { requireEmployee } from "@/lib/auth";
import { StaffShell } from "../StaffShell";
import { CheckList } from "./CheckList";
import { myCheckPage } from "./rows";

export const dynamic = "force-dynamic";

/** The checks an employee ran, newest first, each opening its full report. */
export default async function MyChecks() {
  const user = await requireEmployee();
  if (user.mustChangePassword) redirect("/staff/password");
  const first = await myCheckPage(user, null);

  return (
    <StaffShell name={user.name}>
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">My checks</h1>
          <p className="mt-1 text-sm text-slate-500">
            Customers you checked, newest first. Open one to see their full credit report.
          </p>
        </div>
        <Card className="overflow-hidden">
          {first.rows.length > 0 ? (
            <CheckList first={first} />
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
