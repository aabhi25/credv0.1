"use client";

import { useActionState, useTransition, type FormEvent, type ReactNode } from "react";
import { BadgeCheck, CircleAlert, CircleX, FileText, Loader2, Lock, RotateCcw, SearchX } from "lucide-react";
import { PinStateFields } from "@/components/PinStateFields";
import { ScoreBar } from "@/components/ScoreBar";
import { Button, Field, inputClass } from "@/components/ui";
import { formatInr } from "@/lib/format";
import { checkEligibility, type CheckResult, type CheckState } from "./actions";

/** `staff`: an employee or admin is filling it in for a customer, so the wording speaks about the customer. */
export function CheckForm({
  slug,
  bureauLabel,
  askIncome,
  staff = false,
}: {
  slug: string;
  bureauLabel: string;
  askIncome: boolean;
  staff?: boolean;
}) {
  const [state, action, pending] = useActionState<CheckState, FormData>(checkEligibility.bind(null, slug), {
    kind: "idle",
  });

  const [, startTransition] = useTransition();

  if (state.kind === "result") return <ResultCard result={state.result} staff={staff} bureauLabel={bureauLabel} />;

  // Submit without React's automatic form reset so values survive validation errors. The form keeps its
  // action too, so it still posts if it's submitted before the page's script has loaded.
  const onSubmit = (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const fd = new FormData(ev.currentTarget);
    startTransition(() => action(fd));
  };

  const errors = state.kind === "invalid" ? state.errors : {};
  const values = state.kind === "invalid" ? state.values : undefined;

  return (
    <form action={action} onSubmit={onSubmit} className="space-y-5" noValidate>
      {state.kind === "unavailable" && (
        <div className="flex gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          <CircleAlert className="h-4 w-4 shrink-0 translate-y-0.5" /> {state.message}
        </div>
      )}
      <Field label="Full name" error={errors.name}>
        <input name="name" defaultValue={values?.name} placeholder="As per PAN card" autoComplete="name" className={inputClass} />
      </Field>
      <Field label="Mobile number" error={errors.mobile}>
        <input
          name="mobile"
          defaultValue={values?.mobile}
          placeholder="10-digit mobile"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={14}
          className={inputClass}
        />
      </Field>
      <Field label="PAN card number" error={errors.pan}>
        <input
          name="pan"
          defaultValue={values?.pan}
          placeholder="ABCDE1234F"
          maxLength={10}
          autoCapitalize="characters"
          className={`${inputClass} uppercase tracking-wider placeholder:normal-case placeholder:tracking-normal`}
        />
      </Field>
      <Field label="Date of birth" error={errors.dob}>
        <input name="dob" type="date" defaultValue={values?.dob} max={new Date().toISOString().slice(0, 10)} className={inputClass} />
      </Field>
      <Field label="Current address" error={errors.address}>
        <textarea
          name="address"
          defaultValue={values?.address}
          rows={2}
          maxLength={200}
          placeholder="House no., street, area, city"
          autoComplete="street-address"
          className={`${inputClass} resize-none`}
        />
      </Field>
      <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
        <PinStateFields values={values} errors={errors} />
      </div>
      {askIncome && (
        <Field label="Monthly income" error={errors.monthlyIncome} hint="Take-home income per month, before EMIs">
          <div className="flex rounded-lg border border-slate-300 bg-white focus-within:border-navy-700 focus-within:ring-2 focus-within:ring-navy-100">
            <span className="flex items-center border-r border-slate-200 px-3 text-sm text-slate-500">₹</span>
            <input
              name="monthlyIncome"
              defaultValue={values?.monthlyIncome}
              placeholder="50,000"
              inputMode="numeric"
              maxLength={12}
              className="w-full rounded-r-lg px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
        </Field>
      )}

      <div>
        <label className="flex items-start gap-3 text-sm text-slate-600">
          <input name="consent" type="checkbox" className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-navy-900" />
          <span>
            {staff
              ? `The customer has agreed to let the lender fetch their credit report from ${bureauLabel} to check their loan eligibility.`
              : `I authorise the lender to fetch my credit report from ${bureauLabel} to check my loan eligibility.`}
          </span>
        </label>
        {errors.consent && <span className="mt-1 block text-xs text-rose-600">{errors.consent}</span>}
      </div>

      <Button type="submit" disabled={pending} className="w-full py-3 text-base">
        {pending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> Checking eligibility…
          </>
        ) : (
          "Check eligibility"
        )}
      </Button>
      <p className="flex items-center justify-center gap-1.5 text-xs text-slate-500">
        <Lock className="h-3.5 w-3.5" /> {staff ? "Customer details are" : "Your details are"} encrypted in transit and used only for
        this check.
      </p>
    </form>
  );
}

