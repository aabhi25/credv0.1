import type { Tradeline } from "./bureaus/types";

/** A program's credit policy. Null turns a rule off. */
export type ProgramCriteria = {
  minScore: number;
  /** Maximum FOIR: existing EMIs as a percentage of monthly income. */
  maxDtiPct: number | null;
  minIncome: number | null;
  /** Most days past due allowed in the last 6, 12 and 24 months. */
  maxDpd6m: number | null;
  maxDpd12m: number | null;
  maxDpd24m: number | null;
  /** Late payment rules only look at accounts of at least this amount (0: all). */
  dpdMinAmount: number;
  /** No write-off above writeOffMinAmount in this many months. */
  writeOffMonths: number | null;
  writeOffMinAmount: number;
  /** Most credit enquiries allowed in the last 30 days. */
  maxEnquiries30d: number | null;
  /** Leave gold loans out of the late payment and write-off rules (they still count in FOIR). */
  ignoreGoldLoans: boolean;
  /** Most accounts with serious delinquency at any time in the report. */
  maxDefaults: number | null;
  minAge: number;
  maxAge: number;
  approvedLimit: number;
};

/** What the rules look at, derived from the bureau report plus the applicant's income. */
export type Assessment = {
  score: number;
  dtiPct: number | null;
  defaults: number;
  income: number | null;
  tradelines: Tradeline[];
  enquiries30d: number;
};

export type RuleResult = {
  approved: boolean;
  reasons: string[];
  approvedLimit: number;
};

export const DPD_WINDOWS = [
  { key: "maxDpd6m", months: 6 },
  { key: "maxDpd12m", months: 12 },
  { key: "maxDpd24m", months: 24 },
] as const;

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** The most days past due on any counted account in the last `months` months. */
export function worstDpd(criteria: ProgramCriteria, tradelines: Tradeline[], months: number): number {
  let worst = 0;
  for (const line of tradelines) {
    if (criteria.ignoreGoldLoans && line.goldLoan) continue;
    // An account without a reported amount still counts.
    if (line.amount !== null && line.amount < criteria.dpdMinAmount) continue;
    for (const m of line.history) if (m.monthsAgo <= months) worst = Math.max(worst, m.dpd);
  }
  return worst;
}

/** Write-offs above the program's amount within its window. Unknown amounts or dates count. */
export function recentWriteOffs(criteria: ProgramCriteria, tradelines: Tradeline[], months: number): number {
  return tradelines.filter(
    (line) =>
      !(criteria.ignoreGoldLoans && line.goldLoan) &&
      line.writeOff !== null &&
      (line.writeOff.monthsAgo === null || line.writeOff.monthsAgo <= months) &&
      (line.writeOff.amount === null || line.writeOff.amount > criteria.writeOffMinAmount),
  ).length;
}

export function evaluate(criteria: ProgramCriteria, report: Assessment, age: number): RuleResult {
  const reasons: string[] = [];
  if (report.score < criteria.minScore) reasons.push(`Score below ${criteria.minScore}`);

  for (const { key, months } of DPD_WINDOWS) {
    const limit = criteria[key];
    if (limit !== null && worstDpd(criteria, report.tradelines, months) > limit) {
      reasons.push(`Paid ${limit + 1}+ days late in the last ${months} months`);
    }
  }
  if (criteria.writeOffMonths !== null && recentWriteOffs(criteria, report.tradelines, criteria.writeOffMonths) > 0) {
    reasons.push(`Write-off over ${inr(criteria.writeOffMinAmount)} in the last ${criteria.writeOffMonths} months`);
  }
  if (criteria.maxEnquiries30d !== null && report.enquiries30d > criteria.maxEnquiries30d) {
    reasons.push(`${report.enquiries30d} credit enquiries in the last month, max ${criteria.maxEnquiries30d}`);
  }

  if (criteria.minIncome !== null) {
    if (report.income === null) reasons.push("Income not given");
    else if (report.income < criteria.minIncome) reasons.push(`Income below ${inr(criteria.minIncome)}`);
  }
  if (criteria.maxDtiPct !== null) {
    if (report.dtiPct === null) {
      if (criteria.minIncome === null) reasons.push("Income not given");
    } else if (report.dtiPct > criteria.maxDtiPct) reasons.push(`FOIR above ${criteria.maxDtiPct}%`);
  }

  if (criteria.maxDefaults !== null && report.defaults > criteria.maxDefaults) {
    reasons.push(`${report.defaults} default(s), max ${criteria.maxDefaults}`);
  }
  if (age < criteria.minAge || age > criteria.maxAge) {
    reasons.push(`Age ${age} outside ${criteria.minAge}–${criteria.maxAge}`);
  }
  const approved = reasons.length === 0;
  return { approved, reasons, approvedLimit: approved ? criteria.approvedLimit : 0 };
}
