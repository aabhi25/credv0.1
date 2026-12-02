import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Tradeline } from "./bureaus/types";
import { evaluate, type Assessment, type ProgramCriteria } from "./rules";
import { applicantSchemaFor, programSchema } from "./validation";

// Every rule off except the ones a test turns on.
const off: ProgramCriteria = {
  minScore: 650,
  maxDtiPct: null,
  minIncome: null,
  maxDpd6m: null,
  maxDpd12m: null,
  maxDpd24m: null,
  dpdMinAmount: 0,
  writeOffMonths: null,
  writeOffMinAmount: 0,
  maxEnquiries30d: null,
  ignoreGoldLoans: false,
  maxDefaults: null,
  minAge: 21,
  maxAge: 60,
  approvedLimit: 50000,
};
const criteria: ProgramCriteria = { ...off, maxDtiPct: 40, maxDefaults: 0 };
const report: Assessment = { score: 703, dtiPct: 13, defaults: 0, income: 50000, tradelines: [], enquiries30d: 0 };

describe("DTI rule", () => {
  it("declines a DTI above the limit", () => {
    assert.equal(evaluate(criteria, report, 30).approved, true);
    assert.deepEqual(evaluate(criteria, { ...report, dtiPct: 41 }, 30).reasons, ["FOIR above 40%"]);
  });

  it("doesn't approve without an income when DTI is checked", () => {
    assert.deepEqual(evaluate(criteria, { ...report, dtiPct: null }, 30).reasons, ["Income not given"]);
  });

  it("is skipped when the program doesn't check DTI, and the other rules still apply", () => {
    const off = { ...criteria, maxDtiPct: null };
    assert.equal(evaluate(off, { ...report, dtiPct: null }, 30).approved, true);
    assert.equal(evaluate(off, { ...report, dtiPct: 95 }, 30).approved, true);
    assert.equal(evaluate(off, { ...report, dtiPct: null, score: 600 }, 30).approved, false);
    assert.equal(evaluate(off, { ...report, dtiPct: null, defaults: 1 }, 30).approved, false);
    assert.equal(evaluate(off, { ...report, dtiPct: null }, 66).approved, false);
  });
});

// Caprion's EdTech policy, as set up from their sheet.
const edtech: ProgramCriteria = {
  ...off,
  minScore: 701,
  maxDtiPct: 60,
  minIncome: 18000,
  maxDpd6m: 30,
  maxDpd12m: 60,
  maxDpd24m: 89,
  dpdMinAmount: 5000,
  writeOffMonths: 24,
  writeOffMinAmount: 2000,
  maxEnquiries30d: 4,
  ignoreGoldLoans: true,
  approvedLimit: 40000,
};
const line = (dpd: [monthsAgo: number, days: number][], extra: Partial<Tradeline> = {}): Tradeline => ({
  goldLoan: false,
  amount: 50000,
  history: dpd.map(([monthsAgo, d]) => ({ monthsAgo, dpd: d })),
  writeOff: null,
  ...extra,
});
const check = (assessment: Partial<Assessment>) => evaluate(edtech, { ...report, income: 30000, dtiPct: 20, ...assessment }, 30);