const DECISION = {
  APPROVED: {
    label: "Pre-approved",
    Icon: BadgeCheck,
    box: "bg-emerald-50 ring-emerald-200",
    icon: "bg-emerald-600",
    title: "text-emerald-900",
    text: "text-emerald-800",
  },
  DECLINED: {
    label: "Not approved",
    Icon: CircleX,
    box: "bg-rose-50 ring-rose-200",
    icon: "bg-rose-600",
    title: "text-rose-900",
    text: "text-rose-800",
  },
  ERROR: {
    label: "Check didn't complete",
    Icon: CircleAlert,
    box: "bg-amber-50 ring-amber-200",
    icon: "bg-amber-500",
    title: "text-amber-900",
    text: "text-amber-800",
  },
} as const;

/** Declined only because there's no credit history: not a judgement on the person, so not in red. */
const NO_CREDIT = {
  Icon: SearchX,
  box: "bg-sky-50 ring-sky-200",
  icon: "bg-sky-600",
  title: "text-sky-900",
  text: "text-sky-800",
} as const;

/** What to tell someone the bureau has no credit history (or no score) for. */
function noCreditMessage(kind: "NO_FILE" | "NO_SCORE", staff: boolean, bureau: string) {
  if (kind === "NO_FILE") {
    return {
      label: "No credit history found",
      summary: staff
        ? `${bureau} has no credit history for this customer, so they can't be pre-approved for this offer. Check that the PAN, name and date of birth were entered correctly; if they were, the customer hasn't had a loan or credit card yet.`
        : `${bureau} has no credit history for you, so we can't pre-approve you for this offer right now. This usually means you haven't had a loan or credit card yet. If you have, please check that your PAN, name and date of birth are correct and try again.`,
    };
  }
  return {
    label: "Not enough credit history",
    summary: staff
      ? `${bureau} has a credit record for this customer but no credit score yet, usually because their credit history is too short. They can't be pre-approved for this offer right now.`
      : `${bureau} has a credit record for you but no credit score yet, usually because your credit history is still too short. We can't pre-approve you for this offer right now; you can check again in a few months.`,
  };
}

