import { notFound } from "next/navigation";
import { ApplicantReport } from "@/components/report/ApplicantReport";
import { findApplicantCheck } from "@/lib/applicant-report";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function ApplicantPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const data = await findApplicantCheck({ id, program: { organizationId: admin.organizationId } }, admin.id);
  if (!data) notFound();
  return <ApplicantReport data={data} back={{ href: "/admin/applicants", label: "Applicants" }} />;
}