describe("Caprion's sheet rules", () => {
  it("approves a clean applicant with the program's offer", () => {
    assert.deepEqual(check({ tradelines: [line([[0, 0], [3, 29], [20, 89]])] }), { approved: true, reasons: [], approvedLimit: 40000 });
  });

  it("needs a score above 700", () => {
    assert.deepEqual(check({ score: 700 }).reasons, ["Score below 701"]);
    assert.equal(check({ score: 701 }).approved, true);
  });

  it("applies each late payment window, counting a 30\u201359 band as over 30 days", () => {
    assert.deepEqual(check({ tradelines: [line([[6, 59]])] }).reasons, ["Paid 31+ days late in the last 6 months"]);
    assert.equal(check({ tradelines: [line([[7, 59]])] }).approved, true);
    assert.deepEqual(check({ tradelines: [line([[12, 89]])] }).reasons, ["Paid 61+ days late in the last 12 months"]);
    assert.deepEqual(check({ tradelines: [line([[24, 119]])] }).reasons, ["Paid 90+ days late in the last 24 months"]);
    assert.equal(check({ tradelines: [line([[25, 9999]])] }).approved, true);
  });

  it("ignores small accounts and gold loans in late payment checks, but not accounts of unknown size", () => {
    assert.equal(check({ tradelines: [line([[1, 119]], { amount: 4999 })] }).approved, true);
    assert.equal(check({ tradelines: [line([[1, 119]], { goldLoan: true })] }).approved, true);
    assert.equal(check({ tradelines: [line([[1, 119]], { amount: null })] }).approved, false);
    assert.equal(evaluate({ ...edtech, ignoreGoldLoans: false }, { ...report, income: 30000, tradelines: [line([[1, 119]], { goldLoan: true })] }, 30).approved, false);
  });

  it("declines write-offs over \u20b92,000 in 24 months, counting unknown amounts and dates", () => {
    const wo = (amount: number | null, monthsAgo: number | null) => check({ tradelines: [line([], { writeOff: { amount, monthsAgo } })] });
    assert.deepEqual(wo(2500, 10).reasons, ["Write-off over \u20b92,000 in the last 24 months"]);
    assert.equal(wo(2000, 10).approved, true);
    assert.equal(wo(50000, 25).approved, true);
    assert.equal(wo(null, 10).approved, false);
    assert.equal(wo(2500, null).approved, false);
  });

  it("allows fewer than 5 enquiries in the last month", () => {
    assert.equal(check({ enquiries30d: 4 }).approved, true);
    assert.deepEqual(check({ enquiries30d: 5 }).reasons, ["5 credit enquiries in the last month, max 4"]);
  });

  it("checks minimum income and FOIR", () => {
    assert.deepEqual(check({ income: 17999 }).reasons, ["Income below \u20b918,000"]);
    assert.deepEqual(check({ dtiPct: 61 }).reasons, ["FOIR above 60%"]);
    assert.deepEqual(check({ income: null, dtiPct: null }).reasons, ["Income not given"]);
  });
});

describe("income", () => {
  const applicant = { name: "Asha Verma", mobile: "9876543210", pan: "ABCDE1234F", dob: "1990-05-14", address: "12 MG Road, Bengaluru", state: "KA", pincode: "560038", monthlyIncome: "" };

  it("is required only when the program checks FOIR or minimum income", () => {
    assert.equal(applicantSchemaFor({ maxDtiPct: 40, minIncome: null }).safeParse(applicant).success, false);
    assert.equal(applicantSchemaFor({ maxDtiPct: null, minIncome: 18000 }).safeParse(applicant).success, false);
    assert.equal(applicantSchemaFor({ maxDtiPct: 40, minIncome: null }).safeParse({ ...applicant, monthlyIncome: "50,000" }).success, true);
    const parsed = applicantSchemaFor({ maxDtiPct: null, minIncome: null }).safeParse({ ...applicant, monthlyIncome: "50000" });
    assert.ok(parsed.success && !("monthlyIncome" in parsed.data));
  });

  it("saves a blank DTI as not checked, and keeps 0 as a real limit", () => {
    const program = {
      name: "Loans", slug: "loans", category: "Consumer", bureau: "EQUIFAX", inquiryPurpose: "06", minScore: "650", maxDefaults: "",
      minIncome: "", maxDpd6m: "30", maxDpd12m: "", maxDpd24m: "", dpdMinAmount: "5000", writeOffMonths: "", writeOffMinAmount: "0",
      maxEnquiries30d: "", ignoreGoldLoans: true, minAge: "21", maxAge: "60", approvedLimit: "50000", active: true,
    };
    const dti = (maxDtiPct: unknown) => programSchema.safeParse({ ...program, maxDtiPct });
    assert.equal(dti("").data?.maxDtiPct, null);
    assert.equal(dti("0").data?.maxDtiPct, 0);
    assert.equal(dti("40").data?.maxDtiPct, 40);
    assert.equal(dti("101").success, false);
    assert.equal(dti(undefined).success, false);
    assert.equal(dti("40").data?.maxDefaults, null);
    assert.equal(dti("40").data?.maxDpd6m, 30);
  });
});
