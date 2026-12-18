import { INQUIRY_PURPOSES } from "./codes";
import type {
  CreditReportDetails,
  PaymentTone,
  ReportAccount,
  ReportEnquiry,
  ReportFact,
  ReportMonth,
  ReportScore,
  ReportSection,
} from "./credit-report";
import { TONE_RANK } from "./credit-report";
import { isGoldLoan, SEVERE_DPD, SEVERE_STATUS } from "./equifax-codes";
import { arr, num, obj, parseDate, str, type Json } from "./json";

// Turns Equifax's report data (CIRReportData, or ReportData from the CIR 360 API) into the report
// CredCap keeps and shows. Only the report itself is read: never InquiryRequestInfo (it echoes the
// full PAN we sent) or the embedded PDF.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const displayDate = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
const dateText = (v: unknown) => {
  const d = parseDate(v);
  return d ? displayDate(d) : "";
};
const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

/** Keeps the last four characters of an ID or account number; a PAN keeps its last five, as elsewhere. */
export function maskNumber(value: string): string {
  const v = value.replace(/\s+/g, "").toUpperCase();
  if (/^[A-Z]{5}\d{4}[A-Z]$/.test(v)) return `XXXXX${v.slice(5)}`;
  if (v.length <= 4) return "XXXX";
  return `${"X".repeat(Math.min(v.length - 4, 8))}${v.slice(-4)}`;
}

// Fields that are numbers or IDs someone could misuse. Never kept in full.
const SENSITIVE = /idnumber|idvalue|accountnumber|^pan|aadhaar|aadhar|passport|voter|ration|licen[cs]e|^uid/i;
// Internal bookkeeping fields, and microfinance group details about other people.
const SKIP = /^(seq|id|key|source|groupid|members|kendraidmfi|branchidmfi|memberid)$/i;
const MONEY = /amount|amt|balance|due|credit|limit|income|expense|emi|value|payment|sanction|disbursed|settle|written/i;
const NOT_MONEY = /date|^no|number|count|tenure|rate|frequency|status|type|reason|months|days|age|accounts|inquiries|enquiries|cycle|installments/i;

