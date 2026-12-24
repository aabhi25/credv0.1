import { createHash, randomUUID } from "node:crypto";
import type { Program } from "@prisma/client";
import { BUREAU_LABELS, BureauError, bureauStatus, getBureauAdapter, type BureauCode, type BureauReport } from "./bureaus";
import { loggedPull, setPullDecision } from "./bureau-pulls";
import { db } from "./db";
import { hasUsableCredentials, loadBureauCredentials } from "./org-bureaus";
import { evaluate } from "./rules";
import { encryptJson } from "./secrets";
import { ageFrom, maskPan, parseDob, type ApplicantInput } from "./validation";

/** Lets repeat checks of a PAN be found without storing it. */
export function hashPan(pan: string): string {
  return createHash("sha256").update(pan).digest("hex");
}

export type Availability = { ok: true } | { ok: false; reason: string };

/**
 * Whether a program can run checks right now. The public page uses this to show applicants
 * "not available" up front instead of letting them submit a check that can't run.
 */
export async function programAvailability(program: Program): Promise<Availability> {
  const bureau = program.bureau as BureauCode;
  const label = BUREAU_LABELS[bureau] ?? bureau;
  if (!program.active) return { ok: false, reason: "This program's link is paused" };
  const setting = await db.bureauSetting.findUnique({
    where: { organizationId_bureau: { organizationId: program.organizationId, bureau } },
  });
  if (!setting?.enabled) return { ok: false, reason: `${label} is not enabled for your organization` };
  const hasCredentials = await hasUsableCredentials(program.organizationId, bureau);
  const status = bureauStatus(bureau, hasCredentials, setting.switchedOff);
  if (status === "NOT_INTEGRATED") return { ok: false, reason: `${label} is not integrated yet` };
  if (status === "NEEDS_CREDENTIALS") return { ok: false, reason: `${label} API credentials are not configured` };
  if (status === "OFF") return { ok: false, reason: `${label} is switched off on your dashboard` };
  return { ok: true };
}

/** Why there was nothing to assess: no credit file at the bureau, or a file too new to have a score. */
export type NoCredit = "NO_FILE" | "NO_SCORE";

export type CheckOutcome = {
  id: string;
  status: "APPROVED" | "DECLINED" | "ERROR";
  approvedLimit: number;
  reasons: string[];
  /** The bureau couldn't match the applicant's details, so they can correct them and retry. */
  mismatch?: boolean;
  /** Set when it was declined only because there's no credit history to assess. */
  noCredit: NoCredit | null;
  /** Null when there was no report, or the report had no score. */
  score: number | null;
  /** Monthly EMIs from the report. */
  existingEmi: number | null;
  /** Existing EMIs as a percentage of the income given (FOIR); null without income. */
  dtiPct: number | null;
  /** The bureau's report reference, for its support team. */
  bureauRef: string | null;
  /** Whether the full credit report was saved with the check. */
  hasReport: boolean;
  checkedAt: Date;
};

/** Pulls the bureau report, applies the program's rules and records the check. */
export async function runEligibilityCheck(
  program: Program,
  input: ApplicantInput,
  source: "LINK" | "BULK",
  /** The employee or admin who ran it, if any. */
  checkedById: string | null = null,
): Promise<CheckOutcome> {
  const dob = parseDob(input.dob)!;
  const age = ageFrom(dob);
  const bureau = program.bureau as BureauCode;
  const started = Date.now();
  let status: CheckOutcome["status"];
  let reasons: string[];
  let approvedLimit = 0;
  let report: BureauReport | null = null;
  let dtiPct: number | null = null;
  let mismatch = false;
  let noCredit: NoCredit | null = null;
  let pullId: string | null = null;

  try {
    const availability = await programAvailability(program);
    if (!availability.ok) throw new BureauError(availability.reason);
    const creds = await loadBureauCredentials(program.organizationId, bureau);
    const adapter = getBureauAdapter(bureau, creds);
    ({ report, pullId } = await loggedPull(
      {
        organizationId: program.organizationId,
        bureau,
        endpointUrl: creds!.endpointUrl,
        source,
        program: { id: program.id, name: program.name },
        checkedById,
      },
      () =>
        adapter.fetchReport({
          name: input.name,
          pan: input.pan,
          mobile: input.mobile,
          dob,
          address: input.address,
          state: input.state,
          pincode: input.pincode,
          inquiryPurpose: program.inquiryPurpose,
          reference: randomUUID().replace(/-/g, "").slice(0, 20),
        }),
    ));
    if (input.monthlyIncome) dtiPct = Math.round((report.existingEmi / input.monthlyIncome) * 100);

    if (!report.hit || report.score === null) {
      // No credit file (or no score): there's nothing to assess against the rules.
      status = "DECLINED";
      noCredit = report.hit ? "NO_SCORE" : "NO_FILE";
      reasons = [report.hit ? "No credit score available" : "No retail credit history at the bureau"];
    } else {
      const result = evaluate(
        program,
        {
          score: report.score,
          dtiPct,
          defaults: report.defaults,
          income: input.monthlyIncome ?? null,
          tradelines: report.tradelines,
          enquiries30d: report.enquiries30d,
        },
        age,
      );
      status = result.approved ? "APPROVED" : "DECLINED";
      reasons = result.reasons;
      approvedLimit = result.approvedLimit;
    }
    await setPullDecision(pullId, status, approvedLimit);
  } catch (err) {
    status = "ERROR";
    mismatch = err instanceof BureauError && err.code === "IDENTITY_MISMATCH";
    reasons = [err instanceof BureauError ? err.message : "Bureau request failed"];
    if (!(err instanceof BureauError)) console.error("Bureau request failed", err);
  }

  const sealedReport = sealReport(report?.details);
  const check = await db.eligibilityCheck.create({
    data: {
      programId: program.id,
      name: input.name,
      mobile: input.mobile,
      panMasked: maskPan(input.pan),
      panHash: hashPan(input.pan),
      age,
      bureau,
      score: report?.score ?? null,
      dtiPct,
      defaults: report?.defaults ?? null,
      monthlyIncome: input.monthlyIncome ?? null,
      existingEmi: report?.existingEmi ?? null,
      bureauRef: report?.bureauRef ?? null,
      report: sealedReport,
      status,
      reasons: JSON.stringify(reasons),
      approvedLimit,
      latencyMs: Date.now() - started,
      source,
      checkedById,
    },
  });

  return {
    id: check.id,
    status,
    approvedLimit,
    reasons,
    mismatch,
    noCredit,
    score: check.score,
    existingEmi: check.existingEmi,
    dtiPct,
    bureauRef: check.bureauRef,
    hasReport: sealedReport !== null,
    checkedAt: check.createdAt,
  };
}

// A report this big isn't a real one; don't fill the database with it.
const MAX_REPORT_CHARS = 5_000_000;

/** The report, encrypted for storage. Saving it never fails the check. */
function sealReport(details: BureauReport["details"]): string | null {
  if (!details) return null;
  try {
    const sealed = encryptJson(details, { compress: true });
    return sealed.length <= MAX_REPORT_CHARS ? sealed : null;
  } catch (err) {
    console.error(`Couldn't save the credit report: ${err instanceof Error ? err.message : "unknown error"}`);
    return null;
  }
}

export function parseReasons(raw: string): string[] {
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value.map(String) : [];
  } catch {
    return [];
  }
}
