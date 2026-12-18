import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { worstMonth } from "./credit-report";
import { parseEquifaxResponse } from "./equifax";
import { maskNumber } from "./equifax-report";

// Synthetic, following the structure of Equifax's IDCCR sample response.

const PAN = "ABCDE1234F";
const month = (key: string, status: string, suit = "*", asset = "*") => ({
  key,
  PaymentStatus: status,
  SuitFiledStatus: suit,
  AssetClassificationStatus: asset,
});

const retail = {
  IDAndContactInfo: {
    PersonalInfo: {
      Name: { FullName: "ASHA VERMA" },
      DateOfBirth: "1990-05-14",
      Gender: "Female",
      Age: { Age: "36" },
      Occupation: "Salaried",
    },
    IdentityInfo: {
      PANId: [{ seq: "1", ReportedDate: "2017-05-31", IdNumber: PAN }],
      VoterID: [{ seq: "1", ReportedDate: "2016-03-07", IdNumber: "XYZ9876543" }],
    },
    AddressInfo: [{ Seq: "1", ReportedDate: "2017-04-05", Address: "12 MG ROAD BENGALURU", State: "KA", Postal: "560038" }],
    PhoneInfo: [{ seq: "1", typeCode: "M", ReportedDate: "2017-04-05", Number: "9876543210" }],
    EmailAddressInfo: [{ seq: "1", EmailAddress: "asha@example.com", ReportedDate: "2018-01-31" }],
  },
  RetailAccountDetails: [
    {
      seq: "1",
      AccountNumber: "500012345678",
      Institution: "Bank A",
      AccountType: "Personal Loan",
      OwnershipType: "Individual",
      Balance: "52000",
      PastDueAmount: "0",
      Open: "Yes",
      SanctionAmount: "200000",
      InstallmentAmount: "6742",
      DateOpened: "2024-02-06",
      DateReported: "2026-11-30",
      InterestRate: "14.5",
      RepaymentTenure: "36",
      AccountStatus: "Standard",
      History48Months: [month("11-26", "000"), month("10-26", "30+"), month("09-26", "000", "*", "STD")],
    },
    {
      seq: "2",
      AccountNumber: "GL998877",
      Institution: "Finance B",
      AccountType: "Gold Loan",
      Balance: "0",
      Open: "No",
      SanctionAmount: "60000",
      DateOpened: "2025-01-10",
      DateClosed: "2025-09-30",
      AccountStatus: "Closed Account",
      History48Months: [month("08-25", "90+"), month("07-25", "60+"), month("12-99", "000")],
    },
  ],
  RetailAccountsSummary: { NoOfAccounts: "2", NoOfActiveAccounts: "1", TotalMonthlyPaymentAmount: "6742", TotalPastDue: "0" },
  ScoreDetails: [{ Type: "ERS", Version: "4.0", Name: "ERS4.0", Value: "703", ScoringElements: [{ seq: "1", Description: "Total Utilization" }] }],
  Enquiries: [{ seq: "1", Institution: "Lender C", Date: "2026-10-02", Time: "18:40", RequestPurpose: "05", Amount: "100000" }],
  EnquirySummary: { Purpose: "ALL", Total: "1", Past30Days: "0", Past12Months: "1", Past24Months: "1" },
  OtherKeyInd: { AgeOfOldestTrade: "34", NumberOfOpenTrades: "1" },
  DisputeRemarks: { Remark: "Under review", RaisedOn: "2026-06-01" },
};

const microfinance = {
  MicrofinanceAccountDetails: [
    {
      seq: "1",
      AccountNumber: "MF1234567",
      Institution: "MFI D",
      LoanCategory: "JLG Individual",
      Open: "Yes",
      SanctionAmount: "30000",
      CurrentBalance: "12000",
      DaysPastDue: "0",
      KeyPerson: { Name: "SOMEONE ELSE", RelationType: "Husband" },
      AdditionalMFIDetails: { MFIIdentification: { PANId: [{ IdNumber: PAN }] } },
      History24Months: [month("11-26", "000")],
    },
  ],
  MicrofinanceAccountsSummary: { NoOfActiveAccounts: "1", TotalBalanceAmount: "12000" },
  ScoreDetails: [{ Type: "MRS", Name: "Microfinance Risk Score", Value: "535" }],
  familyDetailsInfo: { relatives: [{ AdditionalNameType: "K01", AdditionalName: "SOMEONE ELSE" }] },
};