/** The outcome with the score and the figures behind it. `staff` words it about the customer instead of to them. */
function ResultCard({ result, staff, bureauLabel }: { result: CheckResult; staff: boolean; bureauLabel: string }) {
  const noCredit = result.status === "DECLINED" && result.noCredit ? noCreditMessage(result.noCredit, staff, bureauLabel) : null;
  const d = noCredit ? { ...NO_CREDIT, label: noCredit.label } : DECISION[result.status];
  const failed = result.status === "ERROR";
  const summary = noCredit
    ? noCredit.summary
    : result.status === "APPROVED"
      ? staff
        ? "The customer meets this offer's criteria."
        : "Our team will contact you on your mobile number to complete the process."
      : result.status === "DECLINED"
        ? staff
          ? "The customer doesn't meet this offer's criteria right now."
          : "You don't meet this offer's criteria right now. You can check again later."
        : result.mismatch
          ? staff
            ? `The details don't match ${bureauLabel}'s records. Check the name, PAN, date of birth and mobile number with the customer and try again.`
            : `Some of your details don't match ${bureauLabel}'s records. Please check your name, PAN, date of birth and mobile number, and try again.`
          : staff
            ? "The credit report couldn't be fetched just now. Please try again in a little while."
            : "We couldn't fetch your credit report just now. Please try again in a little while.";

  return (
    <div className="space-y-3">
      <div className={`flex items-start gap-3 rounded-xl px-4 py-3 ring-1 ${d.box}`}>
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white ${d.icon}`}>
          <d.Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className={`text-base font-semibold ${d.title}`}>{d.label}</h2>
          <p className={`mt-0.5 text-sm ${d.text}`}>{summary}</p>
        </div>
      </div>

      {result.status === "APPROVED" && result.approvedLimit !== null && (
        <div className="rounded-xl bg-navy-900 px-4 py-4 text-center text-white">
          <p className="text-xs uppercase tracking-wide text-navy-200">Credit limit up to</p>
          <p className="mt-1 text-3xl font-semibold tracking-tight">{formatInr(result.approvedLimit)}</p>
        </div>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl border border-slate-200 px-4 py-3">
        <Detail label="Name" wide>
          {result.name}
        </Detail>
        <Detail label="Mobile">{result.mobile}</Detail>
        <Detail label="PAN">{result.panMasked}</Detail>
      </dl>

      {!failed && !noCredit && (
        <div className="rounded-xl border border-slate-200 px-4 py-3">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs font-medium text-slate-500">{bureauLabel} credit score</p>
            {result.score !== null && (
              <p className="text-navy-900">
                <span className="text-2xl font-semibold tracking-tight">{result.score}</span>
                <span className="text-xs text-slate-400"> / 900</span>
              </p>
            )}
          </div>
          {result.score !== null ? <ScoreBar score={result.score} /> : <p className="mt-1 text-sm text-slate-700">No score available</p>}
          {(result.existingEmi !== null || result.monthlyIncome !== null || result.dtiPct !== null) && (
            <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-slate-100 pt-3">
              {result.existingEmi !== null && <Detail label="Existing EMIs">{formatInr(result.existingEmi)}/mo</Detail>}
              {result.monthlyIncome !== null && <Detail label="Monthly income">{formatInr(result.monthlyIncome)}</Detail>}
              {result.dtiPct !== null && <Detail label="FOIR">{result.dtiPct}%</Detail>}
            </dl>
          )}
        </div>
      )}

      {result.status !== "APPROVED" && !noCredit && result.reasons.length > 0 && (
        <div className="rounded-xl border border-slate-200 px-4 py-3">
          <p className="text-xs font-medium text-slate-500">{failed ? "What went wrong" : "Why it wasn't approved"}</p>
          <ul className="mt-2 space-y-1.5">
            {result.reasons.map((reason) => (
              <li key={reason} className="flex gap-2 text-sm text-slate-700">
                {failed ? (
                  <CircleAlert className="h-4 w-4 shrink-0 translate-y-0.5 text-amber-500" />
                ) : (
                  <CircleX className="h-4 w-4 shrink-0 translate-y-0.5 text-rose-500" />
                )}
                <span className="min-w-0 break-words">{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {result.reportUrl && (
        <a
          href={result.reportUrl}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-navy-200 px-4 py-2.5 text-sm font-medium text-navy-800 hover:bg-navy-50"
        >
          <FileText className="h-4 w-4" /> View full credit report
        </a>
      )}

      <p className="text-center text-xs text-slate-400">
        Checked {result.checkedAt}
        {result.bureauRef && ` · ${bureauLabel} ref ${result.bureauRef}`}
      </p>

      <div className="pt-1 text-center">
        <button
          onClick={() => window.location.reload()}
          className={
            staff
              ? "inline-flex items-center gap-1.5 rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-navy-800"
              : "inline-flex items-center gap-1.5 text-sm font-medium text-navy-700 hover:text-navy-900"
          }
        >
          <RotateCcw className="h-4 w-4" /> {staff ? "Check another customer" : "Check another applicant"}
        </button>
      </div>
    </div>
  );
}

function Detail({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${wide ? "col-span-2" : ""}`}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 truncate text-sm font-medium text-slate-900">{children}</dd>
    </div>
  );
}

/** Where the score sits on the 300–900 scale. */
