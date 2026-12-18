import { notFound, redirect } from "next/navigation";
import { ApplicantReport } from "@/components/report/ApplicantReport";
import { findApplicantCheck } from "@/lib/applicant-report";
import { requireEmployee } from "@/lib/auth";
import { StaffShell } from "../../StaffShell";

export const dynamic = "force-dynamic";

/** An employee can open the full report of a check they ran themselves, and no other. */
export default async function MyCheck({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireEmployee();
  const { id } = await params;
  if (user.mustChangePassword) redirect("/staff/password");
  const data = await findApplicantCheck({ id, checkedById: user.id, program: { organizationId: user.organizationId ?? "" } }, user.id);
  if (!data) notFound();
  return (
    <StaffShell name={user.name}>
      <ApplicantReport data={data} back={{ href: "/staff/checks", label: "My checks" }} />
    </StaffShell>
  );
}
