import { CircleCheck, Trash2 } from "lucide-react";
import { RetentionControl } from "@/components/RetentionControl";
import { Card, CardHeader, PageIntro } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { previewRetention, saveRetention } from "./actions";

export const dynamic = "force-dynamic";

export default async function DataRetentionPage() {
  const { organizationId } = await requireAdmin();
  const [org, stored] = await Promise.all([
    db.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { retentionDays: true, retentionChangedAt: true, retentionChangedBy: true },
    }),
    db.eligibilityCheck.aggregate({ where: { program: { organizationId } }, _count: true, _min: { createdAt: true } }),
  ]);

  return (
    <div className="space-y-6">
      <PageIntro>
        Choose how long applicants&apos; personal details are kept. {stored._count.toLocaleString("en-IN")} applicant record
        {stored._count === 1 ? " is" : "s are"} stored now
        {stored._min.createdAt ? `, the oldest from ${formatDateTime(stored._min.createdAt)}` : ""}.
      </PageIntro>

      <Card className="px-5 py-4">
        <RetentionControl
          days={org.retentionDays}
          changedBy={org.retentionChangedBy}
          changedAt={org.retentionChangedAt}
          preview={previewRetention}
          save={saveRetention}
        />
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="Deleted" subtitle="When an applicant reaches the limit" />
          <ul className="space-y-2 px-5 py-4 text-sm text-slate-600">
            {[
              "Name, mobile number, masked PAN and age",
              "Credit score, FOIR, income and the result with its reasons",
              "From the Applicants page and CSV exports, the database, and its nightly backups",
            ].map((t) => (
              <li key={t} className="flex gap-2">
                <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" /> {t}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Kept" subtitle="Holds no applicant details" />
          <ul className="space-y-2 px-5 py-4 text-sm text-slate-600">
            {[
              "Credit pulls: how many reports were requested, when, and the outcome",
              "Checks by employee",
              "Your programs and their rules",
            ].map((t) => (
              <li key={t} className="flex gap-2">
                <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> {t}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
