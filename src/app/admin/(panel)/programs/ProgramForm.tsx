"use client";

import { useActionState, useState, useTransition, type FormEvent, type ReactNode } from "react";
import type { Program } from "@prisma/client";
import { AlertTriangle, Check, CircleCheck, Link2, Loader2 } from "lucide-react";
import { BureauStatusBadge, Button, inputClass, Switch } from "@/components/ui";
import { formatInr } from "@/lib/format";
import { INQUIRY_PURPOSES } from "@/lib/bureaus/codes";
import { DEFAULT_POLICY, slugify } from "@/lib/default-programs";
import { BUREAU_LABELS, BUREAUS, type BureauCode, type BureauStatus } from "@/lib/bureaus/types";
import { saveProgram, type ProgramFormState } from "./actions";

type Values = {
  name: string;
  slug: string;
  category: string;
  description: string;
  bureau: string;
  inquiryPurpose: string;
  minScore: number;
  /** Null turns a rule off. */
  maxDtiPct: number | null;
  minIncome: number | null;
  maxDpd6m: number | null;
  maxDpd12m: number | null;
  maxDpd24m: number | null;
  dpdMinAmount: number;
  writeOffMonths: number | null;
  writeOffMinAmount: number;
  maxEnquiries30d: number | null;
  ignoreGoldLoans: boolean;
  maxDefaults: number | null;
  minAge: number;
  maxAge: number;
  approvedLimit: number;
  active: boolean;
  employeesOnly: boolean;
};

// New programs start from the default policy (Caprion's sheet). Each rule can be changed or turned off.
const DEFAULTS: Values = {
  ...DEFAULT_POLICY,
  name: "",
  slug: "",
  category: "",
  description: "",
  maxDtiPct: 60,
  minIncome: 25000,
  approvedLimit: 50000,
  active: true,
  employeesOnly: false,
};

const COMMON_CATEGORIES = ["Education", "Consumer Brands", "Personal Loan", "Two-Wheeler", "Home Improvement", "Healthcare"];

// Score bands on the 300–900 Indian bureau scale.
const SCORE_BANDS = [
  { label: "Poor", from: 300, to: 549, color: "bg-rose-400", text: "text-rose-700" },
  { label: "Fair", from: 550, to: 649, color: "bg-amber-400", text: "text-amber-700" },
  { label: "Good", from: 650, to: 749, color: "bg-emerald-400", text: "text-emerald-700" },
  { label: "Excellent", from: 750, to: 900, color: "bg-emerald-600", text: "text-emerald-800" },
];
const SCORE_PRESETS = [
  { label: "Lenient", value: 600 },
  { label: "Standard", value: 650 },
  { label: "Strict", value: 700 },
  { label: "Prime", value: 750 },
];
const DEFAULT_DTI = 60;
const DEFAULT_INCOME = 25000;
// Late payment limits. Equifax reports bands (1–29, 30–59, 60–89, 90+ days) and a band counts at its top.
const DPD_LIMITS: { value: number | null; label: string }[] = [
  { value: null, label: "Not checked" },
  { value: 0, label: "No late payment" },
  { value: 30, label: "Up to 30 days" },
  { value: 60, label: "Up to 60 days" },
  { value: 89, label: "Under 90 days" },
];
const DPD_RULES = [
  { key: "maxDpd6m", label: "Last 6 months" },
  { key: "maxDpd12m", label: "Last 12 months" },
  { key: "maxDpd24m", label: "Last 24 months" },
] as const;
const LIMIT_PRESETS = [25_000, 50_000, 1_00_000, 3_00_000, 5_00_000];

function scoreBand(score: number) {
  return SCORE_BANDS.find((b) => score >= b.from && score <= b.to) ?? SCORE_BANDS[0];
}

function shortInr(n: number) {
  if (n >= 1_00_000) return `₹${(n / 1_00_000).toString().replace(/\.0+$/, "")}L`;
  return `₹${n / 1000}K`;
}

