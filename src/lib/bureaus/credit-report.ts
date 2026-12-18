// The credit report as CredCap keeps it: what the bureau returned, labelled and ready to show.
// Government ID and account numbers are masked to their last four characters before it's saved.

/** A labelled value, already formatted (₹ amounts, dates). */
export type ReportFact = { label: string; value: string };

/** How one month of repayment went. */
export type PaymentTone = "ok" | "late" | "serious" | "default" | "none";

export type ReportMonth = {
  year: number;
  /** 1–12 */
  month: number;
  /** The bureau's code, e.g. 000 (on time), 30+ (30–59 days late), WOF (written off). */
  code: string;
  tone: PaymentTone;
};

export type ReportAccount = {
  kind: "RETAIL" | "MICROFINANCE";
  institution: string;
  type: string;
  ownership: string;
  /** Masked, e.g. XXXXXXXX4821. */
  number: string;
  open: boolean | null;
  status: string;
  goldLoan: boolean;
  /** Sanctioned amount, or the credit limit for cards: what late-payment rules compare with their minimum. */
  amount: number | null;
  balance: number | null;
  pastDue: number | null;
  emi: number | null;
  opened: string;
  closed: string;
  reported: string;
  /** Every other field the bureau sent for the account. */
  facts: ReportFact[];
  /** Newest month first. */
  history: ReportMonth[];
};

export type ReportScore = { type: string; name: string; value: number | null; factors: string[] };

export type ReportEnquiry = { institution: string; date: string; purpose: string; amount: number | null };

/** A part of the report CredCap has no dedicated section for, shown as it came. */
export type ReportSection = { title: string; facts: ReportFact[] };

export type CreditReportDetails = {
  version: 1;
  bureau: "EQUIFAX";
  reportDate: string;
  reference: string | null;
  scores: ReportScore[];
  person: ReportFact[];
  identities: ReportFact[];
  addresses: ReportFact[];
  phones: ReportFact[];
  emails: ReportFact[];
  summary: ReportFact[];
  microfinanceSummary: ReportFact[];
  enquirySummary: ReportFact[];
  indicators: ReportFact[];
  accounts: ReportAccount[];
  enquiries: ReportEnquiry[];
  other: ReportSection[];
};

export const TONE_RANK: Record<PaymentTone, number> = { none: 0, ok: 1, late: 2, serious: 3, default: 4 };

/** The account's worst month, newest first among equals. Null when it has no history. */
export function worstMonth(history: ReportMonth[]): ReportMonth | null {
  let worst: ReportMonth | null = null;
  for (const m of history) if (!worst || TONE_RANK[m.tone] > TONE_RANK[worst.tone]) worst = m;
  return worst;
}
