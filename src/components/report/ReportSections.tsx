import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Card, CardHeader } from "@/components/ui";
import {
  worstMonth,
  type CreditReportDetails,
  type PaymentTone,
  type ReportAccount,
  type ReportFact,
  type ReportMonth,
} from "@/lib/bureaus/credit-report";
import { formatInr } from "@/lib/format";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const TONE_CLASS: Record<PaymentTone, string> = {
  ok: "bg-emerald-50 text-emerald-700",
  late: "bg-amber-100 text-amber-800",
  serious: "bg-orange-200 text-orange-900",
  default: "bg-rose-200 text-rose-800",
  none: "bg-slate-100 text-slate-400",
};

const LEGEND: { tone: PaymentTone; label: string }[] = [
  { tone: "ok", label: "On time (000, STD)" },
  { tone: "late", label: "1–59 days late" },
  { tone: "serious", label: "60–89 days late" },
  { tone: "default", label: "90+ days late, written off, settled…" },
  { tone: "none", label: "No data, new or closed" },
];

/** What the program's late-payment and write-off rules do with an account. */
export type RuleSettings = { ignoreGoldLoans: boolean; dpdMinAmount: number };

export function Facts({ items }: { items: ReportFact[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((f, i) => (
        <div key={i} className="min-w-0">
          <dt className="text-xs text-slate-500">{f.label}</dt>
          <dd className="mt-0.5 break-words text-sm text-slate-900">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function FactList({ title, items }: { title: string; items: ReportFact[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</h3>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {items.map((f, i) => (
          <li key={i} className="flex flex-col gap-0.5 px-3 py-2 text-sm sm:flex-row sm:gap-4">
            <span className="shrink-0 text-xs text-slate-500 sm:w-28 sm:pt-0.5">{f.label}</span>
            <span className="min-w-0 break-words text-slate-900">{f.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader title={title} subtitle={subtitle} />
      <div className="space-y-5 p-5">{children}</div>
    </Card>
  );
}

const Chip = ({ className, children }: { className: string; children: ReactNode }) => (
  <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${className}`}>{children}</span>
);

function HistoryGrid({ history }: { history: ReportMonth[] }) {
  const years = [...new Set(history.map((m) => m.year))].sort((a, b) => b - a);
  const at = new Map(history.map((m) => [`${m.year}-${m.month}`, m]));
  return (
    <div className="overflow-x-auto">
      <table className="text-[11px] tabular-nums">
        <thead>
          <tr>
            <th />
            {MONTHS.map((m) => (
              <th key={m} className="px-0.5 pb-1 text-center font-medium text-slate-400">
                {m}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {years.map((year) => (
            <tr key={year}>
              <th className="pr-2 text-left font-medium text-slate-500">{year}</th>
              {MONTHS.map((name, i) => {
                const m = at.get(`${year}-${i + 1}`);
                return (
                  <td key={name} className="p-0.5">
                    <span
                      title={m ? `${name} ${year}: ${m.code || "no data"}` : undefined}
                      className={`flex h-6 w-11 items-center justify-center rounded font-medium ${m ? TONE_CLASS[m.tone] : "bg-slate-50"}`}
                    >
                      {m?.code ?? ""}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const LATE_TONES = new Set<PaymentTone>(["late", "serious", "default"]);
const SHOWN_LATE_MONTHS = 12;

/** The late or missed months in words, so they're seen without scrolling the grid on a phone. */
function LateMonths({ history }: { history: ReportMonth[] }) {
  const late = history.filter((m) => LATE_TONES.has(m.tone));
  if (late.length === 0) {
    return history.some((m) => m.tone === "ok") ? <p className="text-sm text-emerald-700">On time in every month reported.</p> : null;
  }
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm text-slate-700">
      <span>Late or missed:</span>
      {late.slice(0, SHOWN_LATE_MONTHS).map((m) => (
        <Chip key={`${m.year}-${m.month}`} className={TONE_CLASS[m.tone]}>
          {MONTHS[m.month - 1]} {m.year} · {m.code}
        </Chip>
      ))}
      {late.length > SHOWN_LATE_MONTHS && <span className="text-xs text-slate-500">and {late.length - SHOWN_LATE_MONTHS} more</span>}
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-500">
      {LEGEND.map(({ tone, label }) => (
        <span key={tone} className="inline-flex items-center gap-1.5">
          <span className={`h-3 w-3 rounded-sm ${TONE_CLASS[tone]}`} />
          {label}
        </span>
      ))}
    </div>
  );
}

const money = (n: number | null) => (n === null ? "—" : formatInr(n));

function AccountCard({ account: a, rules }: { account: ReportAccount; rules: RuleSettings }) {
  const worst = worstMonth(a.history);
  const late = worst && worst.tone !== "ok" && worst.tone !== "none";
  const smallForRules = rules.dpdMinAmount > 0 && a.amount !== null && a.amount < rules.dpdMinAmount;
  return (
    <details className="group rounded-lg border border-slate-200 open:border-slate-300">
      <summary className="flex cursor-pointer list-none flex-col gap-2 px-4 py-3 hover:bg-slate-50/70 [&::-webkit-details-marker]:hidden">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-medium text-slate-900">
              {a.institution} <span className="font-normal text-slate-500">· {a.type}</span>
            </div>
            <div className="mt-0.5 text-xs text-slate-500">
              {[a.ownership, a.number && <span className="font-mono">{a.number}</span>, a.opened && `Opened ${a.opened}`, a.closed && `Closed ${a.closed}`]
                .filter(Boolean)
                .map((part, i) => (
                  <span key={i}>
                    {i > 0 && " · "}
                    {part}
                  </span>
                ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {a.open !== null && (
              <Chip className={a.open ? "bg-navy-50 text-navy-800" : "bg-slate-100 text-slate-600"}>{a.open ? "Open" : "Closed"}</Chip>
            )}
            {late ? (
              <Chip className={TONE_CLASS[worst.tone]}>
                Worst: {worst.code} in {MONTHS[worst.month - 1]} {worst.year}
              </Chip>
            ) : (
              worst?.tone === "ok" && <Chip className={TONE_CLASS.ok}>Always on time</Chip>
            )}
            {a.kind === "MICROFINANCE" && <Chip className="bg-violet-50 text-violet-700">Microfinance: not assessed</Chip>}
            {a.goldLoan && (
              <Chip className="bg-yellow-50 text-yellow-800 ring-1 ring-yellow-200">
                {rules.ignoreGoldLoans ? "Gold loan: not counted for late payments or write-offs" : "Gold loan"}
              </Chip>
            )}
            {a.kind === "RETAIL" && !(a.goldLoan && rules.ignoreGoldLoans) && smallForRules && (
              <Chip className="bg-slate-100 text-slate-600">Under {formatInr(rules.dpdMinAmount)}: late payments not counted</Chip>
            )}
            <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
          {[
            ["Sanctioned / limit", money(a.amount)],
            ["Balance", money(a.balance)],
            ["Past due", money(a.pastDue)],
            ["EMI", money(a.emi)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className="tabular-nums text-sm text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      </summary>
      <div className="space-y-4 border-t border-slate-100 px-4 py-4">
        {a.status && (
          <p className="text-sm">
            <span className="text-slate-500">Status: </span>
            <span className="text-slate-900">{a.status}</span>
            {a.reported && <span className="text-slate-500"> · reported {a.reported}</span>}
          </p>
        )}
        {a.history.length > 0 ? (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Payment history</h4>
            <LateMonths history={a.history} />
            <HistoryGrid history={a.history} />
          </div>
        ) : (
          <p className="text-sm text-slate-500">No month-by-month payment history in the report.</p>
        )}
        {a.facts.length > 0 && <Facts items={a.facts} />}
      </div>
    </details>
  );
}

export function ReportSections({ report, rules }: { report: CreditReportDetails; rules: RuleSettings }) {
  const retail = report.accounts.filter((a) => a.kind === "RETAIL");
  const microfinance = report.accounts.filter((a) => a.kind === "MICROFINANCE");
  const openCount = retail.filter((a) => a.open).length;
  return (
    <>
      <Section title="Personal details" subtitle="As Equifax has them. ID numbers show only their last characters.">
        {report.person.length > 0 && <Facts items={report.person} />}
        <div className="grid gap-5 lg:grid-cols-2">
          <FactList title="Identity documents" items={report.identities} />
          <FactList title="Phones" items={report.phones} />
          <FactList title="Emails" items={report.emails} />
          <FactList title="Addresses" items={report.addresses} />
        </div>
      </Section>

      {report.summary.length > 0 && (
        <Section title="Accounts summary">
          <Facts items={report.summary} />
        </Section>
      )}

      <Section
        title={`Accounts (${retail.length})`}
        subtitle={`${openCount} open. Click an account for its month-by-month payment history and every detail Equifax sent.`}
      >
        <Legend />
        {retail.length > 0 ? (
          <div className="space-y-2">
            {retail.map((a, i) => (
              <AccountCard key={i} account={a} rules={rules} />
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">No retail accounts in the report.</p>
        )}
        <p className="text-xs text-slate-400">Labels about what is &ldquo;not counted&rdquo; follow the program&apos;s current settings.</p>
      </Section>

      {microfinance.length > 0 && (
        <Section
          title={`Microfinance accounts (${microfinance.length})`}
          subtitle="Equifax's microfinance report. CredCap assesses retail credit only, so these don't affect the decision."
        >
          {report.microfinanceSummary.length > 0 && <Facts items={report.microfinanceSummary} />}
          <div className="space-y-2">
            {microfinance.map((a, i) => (
              <AccountCard key={i} account={a} rules={rules} />
            ))}
          </div>
        </Section>
      )}

      <Section title={`Enquiries (${report.enquiries.length})`} subtitle="Lenders that pulled this person's credit report.">
        {report.enquirySummary.length > 0 && <Facts items={report.enquirySummary} />}
        {report.enquiries.length > 0 ? (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Lender</th>
                  <th className="px-3 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 font-medium">Purpose</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.enquiries.map((e, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 text-slate-900">{e.institution}</td>
                    <td className="px-3 py-2 tabular-nums text-slate-600">{e.date || "—"}</td>
                    <td className="px-3 py-2 text-slate-600">{e.purpose || "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-600">{money(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-slate-500">No enquiries listed.</p>
        )}
      </Section>

      {(report.indicators.length > 0 || report.other.length > 0) && (
        <Section title="Other details">
          {report.indicators.length > 0 && <Facts items={report.indicators} />}
          {report.other.map((s, i) => (
            <div key={i} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">{s.title}</h3>
              <Facts items={s.facts} />
            </div>
          ))}
        </Section>
      )}
    </>
  );
}