function humanize(key: string) {
  const words = key
    .replace(/_/g, " ")
    .replace(/([a-z\d])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .toLowerCase()
    .replace(/^no of /, "number of ")
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function formatValue(key: string, raw: unknown): string {
  const s = str(raw);
  if (!s || s === "*") return "";
  if (SENSITIVE.test(key)) return maskNumber(s);
  if (/date/i.test(key) || /^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = parseDate(s);
    if (d) return displayDate(d);
  }
  const n = num(s);
  if (n !== null && MONEY.test(key) && !NOT_MONEY.test(key)) return inr(n);
  if (n !== null && /rate/i.test(key)) return `${n}%`;
  return s;
}

/** Every plain field of `o`, labelled. Nested objects and lists are left to their own sections. */
function facts(o: Json, labels: Record<string, string> = {}, skip: ReadonlySet<string> = new Set()): ReportFact[] {
  const out: ReportFact[] = [];
  for (const [key, raw] of Object.entries(o)) {
    if (skip.has(key) || SKIP.test(key) || (raw !== null && typeof raw === "object")) continue;
    const value = formatValue(key, raw);
    if (value) out.push({ label: labels[key] ?? humanize(key), value });
  }
  return out;
}

const fact = (label: string, value: string): ReportFact[] => (value ? [{ label, value }] : []);
const reported = (v: unknown) => {
  const d = dateText(v);
  return d ? `reported ${d}` : "";
};
const joined = (...parts: string[]) => parts.filter(Boolean).join(" · ");

const SUMMARY_LABELS: Record<string, string> = {
  NoOfAccounts: "Accounts",
  NoOfActiveAccounts: "Active accounts",
  NoOfWriteOffs: "Written-off accounts",
  TotalPastDue: "Total past due",
  NoOfPastDueAccounts: "Accounts past due",
  NoOfZeroBalanceAccounts: "Zero-balance accounts",
  SingleHighestCredit: "Highest credit (one account)",
  SingleHighestSanctionAmount: "Highest sanctioned (one account)",
  SingleHighestBalance: "Highest balance (one account)",
  TotalHighCredit: "Total high credit",
  AverageOpenBalance: "Average open balance",
  TotalBalanceAmount: "Total balance",
  TotalSanctionAmount: "Total sanctioned",
  TotalCreditLimit: "Total credit limit",
  TotalMonthlyPaymentAmount: "Total monthly EMIs",
  TotalWrittenOffAmount: "Total written off",
  RecentAccount: "Most recent account",
  OldestAccount: "Oldest account",
};

const ENQUIRY_SUMMARY_LABELS: Record<string, string> = {
  Total: "Total enquiries",
  Past30Days: "Last 30 days",
  Past12Months: "Last 12 months",
  Past24Months: "Last 24 months",
  Recent: "Most recent",
};

const INDICATOR_LABELS: Record<string, string> = {
  AgeOfOldestTrade: "Age of oldest account (months)",
  NumberOfOpenTrades: "Open accounts",
  AllLinesEVERWritten: "Lines ever written off",
  AllLinesEVERWrittenIn9Months: "Lines written off in 9 months",
  AllLinesEVERWrittenIn6Months: "Lines written off in 6 months",
  AccountsDeliquent: "Recently delinquent accounts",
  AccountsOpened: "Recently opened accounts",
  TotalInquiries: "Recent enquiries",
  AccountsUpdated: "Recently updated accounts",
};

const ACCOUNT_LABELS: Record<string, string> = {
  CreditLimit: "Credit limit",
  HighCredit: "High credit",
  InterestRate: "Interest rate",
  RepaymentTenure: "Tenure (months)",
  TermFrequency: "Repayment frequency",
  AssetClassification: "Asset classification",
  LastPaymentDate: "Last payment",
  WriteOffAmount: "Written-off amount",
  DateWrittenOff: "Written off on",
  SuitFiledStatus: "Suit filed",
  DisbursedAmount: "Disbursed",
  CollateralValue: "Collateral value",
  CollateralType: "Collateral type",
  DaysPastDue: "Days past due",
  MaxDaysPastDue: "Most days past due",
  LoanPurpose: "Purpose",
  NoOfInstallments: "Instalments",
  InstitutionType: "Lender type",
  Reason: "Reason",
};
// Shown in the account's headline, so not repeated among its other details.
const ACCOUNT_HEADLINE = new Set([
  "Institution", "AccountType", "LoanCategory", "OwnershipType", "AccountNumber", "Open", "AccountStatus",
  "Balance", "CurrentBalance", "SanctionAmount", "PastDueAmount", "InstallmentAmount", "DateOpened", "DateClosed", "DateReported",
]);

const ID_LABELS: Record<string, string> = {
  PANId: "PAN",
  VoterID: "Voter ID",
  RationCard: "Ration card",
  PassportID: "Passport",
  DriverLicence: "Driving licence",
  NationalIDCard: "Aadhaar",
  OtherId: "Other ID",
};
const PHONE_TYPES: Record<string, string> = { M: "Mobile", H: "Home", T: "Office", F: "Fax" };

const LATE = new Set(["01+", "30+", "SPM", "SMA", "SMA-0", "SMA0", "SMA-1", "SMA1"]);
const SERIOUS = new Set(["60+", "SMA-2", "SMA2"]);
const ON_TIME = new Set(["000", "0", "STD"]);

function codeTone(code: string): PaymentTone {
  if (SEVERE_DPD.has(code) || SEVERE_STATUS.has(code)) return "default";
  if (SERIOUS.has(code)) return "serious";
  if (LATE.has(code)) return "late";
  if (ON_TIME.has(code)) return "ok";
  return "none";
}

function toMonth(m: Json, reportYear: number): ReportMonth | null {
  const key = str(m.key);
  const mmyy = key.match(/^(\d{2})-(\d{2})$/);
  const yyyymm = key.match(/^(\d{4})-(\d{2})/);
  const [month, year] = mmyy ? [Number(mmyy[1]), 2000 + Number(mmyy[2])] : yyyymm ? [Number(yyyymm[2]), Number(yyyymm[1])] : [0, 0];
  if (month < 1 || month > 12) return null;
  const codes = [m.PaymentStatus, m.SuitFiledStatus, m.AssetClassificationStatus].map((v) => str(v).toUpperCase()).filter((c) => c && c !== "*");
  const tone = codes.reduce<PaymentTone>((worst, c) => (TONE_RANK[codeTone(c)] > TONE_RANK[worst] ? codeTone(c) : worst), "none");
  // The code worth showing: the one that made the month as bad as it is, else the payment status.
  const code = codes.find((c) => codeTone(c) === tone && tone !== "none") ?? codes[0] ?? "";
  return { year: year > reportYear ? year - 100 : year, month, code, tone };
}

function toAccount(a: Json, kind: ReportAccount["kind"], reportYear: number): ReportAccount {
  const open = str(a.Open).toLowerCase();
  const history = arr(a.History48Months ?? a.History24Months)
    .map((m) => toMonth(m, reportYear))
    .filter((m): m is ReportMonth => m !== null)
    .sort((x, y) => y.year - x.year || y.month - x.month);
  return {
    kind,
    institution: str(a.Institution) || "Lender not named",
    type: str(a.AccountType) || str(a.LoanCategory) || (kind === "MICROFINANCE" ? "Microfinance loan" : "Account"),
    ownership: str(a.OwnershipType),
    number: str(a.AccountNumber) ? maskNumber(str(a.AccountNumber)) : "",
    open: open === "yes" ? true : open === "no" ? false : null,
    status: str(a.AccountStatus),
    goldLoan: kind === "RETAIL" && isGoldLoan(a),
    amount: [a.SanctionAmount, a.CreditLimit, a.HighCredit, a.DisbursedAmount].map(num).find((n) => (n ?? 0) > 0) ?? null,
    balance: num(a.Balance) ?? num(a.CurrentBalance),
    pastDue: num(a.PastDueAmount),
    emi: num(a.InstallmentAmount),
    opened: dateText(a.DateOpened),
    closed: dateText(a.DateClosed),
    reported: dateText(a.DateReported),
    facts: facts(a, ACCOUNT_LABELS, ACCOUNT_HEADLINE),
    history,
  };
}

// Parts of the report with their own section, or left out: relatives' names (microfinance) aren't
// the applicant's details, and Error is a failed sub-report.
const HANDLED = new Set([
  "IDAndContactInfo", "RetailAccountDetails", "RetailAccountsSummary", "ScoreDetails", "Enquiries", "EnquirySummary",
  "OtherKeyInd", "RecentActivities", "IncomeDetails", "familyDetailsInfo", "MicrofinanceAccountDetails",
  "MicrofinanceAccountsSummary", "Accounts", "AccountsSummary", "Error",
]);
const HANDLED_CONTACT = new Set(["PersonalInfo", "IdentityInfo", "AddressInfo", "PhoneInfo", "EmailAddressInfo"]);

/** Whatever else the bureau sent, so nothing in the report goes unseen. */
function otherSections(o: Json, handled: ReadonlySet<string>): ReportSection[] {
  return Object.entries(o).flatMap(([key, value]) => {
    if (handled.has(key) || SKIP.test(key) || value === null || typeof value !== "object") return [];
    const list = arr(value).map((item) => facts(item)).filter((f) => f.length > 0);
    return list.map((f, i) => ({ title: list.length > 1 ? `${humanize(key)} ${i + 1}` : humanize(key), facts: f }));
  });
}

const purposeLabel = (code: string) => INQUIRY_PURPOSES.find((p) => p.code === code)?.label ?? (code ? `Purpose ${code}` : "");

export type EquifaxReportParts = {
  /** CIRReportData of the retail report, or ReportData from the CIR 360 API. */
  data: Json;
  summary: Json;
  accounts: Json[];
  /** CIRReportData of a microfinance report in the same reply, if Equifax sent one without an error. */
  microfinance: Json | null;
  reportDate: Date;
  reference: string | null;
};

export function equifaxCreditReport(parts: EquifaxReportParts): CreditReportDetails {
  const { data, reportDate } = parts;
  const year = reportDate.getUTCFullYear();
  const info = obj(data.IDAndContactInfo);
  const personal = obj(info.PersonalInfo);
  const name = obj(personal.Name);
  const fullName = str(name.FullName) || [name.FirstName, name.MiddleName, name.LastName].map(str).filter(Boolean).join(" ");

  const scores: ReportScore[] = arr(data.ScoreDetails)
    .concat(parts.microfinance ? arr(parts.microfinance.ScoreDetails) : [])
    .map((s) => ({
      type: str(s.Type),
      name: str(s.Name),
      value: num(s.Value),
      factors: arr(s.ScoringElements).map((e) => str(e.Description)).filter(Boolean),
    }));

  const enquiries: ReportEnquiry[] = arr(data.Enquiries).map((e) => ({
    institution: str(e.Institution) || "Lender not named",
    date: joined(dateText(e.Date), str(e.Time)),
    purpose: purposeLabel(str(e.RequestPurpose)),
    amount: num(e.Amount),
  }));

  return {
    version: 1,
    bureau: "EQUIFAX",
    reportDate: displayDate(reportDate),
    reference: parts.reference,
    scores,
    person: [
      ...fact("Name", fullName),
      ...facts(personal, { DateOfBirth: "Date of birth", MaritalStatus: "Marital status" }),
      ...fact("Age", str(obj(personal.Age).Age)),
      ...fact("Monthly family income", formatValue("income", obj(personal.IncomeDetails).monthlyFamilyIncome)),
      ...arr(data.IncomeDetails).flatMap((i) =>
        facts(i, { occupation: "Occupation", monthlyIncome: "Monthly income", monthlyExpense: "Monthly expense", reportedDate: "Income reported on" }),
      ),
    ],
    identities: Object.entries(obj(info.IdentityInfo)).flatMap(([type, list]) =>
      arr(list).flatMap((id) => fact(ID_LABELS[type] ?? humanize(type), joined(maskNumber(str(id.IdNumber)), reported(id.ReportedDate)))),
    ),
    addresses: arr(info.AddressInfo).flatMap((a) =>
      fact(
        str(a.Type) ? humanize(str(a.Type)) : "Address",
        joined([str(a.Address), str(a.State), str(a.Postal)].filter(Boolean).join(", "), reported(a.ReportedDate)),
      ),
    ),
    phones: arr(info.PhoneInfo).flatMap((p) =>
      fact(PHONE_TYPES[str(p.typeCode).toUpperCase()] ?? "Phone", joined(str(p.Number), reported(p.ReportedDate))),
    ),
    emails: arr(info.EmailAddressInfo).flatMap((e) => fact("Email", joined(str(e.EmailAddress), reported(e.ReportedDate)))),
    summary: facts(parts.summary, SUMMARY_LABELS),
    microfinanceSummary: parts.microfinance ? facts(obj(parts.microfinance.MicrofinanceAccountsSummary), SUMMARY_LABELS) : [],
    enquirySummary: facts(obj(data.EnquirySummary), ENQUIRY_SUMMARY_LABELS, new Set(["Purpose"])),
    indicators: [...facts(obj(data.OtherKeyInd), INDICATOR_LABELS), ...facts(obj(data.RecentActivities), INDICATOR_LABELS)],
    accounts: [
      ...parts.accounts.map((a) => toAccount(a, "RETAIL", year)),
      ...(parts.microfinance ? arr(parts.microfinance.MicrofinanceAccountDetails).map((a) => toAccount(a, "MICROFINANCE", year)) : []),
    ],
    enquiries,
    other: [...otherSections(info, HANDLED_CONTACT), ...otherSections(data, HANDLED)],
  };
}