function reply(mfi: Record<string, unknown> | null, mfiError = false) {
  return {
    InquiryResponseHeader: { ClientID: "MEMBER0001", ReportOrderNO: "99887766", SuccessCode: "1", Date: "2026-12-18" },
    InquiryRequestInfo: { FirstName: "ASHA VERMA", IDDetails: [{ IDType: "T", IDValue: PAN }] },
    CCRResponse: {
      Status: "1",
      CIRReportDataLst: [
        {
          InquiryResponseHeader: { HitCode: "10", ProductCode: ["ICCRR"], Date: "2026-12-18" },
          InquiryRequestInfo: { IDDetails: [{ IDType: "T", IDValue: PAN }] },
          CIRReportData: retail,
        },
        ...(mfi
          ? [
              {
                InquiryResponseHeader: { ProductCode: ["ICCRM"] },
                ...(mfiError && { Error: { ErrorCode: "GSWDOE992", ErrorMsg: "memberObject is null" } }),
                CIRReportData: mfi,
              },
            ]
          : []),
      ],
    },
    EncodedPdf: "JVBERi0xLjQK",
  };
}

const details = (mfi: Record<string, unknown> | null = null, mfiError = false) => {
  const d = parseEquifaxResponse(reply(mfi, mfiError)).details;
  assert.ok(d);
  return d;
};

