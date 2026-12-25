"use server";

import { headers } from "next/headers";
import { getSessionUser } from "@/lib/auth";
import { checkAccess, reportPath } from "@/lib/check-access";
import { db } from "@/lib/db";
import { programAvailability, runEligibilityCheck } from "@/lib/eligibility";
import { rateLimit } from "@/lib/rate-limit";
import { formatDateTime } from "@/lib/format";
import { applicantSchemaFor, maskPan, type ApplicantInput } from "@/lib/validation";

/** What the result card shows. It goes to whoever filled in the form, applicant or staff. */
export type CheckResult = {
  status: "APPROVED" | "DECLINED" | "ERROR";
  name: string;
  mobile: string;
  panMasked: string;
  score: number | null;
  /** The limit offered, for the employee who ran the check. Never sent to applicants. */
  approvedLimit: number | null;
  existingEmi: number | null;
  dtiPct: number | null;
  monthlyIncome: number | null;
  /** Why it wasn't approved. For a failed check, the technical cause, sent to signed-in staff only. */
  reasons: string[];
  mismatch: boolean;
  /** Declined only because the bureau has no credit history (or no score) for them. */
  noCredit: "NO_FILE" | "NO_SCORE" | null;
  bureauRef: string | null;
  checkedAt: string;
  /** The full credit report, for the employee who ran the check or an admin. Never for applicants. */
  reportUrl: string | null;
};

export type CheckState =
  | { kind: "idle" }
  | { kind: "invalid"; errors: Record<string, string>; values: Record<string, string> }
  | { kind: "result"; result: CheckResult }
  | { kind: "unavailable"; message: string };

export async function checkEligibility(slug: string, _prev: CheckState, formData: FormData): Promise<CheckState> {
  const values = {
    name: String(formData.get("name") ?? ""),
    mobile: String(formData.get("mobile") ?? ""),
    pan: String(formData.get("pan") ?? ""),
    dob: String(formData.get("dob") ?? ""),
    address: String(formData.get("address") ?? ""),
    state: String(formData.get("state") ?? ""),
    pincode: String(formData.get("pincode") ?? ""),
    monthlyIncome: String(formData.get("monthlyIncome") ?? ""),
  };

  const program = await db.program.findUnique({ where: { slug }, include: { organization: { select: { active: true } } } });
  if (!program || !program.active || !program.organization.active) {
    return { kind: "unavailable", message: "This eligibility link is no longer active." };
  }

  const errors: Record<string, string> = {};
  if (formData.get("consent") !== "on") errors.consent = "Please give consent to fetch your credit report";
  const parsed = applicantSchemaFor(program).safeParse(values);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
  }
  if (!parsed.success || Object.keys(errors).length) return { kind: "invalid", errors, values };

  const user = await getSessionUser();
  const access = checkAccess(program, user);
  if (!access.ok) {
    return {
      kind: "unavailable",
      message: access.reason === "NOT_YOURS" ? "This link isn't set up for your account." : "Please sign in again to use this link.",
    };
  }
  const checker = access.checker;
  if (checker) {
    // Employees share office networks, so they're limited per person instead of per address.
    if (!rateLimit(`check:user:${checker.id}`, 30, 60 * 60_000)) {
      return { kind: "unavailable", message: "You've run 30 checks in the last hour. Please wait a while and try again." };
    }
  } else {
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
    if (!rateLimit(`check:${ip}`, 5, 60_000)) {
      return { kind: "unavailable", message: "Too many attempts. Please wait a minute and try again." };
    }
  }

  if (!(await programAvailability(program)).ok) {
    return { kind: "unavailable", message: "Eligibility checks for this offer aren't available yet. Please try again later." };
  }

  const input: ApplicantInput = parsed.data;
  const outcome = await runEligibilityCheck(program, input, "LINK", checker?.id ?? null);
  const failed = outcome.status === "ERROR";
  return {
    kind: "result",
    result: {
      status: outcome.status,
      name: input.name,
      mobile: input.mobile,
      panMasked: maskPan(input.pan),
      score: outcome.score,
      // Applicants are told they're pre-approved but not the amount; staff see it.
      approvedLimit: checker ? outcome.approvedLimit : null,
      existingEmi: outcome.existingEmi,
      dtiPct: outcome.dtiPct,
      monthlyIncome: input.monthlyIncome ?? null,
      // A failed check's cause can name internal setup ("credentials not configured"), so applicants don't get it.
      reasons: failed && !checker ? [] : outcome.reasons,
      mismatch: Boolean(outcome.mismatch),
      noCredit: outcome.noCredit,
      bureauRef: outcome.bureauRef,
      checkedAt: formatDateTime(outcome.checkedAt),
      reportUrl: outcome.hasReport ? reportPath(user, checker?.id ?? null, program.organizationId, outcome.id) : null,
    },
  };
}
