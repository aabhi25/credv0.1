import Link from "next/link";
import { notFound } from "next/navigation";
import { ScoreBar } from "@/components/ScoreBar";
import { Card, CardHeader, StatusBadge } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { BUREAU_LABELS, type BureauCode } from "@/lib/bureaus/types";
import type { CreditReportDetails } from "@/lib/bureaus/credit-report";
import { db } from "@/lib/db";
import { parseReasons } from "@/lib/eligibility";
import { formatDateTime, formatInr } from "@/lib/format";
import { decryptJson } from "@/lib/secrets";
import { Facts, ReportSections } from "./ReportSections";

export const dynamic = "force-dynamic";

function openReport(sealed: string | null): { report: CreditReportDetails | null; unreadable: boolean } {
  if (!sealed) return { report: null, unreadable: false };
  try {
    return { report: decryptJson<CreditReportDetails>(sealed), unreadable: false };
  } catch (err) {
    console.error(`Couldn't open a saved credit report: ${err instanceof Error ? err.message : "unknown error"}`);
    return { report: null, unreadable: true };
  }
}

export default async function ApplicantPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const check = await db.eligibilityCheck.findFirst({
    where: { id, program: { organizationId: admin.organizationId } },
    omit: { report: false },
    include: {
      program: { select: { id: true, name: true, ignoreGoldLoans: true, dpdMinAmount: true } },
      checkedBy: { select: { name: true } },
    },
  });
  if (!check) notFound();

  const { report, unreadable } = openReport(check.report);
  // Who read whose credit report, without the applicant's details.
  if (report) console.info(`User ${admin.id} opened the credit report of check ${check.id}`);

  const reasons = parseReasons(check.reasons);
  const bureau = BUREAU_LABELS[check.bureau as BureauCode] ?? check.bureau;
  const by = check.source === "BULK" ? "Bulk upload" : check.checkedBy ? `Checked by ${check.checkedBy.name}` : "Applicant's link (no employee signed in)";
  const mainScore = report?.scores.find((s) => s.type === "ERS") ?? report?.scores.find((s) => s.type !== "MRS" && s.type !== "MCS");
  const otherScores = report?.scores.filter((s) => s !== mainScore && s.value !== null) ?? [];
  const score = check.score ?? mainScore?.value ?? null;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/applicants" className="text-sm text-slate-500 hover:text-navy-900">
          ← Applicants
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold text-slate-900">{check.name}</h1>
          <StatusBadge status={check.status} />
        </div>
        <p className="mt-1 text-sm text-slate-500">
          {check.program.name} · {by} · {formatDateTime(check.createdAt)}
          {check.bureauRef && ` · ${bureau} ref ${check.bureauRef}`}
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Credit score</p>
          {score !== null ? (
            <>
              <p className="mt-1 text-3xl font-semibold tabular-nums text-navy-900">{score}</p>
              <ScoreBar score={score} />
              <p className="mt-2 text-xs text-slate-500">{mainScore?.name || `${bureau} score`}</p>
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-500">No score available</p>
          )}
          {mainScore && mainScore.factors.length > 0 && (
            <div className="mt-4">
              <p className="text-xs font-medium text-slate-600">What affects the score</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm text-slate-700">
                {mainScore.factors.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </div>
          )}
          {otherScores.map((s, i) => (
            <p key={i} className="mt-3 text-xs text-slate-500">
              {s.name || s.type}: <span className="font-medium text-slate-700">{s.value}</span>
            </p>
          ))}
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Decision" />
          <div className="space-y-4 p-5">
            {check.status === "APPROVED" && (
              <div className="rounded-lg bg-navy-900 px-4 py-3 text-white">
                <p className="text-xs text-navy-200">Pre-approved limit</p>
                <p className="text-2xl font-semibold tabular-nums">{formatInr(check.approvedLimit)}</p>
              </div>
            )}
            {reasons.length > 0 && (
              <div>
                <p className="text-xs font-medium text-slate-600">{check.status === "ERROR" ? "What went wrong" : "Why it wasn't approved"}</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-sm text-slate-800">
                  {reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
            <Facts
              items={[
                { label: "Mobile", value: check.mobile },
                { label: "PAN", value: check.panMasked },
                { label: "Age", value: String(check.age) },
                { label: "Monthly income (given)", value: check.monthlyIncome != null ? formatInr(check.monthlyIncome) : "—" },
                { label: "Existing EMIs", value: check.existingEmi != null ? formatInr(check.existingEmi) : "—" },
                { label: "FOIR", value: check.dtiPct != null ? `${check.dtiPct}%` : "—" },
              ]}
            />
          </div>
        </Card>
      </div>

      {report ? (
        <>
          <ReportSections report={report} rules={check.program} />
          <p className="text-xs text-slate-400">
            {bureau} report of {report.reportDate}
            {report.reference && `, ref ${report.reference}`}. Kept with the applicant and deleted with them.
          </p>
        </>
      ) : (
        <Card className="p-5 text-sm text-slate-600">
          {unreadable
            ? "The saved credit report couldn't be opened."
            : check.status === "ERROR"
              ? `${bureau} didn't return a credit report for this check.`
              : "This check was made before CredCap kept full credit reports, so only the figures above are available."}
        </Card>
      )}
    </div>
  );
}