describe("the full credit report", () => {
  it("never keeps a full PAN, ID or account number", () => {
    const json = JSON.stringify(details(microfinance));
    assert.ok(!json.includes(PAN), "full PAN");
    assert.ok(!json.includes("XYZ9876543"), "full voter ID");
    assert.ok(!json.includes("500012345678"), "full account number");
    assert.ok(!json.includes("JVBERi0"), "embedded PDF");
    const d = details();
    assert.deepEqual(d.identities, [
      { label: "PAN", value: "XXXXX1234F · reported 31 May 2017" },
      { label: "Voter ID", value: "XXXXXX6543 · reported 7 Mar 2016" },
    ]);
    assert.equal(d.accounts[0].number, "XXXXXXXX5678");
  });

  it("masks numbers to their last four characters", () => {
    assert.equal(maskNumber("abcde1234f"), "XXXXX1234F");
    assert.equal(maskNumber("1234 5678 9012"), "XXXXXXXX9012");
    assert.equal(maskNumber("123"), "XXXX");
  });

  it("keeps the person's details, contacts and score", () => {
    const d = details();
    assert.deepEqual(d.person.slice(0, 4), [
      { label: "Name", value: "ASHA VERMA" },
      { label: "Date of birth", value: "14 May 1990" },
      { label: "Gender", value: "Female" },
      { label: "Occupation", value: "Salaried" },
    ]);
    assert.deepEqual(d.phones, [{ label: "Mobile", value: "9876543210 · reported 5 Apr 2017" }]);
    assert.deepEqual(d.emails, [{ label: "Email", value: "asha@example.com · reported 31 Jan 2018" }]);
    assert.deepEqual(d.addresses, [{ label: "Address", value: "12 MG ROAD BENGALURU, KA, 560038 · reported 5 Apr 2017" }]);
    assert.deepEqual(d.scores, [{ type: "ERS", name: "ERS4.0", value: 703, factors: ["Total Utilization"] }]);
    assert.equal(d.reportDate, "18 Dec 2026");
    assert.equal(d.reference, "99887766");
  });

  it("labels and formats every account field", () => {
    const [loan, gold] = details().accounts;
    assert.equal(loan.institution, "Bank A");
    assert.equal(loan.open, true);
    assert.equal(loan.amount, 200000);
    assert.equal(loan.emi, 6742);
    assert.equal(loan.opened, "6 Feb 2024");
    assert.deepEqual(loan.facts, [
      { label: "Interest rate", value: "14.5%" },
      { label: "Tenure (months)", value: "36" },
    ]);
    assert.equal(gold.goldLoan, true);
    assert.equal(gold.closed, "30 Sep 2025");
  });

  it("reads payment history newest first, with how late each month was", () => {
    const [loan, gold] = details().accounts;
    assert.deepEqual(
      loan.history.map((m) => [m.year, m.month, m.code, m.tone]),
      [
        [2026, 11, "000", "ok"],
        [2026, 10, "30+", "late"],
        [2026, 9, "000", "ok"],
      ],
    );
    assert.deepEqual(worstMonth(loan.history), { year: 2026, month: 10, code: "30+", tone: "late" });
    // A two-digit year after the report's own is from the last century.
    assert.deepEqual(gold.history.at(-1), { year: 1999, month: 12, code: "000", tone: "ok" });
    assert.deepEqual(worstMonth(gold.history), { year: 2025, month: 8, code: "90+", tone: "default" });
  });

  it("shows a written-off or suit-filed month as a default whatever the payment status", () => {
    const data = structuredClone(retail);
    data.RetailAccountDetails[0].History48Months = [month("11-26", "000", "SF"), month("10-26", "STD", "*", "WOF")];
    const body = reply(null);
    body.CCRResponse.CIRReportDataLst[0].CIRReportData = data;
    const history = parseEquifaxResponse(body).details!.accounts[0].history;
    assert.deepEqual(
      history.map((m) => [m.code, m.tone]),
      [
        ["SF", "default"],
        ["WOF", "default"],
      ],
    );
  });

  it("lists enquiries and summaries in words", () => {
    const d = details();
    assert.deepEqual(d.enquiries, [{ institution: "Lender C", date: "2 Oct 2026 · 18:40", purpose: "Personal Loan", amount: 100000 }]);
    assert.deepEqual(d.enquirySummary.map((f) => f.label), ["Total enquiries", "Last 30 days", "Last 12 months", "Last 24 months"]);
    assert.deepEqual(d.summary, [
      { label: "Accounts", value: "2" },
      { label: "Active accounts", value: "1" },
      { label: "Total monthly EMIs", value: "₹6,742" },
      { label: "Total past due", value: "₹0" },
    ]);
  });

  it("keeps parts of the report it has no section for", () => {
    assert.deepEqual(details().other, [
      { title: "Dispute remarks", facts: [{ label: "Remark", value: "Under review" }, { label: "Raised on", value: "1 Jun 2026" }] },
    ]);
  });

  it("adds microfinance accounts without other people's details", () => {
    const d = details(microfinance);
    const mf = d.accounts.filter((a) => a.kind === "MICROFINANCE");
    assert.equal(mf.length, 1);
    assert.equal(mf[0].type, "JLG Individual");
    assert.equal(mf[0].balance, 12000);
    assert.equal(mf[0].goldLoan, false);
    assert.deepEqual(d.microfinanceSummary, [
      { label: "Active accounts", value: "1" },
      { label: "Total balance", value: "₹12,000" },
    ]);
    assert.deepEqual(d.scores.map((s) => s.type), ["ERS", "MRS"]);
    assert.ok(!JSON.stringify(d).includes("SOMEONE ELSE"));
  });

  it("leaves out a microfinance report that failed, and doesn't let it change the decision figures", () => {
    const withError = parseEquifaxResponse(reply(microfinance, true));
    assert.equal(withError.details!.accounts.filter((a) => a.kind === "MICROFINANCE").length, 0);
    const without = parseEquifaxResponse(reply(null));
    assert.equal(withError.score, without.score);
    assert.equal(withError.existingEmi, without.existingEmi);
    assert.equal(withError.defaults, without.defaults);
  });
});