function toValues(p: Program | undefined, fallbackBureau: string): Values {
  if (!p) return { ...DEFAULTS, bureau: fallbackBureau };
  return {
    name: p.name,
    slug: p.slug,
    category: p.category,
    description: p.description,
    bureau: p.bureau,
    inquiryPurpose: p.inquiryPurpose,
    minScore: p.minScore,
    maxDtiPct: p.maxDtiPct,
    minIncome: p.minIncome,
    maxDpd6m: p.maxDpd6m,
    maxDpd12m: p.maxDpd12m,
    maxDpd24m: p.maxDpd24m,
    dpdMinAmount: p.dpdMinAmount,
    writeOffMonths: p.writeOffMonths,
    writeOffMinAmount: p.writeOffMinAmount,
    maxEnquiries30d: p.maxEnquiries30d,
    ignoreGoldLoans: p.ignoreGoldLoans,
    maxDefaults: p.maxDefaults,
    minAge: p.minAge,
    maxAge: p.maxAge,
    approvedLimit: p.approvedLimit,
    active: p.active,
    employeesOnly: p.employeesOnly,
  };
}

export function ProgramForm({
  program,
  bureauStatus,
  allowed,
  baseUrl,
  categories = [],
  employeeLogins = false,
  employeeCount = 0,
}: {
  program?: Program;
  bureauStatus: Record<BureauCode, BureauStatus>;
  /** Bureaus the superadmin enabled for this organization. */
  allowed: BureauCode[];
  baseUrl: string;
  /** Categories already used in this organization, offered as suggestions. */
  categories?: string[];
  /** Whether the organization can have employees, and how many active ones have this program. */
  employeeLogins?: boolean;
  employeeCount?: number;
}) {
  const saved = toValues(program, allowed[0] ?? DEFAULTS.bureau);
  const [v, setV] = useState<Values>(saved);
  const set = <K extends keyof Values>(key: K, value: Values[K]) => setV((prev) => ({ ...prev, [key]: value }));
  const [slugTouched, setSlugTouched] = useState(Boolean(program));
  const [state, action, pending] = useActionState<ProgramFormState, FormData>(saveProgram.bind(null, program?.id ?? null), {});
  const [, startTransition] = useTransition();
  const e = state.errors ?? {};
  const dirty = JSON.stringify(v) !== JSON.stringify(saved);

  // Keep an existing program's bureau selectable even if it has since been disabled.
  const bureauOptions = BUREAUS.filter((b) => allowed.includes(b) || b === program?.bureau);
  const bureau = v.bureau as BureauCode;
  const bureauEnabled = allowed.includes(bureau);
  const bureauLive = bureauEnabled && bureauStatus[bureau] === "READY";
  const band = scoreBand(v.minScore);
  const linkHost = baseUrl.replace(/^https?:\/\//, "");
  const categoryOptions = Array.from(new Set([...categories, ...COMMON_CATEGORIES]));

  // Submit without React's automatic form reset so values survive validation errors.
  const onSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    startTransition(() => action(fd));
  };

  return (
    <form onSubmit={onSubmit} className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
      {/* Every value is submitted through these hidden fields; the visible controls are purely for editing. */}
      <input type="hidden" name="name" value={v.name} />
      <input type="hidden" name="slug" value={v.slug} />
      <input type="hidden" name="category" value={v.category} />
      <input type="hidden" name="description" value={v.description} />
      <input type="hidden" name="bureau" value={v.bureau} />
      <input type="hidden" name="inquiryPurpose" value={v.inquiryPurpose} />
      <input type="hidden" name="minScore" value={v.minScore} />
      <input type="hidden" name="maxDtiPct" value={v.maxDtiPct ?? ""} />
      <input type="hidden" name="minIncome" value={v.minIncome ?? ""} />
      <input type="hidden" name="maxDpd6m" value={v.maxDpd6m ?? ""} />
      <input type="hidden" name="maxDpd12m" value={v.maxDpd12m ?? ""} />
      <input type="hidden" name="maxDpd24m" value={v.maxDpd24m ?? ""} />
      <input type="hidden" name="dpdMinAmount" value={v.dpdMinAmount} />
      <input type="hidden" name="writeOffMonths" value={v.writeOffMonths ?? ""} />
      <input type="hidden" name="writeOffMinAmount" value={v.writeOffMinAmount} />
      <input type="hidden" name="maxEnquiries30d" value={v.maxEnquiries30d ?? ""} />
      {v.ignoreGoldLoans && <input type="hidden" name="ignoreGoldLoans" value="on" />}
      <input type="hidden" name="maxDefaults" value={v.maxDefaults ?? ""} />
      <input type="hidden" name="minAge" value={v.minAge} />
      <input type="hidden" name="maxAge" value={v.maxAge} />
      <input type="hidden" name="approvedLimit" value={v.approvedLimit} />
      {v.active && <input type="hidden" name="active" value="on" />}
      {v.employeesOnly && <input type="hidden" name="employeesOnly" value="on" />}

      <div className="space-y-4">
        <Section step={1} title="Basics" description="How this program appears to your team and applicants.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Label text="Program name" error={e.name}>
              <input
                value={v.name}
                onChange={(ev) => {
                  set("name", ev.target.value);
                  if (!slugTouched) set("slug", slugify(ev.target.value));
                }}
                placeholder="e.g. Education Loans"
                className={inputClass}
              />
            </Label>
            <Label text="Category" error={e.category} hint="Partner group, e.g. Education">
              <input
                value={v.category}
                onChange={(ev) => set("category", ev.target.value)}
                list="program-categories"
                placeholder="Choose or type"
                className={inputClass}
              />
              <datalist id="program-categories">
                {categoryOptions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Label>
          </div>
          <Label text="Description" error={e.description} hint="Shown under the title on the applicant's page" optional>
            <textarea
              value={v.description}
              onChange={(ev) => set("description", ev.target.value.slice(0, 300))}
              rows={2}
              placeholder="e.g. Course fee financing for students and parents."
              className={`${inputClass} resize-none`}
            />
          </Label>
        </Section>

        <Section step={2} title="Credit bureau" description="Where each applicant's credit report is pulled from.">
          <div role="radiogroup" aria-label="Credit bureau" className="grid gap-2 sm:grid-cols-2">
            {bureauOptions.map((b) => {
              const selected = v.bureau === b;
              const enabled = allowed.includes(b);
              return (
                <button
                  key={b}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => set("bureau", b)}
                  className={`flex items-center justify-between gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors ${
                    selected ? "border-navy-700 bg-navy-50/60 ring-1 ring-navy-700" : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                        selected ? "border-navy-800 bg-navy-800" : "border-slate-300 bg-white"
                      }`}
                    >
                      {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </span>
                    <span className="text-sm font-medium text-slate-900">{BUREAU_LABELS[b]}</span>
                  </span>
                  {enabled ? (
                    <BureauStatusBadge status={bureauStatus[b]} />
                  ) : (
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">Not enabled</span>
                  )}
                </button>
              );
            })}
          </div>
          {e.bureau && <p className="text-xs text-rose-600">{e.bureau}</p>}
          <Label text="Loan type for bureau enquiries" error={e.inquiryPurpose} hint="Recorded by the bureau as the reason for each credit check">
            <select value={v.inquiryPurpose} onChange={(ev) => set("inquiryPurpose", ev.target.value)} className={`${inputClass} sm:max-w-xs`}>
              {INQUIRY_PURPOSES.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.label}
                </option>
              ))}
            </select>
          </Label>
          {!bureauLive && (
            <p className="flex gap-2 text-xs leading-relaxed text-amber-800">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
              {bureauEnabled
                ? `${BUREAU_LABELS[bureau]} isn't live yet. You can save the program, but no checks will run and its link shows "Not available yet".`
                : `${BUREAU_LABELS[bureau]} is no longer enabled for your organization. Pick another bureau or ask the platform team.`}
            </p>
          )}
        </Section>

        <Section step={3} title="Eligibility rules" description="Applicants must meet every rule to be pre-approved.">
          <Rule
            title="Minimum credit score"
            hint="Applicants scoring below this are declined."
            error={e.minScore}
            control={
              <NumberBox value={v.minScore} min={300} max={900} onChange={(n) => set("minScore", n)} label="Minimum credit score" />
            }
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {SCORE_PRESETS.map((p) => (
                <PresetChip key={p.label} active={v.minScore === p.value} onClick={() => set("minScore", p.value)}>
                  {p.label} · {p.value}
                </PresetChip>
              ))}
              <span className={`ml-auto text-xs font-medium ${band.text}`}>{band.label} and above</span>
            </div>
            <input
              type="range"
              min={300}
              max={900}
              step={5}
              value={v.minScore}
              onChange={(ev) => set("minScore", Number(ev.target.value))}
              aria-label="Minimum credit score"
              className="mt-3 w-full"
            />
            <div className="mt-1 flex h-1.5 overflow-hidden rounded-full">
              {SCORE_BANDS.map((b) => (
                <div
                  key={b.label}
                  className={`${b.color} ${v.minScore > b.to ? "opacity-25" : ""}`}
                  style={{ width: `${((b.to - b.from + 1) / 601) * 100}%` }}
                />
              ))}
            </div>
            <div className="mt-1 flex text-[11px] text-slate-400">
              {SCORE_BANDS.map((b) => (
                <span key={b.label} style={{ width: `${((b.to - b.from + 1) / 601) * 100}%` }}>
                  {b.label}
                </span>
              ))}
            </div>
          </Rule>

          <Rule
            title="Late payments"
            hint="Most days past due allowed on any loan or card in each period."
            error={e.maxDpd6m || e.maxDpd12m || e.maxDpd24m || e.dpdMinAmount}
          >
            <div className="space-y-2">
              {DPD_RULES.map(({ key, label }) => (
                <div key={key} className="flex items-center justify-between gap-3">
                  <span className="whitespace-nowrap text-sm text-slate-700">{label}</span>
                  <div className="w-48 shrink-0">
                    <select
                      value={v[key] ?? ""}
                      onChange={(ev) => set(key, ev.target.value === "" ? null : Number(ev.target.value))}
                      aria-label={`Late payments, ${label.toLowerCase()}`}
                      className={`${inputClass} py-1.5`}
                    >
                      {DPD_LIMITS.map((o) => (
                        <option key={o.label} value={o.value ?? ""}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-slate-200 pt-3 text-sm text-slate-700">
              <span className="flex items-center gap-2">
                Only loans of at least
                <AmountBox value={v.dpdMinAmount} onChange={(n) => set("dpdMinAmount", n)} label="Smallest loan the late payment rules look at" />
              </span>
              <span className="flex items-center gap-2">
                Ignore gold loans
                <Switch on={v.ignoreGoldLoans} onChange={(on) => set("ignoreGoldLoans", on)} label="Ignore gold loans" />
              </span>
            </div>
            <p className="mt-1.5 text-xs text-slate-500">
              Equifax reports late payments in bands (1–29, 30–59, 60–89, 90+ days), and each band counts at its top.
              Ignoring gold loans also applies to write-offs; their EMIs still count in FOIR.
            </p>
          </Rule>

          <Rule
            title="Write-offs"
            hint={v.writeOffMonths === null ? "Not checked." : "Decline anyone with a write-off above this amount in the period."}
            error={e.writeOffMonths || e.writeOffMinAmount}
            control={<Switch on={v.writeOffMonths !== null} onChange={(on) => set("writeOffMonths", on ? 24 : null)} label="Check write-offs" />}
          >
            {v.writeOffMonths !== null && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
                None above
                <AmountBox value={v.writeOffMinAmount} onChange={(n) => set("writeOffMinAmount", n)} label="Write-offs up to this amount are ignored" />
                in the last
                <NumberBox value={v.writeOffMonths} min={1} max={48} onChange={(n) => set("writeOffMonths", n)} label="Write-off period in months" />
                months
              </div>
            )}
          </Rule>

          <Rule
            title="Recent credit enquiries"
            hint={v.maxEnquiries30d === null ? "Not checked." : "Most enquiries by lenders allowed in the last 30 days."}
            error={e.maxEnquiries30d}
            control={
              <div className="flex items-center gap-3">
                {v.maxEnquiries30d !== null && (
                  <NumberBox value={v.maxEnquiries30d} min={0} max={99} onChange={(n) => set("maxEnquiries30d", n)} label="Most enquiries in the last 30 days" />
                )}
                <Switch on={v.maxEnquiries30d !== null} onChange={(on) => set("maxEnquiries30d", on ? 4 : null)} label="Check recent enquiries" />
              </div>
            }
          >
            {v.maxEnquiries30d !== null && (
              <p className="text-xs text-slate-500">
                {v.maxEnquiries30d === 0 ? "No enquiries allowed." : `Up to ${v.maxEnquiries30d}, so ${v.maxEnquiries30d + 1} or more are declined.`}
              </p>
            )}
          </Rule>

          <Rule
            title="Minimum monthly income"
            hint={v.minIncome === null ? "Not checked." : "As entered by the applicant, who's asked for it."}
            error={e.minIncome}
            control={
              <div className="flex items-center gap-3">
                {v.minIncome !== null && <AmountBox value={v.minIncome} onChange={(n) => set("minIncome", n)} label="Minimum monthly income" />}
                <Switch on={v.minIncome !== null} onChange={(on) => set("minIncome", on ? DEFAULT_INCOME : null)} label="Check minimum income" />
              </div>
            }
          >
            {null}
          </Rule>

          <Rule
            title="Maximum FOIR"
            hint={
              v.maxDtiPct === null
                ? "Not checked."
                : "Existing monthly EMIs from the credit report as a share of monthly income, which applicants are asked for."
            }
            error={e.maxDtiPct}
            control={
              <div className="flex items-center gap-3">
                {v.maxDtiPct !== null && (
                  <NumberBox value={v.maxDtiPct} min={0} max={100} suffix="%" onChange={(n) => set("maxDtiPct", n)} label="Maximum FOIR" />
                )}
                <Switch on={v.maxDtiPct !== null} onChange={(on) => set("maxDtiPct", on ? DEFAULT_DTI : null)} label="Check FOIR" />
              </div>
            }
          >
            {v.maxDtiPct !== null && (
              <div className="flex flex-wrap gap-1.5">
                {[50, 60, 70].map((p) => (
                  <PresetChip key={p} active={v.maxDtiPct === p} onClick={() => set("maxDtiPct", p)}>
                    {p}%
                  </PresetChip>
                ))}
              </div>
            )}
          </Rule>

          <Rule
            title="Serious defaults at any time"
            hint="Accounts ever 90+ days late, settled, suit filed or written off in the credit report (up to 4 years)."
            error={e.maxDefaults}
          >
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {[null, 0, 1, 2, 3].map((n) => (
                <button
                  key={n ?? "off"}
                  type="button"
                  onClick={() => set("maxDefaults", n)}
                  aria-pressed={v.maxDefaults === n}
                  className={`h-8 rounded-md px-3 text-sm font-medium tabular-nums transition-colors ${
                    v.maxDefaults === n ? "bg-navy-900 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {n === null ? "Not checked" : n === 0 ? "None" : `Up to ${n}`}
                </button>
              ))}
            </div>
          </Rule>

          <Rule title="Applicant age" hint="Calculated from the date of birth." error={e.minAge || e.maxAge}>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <NumberBox value={v.minAge} min={18} max={80} onChange={(n) => set("minAge", n)} label="Minimum age" />
              <span>to</span>
              <NumberBox value={v.maxAge} min={18} max={100} onChange={(n) => set("maxAge", n)} label="Maximum age" />
              <span>years</span>
            </div>
          </Rule>
        </Section>

        <Section step={4} title="Offer & link" description="What eligible applicants are offered and where they apply.">
          <Label text="Pre-approved limit" error={e.approvedLimit} hint="Offered to every applicant who meets the rules">
            <div className="flex rounded-lg border border-slate-300 bg-white focus-within:border-navy-700 focus-within:ring-2 focus-within:ring-navy-100">
              <span className="flex items-center border-r border-slate-200 px-3 text-sm text-slate-500">₹</span>
              <input
                inputMode="numeric"
                value={v.approvedLimit ? v.approvedLimit.toLocaleString("en-IN") : ""}
                onChange={(ev) => set("approvedLimit", Number(ev.target.value.replace(/\D/g, "").slice(0, 9)) || 0)}
                className="w-full rounded-r-lg px-3 py-2 text-sm tabular-nums text-slate-900 focus:outline-none"
              />
            </div>
          </Label>
          <div className="-mt-1 flex flex-wrap gap-1.5">
            {LIMIT_PRESETS.map((n) => (
              <PresetChip key={n} active={v.approvedLimit === n} onClick={() => set("approvedLimit", n)}>
                {shortInr(n)}
              </PresetChip>
            ))}
          </div>

          <Label text="Link address" error={e.slug} hint={slugTouched ? undefined : "Filled in from the program name"}>
            <div className="flex rounded-lg border border-slate-300 bg-white focus-within:border-navy-700 focus-within:ring-2 focus-within:ring-navy-100">
              <span className="flex max-w-[55%] items-center truncate border-r border-slate-200 bg-slate-50 px-3 font-mono text-xs text-slate-500">
                {linkHost}/check/
              </span>
              <input
                value={v.slug}
                onChange={(ev) => {
                  setSlugTouched(true);
                  set("slug", slugify(ev.target.value));
                }}
                placeholder="your-link"
                className="min-w-0 flex-1 rounded-r-lg px-3 py-2 font-mono text-sm text-slate-900 focus:outline-none"
              />
            </div>
          </Label>

          <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 px-3.5 py-3">
            <div>
              <div className="text-sm font-medium text-slate-900">Accept applications</div>
              <div className="text-xs text-slate-500">Turn off to pause the link without deleting the program.</div>
            </div>
            <Switch on={v.active} onChange={(on) => set("active", on)} label="Accept applications" />
          </div>

          {(employeeLogins || v.employeesOnly) && (
            <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 px-3.5 py-3">
              <div>
                <div className="text-sm font-medium text-slate-900">Employees only</div>
                <div className="text-xs text-slate-500">
                  {v.employeesOnly
                    ? `Only signed-in employees who have this program (and admins) can use the link. ${employeeCount} employee${employeeCount === 1 ? " has" : "s have"} it.`
                    : "Anyone with the link can check their eligibility. Turn on so only your employees who have this program can."}
                </div>
              </div>
              <Switch on={v.employeesOnly} onChange={(on) => set("employeesOnly", on)} label="Employees only" />
            </div>
          )}
        </Section>
      </div>

      <aside className="space-y-3 lg:sticky lg:top-20">
        <div className="rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-4 py-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-gold-500">{v.category || "Category"}</div>
            <div className="truncate text-sm font-semibold text-slate-900">{v.name || "Untitled program"}</div>
          </div>
          <div className="space-y-3 px-4 py-3 text-sm">
            <div>
              <div className="mb-1.5 text-xs font-medium text-slate-500">Pre-approve applicants with</div>
              <ul className="space-y-1.5 text-slate-700">
                <SummaryItem>
                  Credit score <b className="font-semibold text-slate-900">{v.minScore}+</b>{" "}
                  <span className={`text-xs ${band.text}`}>({band.label})</span>
                </SummaryItem>
                {DPD_RULES.some(({ key }) => v[key] !== null) && (
                  <SummaryItem>
                    Late payments within{" "}
                    {DPD_RULES.filter(({ key }) => v[key] !== null)
                      .map(({ key, label }) => `${DPD_LIMITS.find((o) => o.value === v[key])?.label.toLowerCase() ?? `${v[key]} days`} (${label.replace("Last ", "")})`)
                      .join(", ")}
                  </SummaryItem>
                )}
                {v.writeOffMonths !== null && (
                  <SummaryItem>
                    No write-off above <b className="font-semibold text-slate-900">{formatInr(v.writeOffMinAmount)}</b> in {v.writeOffMonths} months
                  </SummaryItem>
                )}
                {v.maxEnquiries30d !== null && (
                  <SummaryItem>
                    At most <b className="font-semibold text-slate-900">{v.maxEnquiries30d}</b> enquiries in 30 days
                  </SummaryItem>
                )}
                {v.minIncome !== null && (
                  <SummaryItem>
                    Income <b className="font-semibold text-slate-900">{formatInr(v.minIncome)}+</b> a month
                  </SummaryItem>
                )}
                {v.maxDtiPct !== null && (
                  <SummaryItem>
                    FOIR up to <b className="font-semibold text-slate-900">{v.maxDtiPct}%</b>
                  </SummaryItem>
                )}
                {v.maxDefaults !== null && (
                  <SummaryItem>
                    {v.maxDefaults === 0 ? (
                      <b className="font-semibold text-slate-900">No serious defaults</b>
                    ) : (
                      <>
                        Up to <b className="font-semibold text-slate-900">{v.maxDefaults}</b> serious default(s)
                      </>
                    )}
                  </SummaryItem>
                )}
                <SummaryItem>
                  Aged{" "}
                  <b className="font-semibold text-slate-900">
                    {v.minAge}–{v.maxAge}
                  </b>
                </SummaryItem>
              </ul>
            </div>
            <div className="rounded-lg bg-navy-50/70 px-3 py-2.5">
              <div className="text-xs text-slate-500">They&apos;re offered</div>
              <div className="text-xl font-semibold tracking-tight text-navy-900">{formatInr(v.approvedLimit || 0)}</div>
            </div>
            <dl className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Bureau</dt>
                <dd className="flex items-center gap-1.5 font-medium text-slate-800">
                  {BUREAU_LABELS[bureau]}
                  {!bureauLive && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Not live" />}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500">Link</dt>
                <dd className={`font-medium ${v.active ? "text-emerald-700" : "text-slate-500"}`}>{v.active ? "Accepting" : "Paused"}</dd>
              </div>
              <div className="flex items-center gap-1.5 pt-0.5 text-slate-500">
                <Link2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate font-mono">/check/{v.slug || "your-link"}</span>
              </div>
            </dl>
          </div>
        </div>

        {Object.keys(e).length > 0 && (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">
            Please fix the highlighted field{Object.keys(e).length > 1 ? "s" : ""}.
          </p>
        )}
        <Button type="submit" disabled={pending || (Boolean(program) && !dirty)} className="w-full">
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Saving…
            </>
          ) : program ? (
            "Save changes"
          ) : (
            "Create program"
          )}
        </Button>
        {program && (
          <p className="text-center text-xs text-slate-500">
            {dirty ? (
              "You have unsaved changes"
            ) : state.saved ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <Check className="h-3.5 w-3.5" /> All changes saved
              </span>
            ) : (
              "No changes yet"
            )}
          </p>
        )}
      </aside>
    </form>
  );
}

function Section({ step, title, description, children }: { step: number; title: string; description: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <header className="flex items-start gap-3 border-b border-slate-100 px-5 py-3.5">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-semibold text-white">
          {step}
        </span>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <p className="text-xs text-slate-500">{description}</p>
        </div>
      </header>
      <div className="space-y-4 px-5 py-4">{children}</div>
    </section>
  );
}

function Label({
  text,
  hint,
  error,
  optional,
  children,
}: {
  text: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-baseline gap-1.5 text-[13px] font-medium text-slate-700">
        {text}
        {optional && <span className="text-xs font-normal text-slate-400">Optional</span>}
      </span>
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-rose-600">{error}</span>
      ) : (
        hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>
      )}
    </label>
  );
}

function Rule({
  title,
  hint,
  error,
  control,
  children,
}: {
  title: string;
  hint: string;
  error?: string;
  control?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="border-b border-slate-100 pb-4 last:border-0 last:pb-0">
      <div className="mb-2.5 flex items-start justify-between gap-4">
        <div>
          <div className="text-[13px] font-medium text-slate-800">{title}</div>
          <div className="text-xs text-slate-500">{hint}</div>
        </div>
        {control}
      </div>
      {children}
      {error && <p className="mt-1.5 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

/** Small number input that lets you type freely and clamps to the range when you leave it. */
function NumberBox({
  value,
  min,
  max,
  suffix,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  suffix?: string;
  label: string;
  onChange: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = Number(draft);
    onChange(Number.isFinite(n) && draft !== "" ? Math.min(max, Math.max(min, Math.round(n))) : value);
    setDraft(null);
  };
  return (
    <span className="inline-flex items-center rounded-lg border border-slate-300 bg-white focus-within:border-navy-700 focus-within:ring-2 focus-within:ring-navy-100">
      <input
        inputMode="numeric"
        aria-label={label}
        value={draft ?? String(value)}
        onChange={(ev) => setDraft(ev.target.value.replace(/\D/g, "").slice(0, 3))}
        onBlur={commit}
        onKeyDown={(ev) => {
          if (ev.key === "Enter") {
            ev.preventDefault();
            commit();
          }
        }}
        className="w-14 rounded-lg bg-transparent px-2 py-1.5 text-center text-sm font-semibold tabular-nums text-slate-900 focus:outline-none"
      />
      {suffix && <span className="pr-2 text-sm text-slate-500">{suffix}</span>}
    </span>
  );
}

/** Rupee amount input that formats as it's typed. */
function AmountBox({ value, label, onChange }: { value: number; label: string; onChange: (n: number) => void }) {
  return (
    <span className="inline-flex items-center rounded-lg border border-slate-300 bg-white focus-within:border-navy-700 focus-within:ring-2 focus-within:ring-navy-100">
      <span className="pl-2 text-sm text-slate-500">₹</span>
      <input
        inputMode="numeric"
        aria-label={label}
        value={value.toLocaleString("en-IN")}
        onChange={(ev) => onChange(Number(ev.target.value.replace(/\D/g, "").slice(0, 9)) || 0)}
        className="w-24 rounded-lg bg-transparent px-2 py-1.5 text-sm font-semibold tabular-nums text-slate-900 focus:outline-none"
      />
    </span>
  );
}

function PresetChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
        active ? "bg-navy-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
      }`}
    >
      {children}
    </button>
  );
}

function SummaryItem({ children }: { children: ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <CircleCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
      <span>{children}</span>
    </li>
  );
}

