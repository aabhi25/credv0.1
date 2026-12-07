"use client";

import { useEffect, useState, useTransition } from "react";
import { useConfirm } from "./ConfirmDialog";
import { ActiveBadge, Button, Switch } from "./ui";
import { formatDateTime } from "@/lib/format";
import {
  daysLabel,
  MAX_RETENTION_DAYS,
  RETENTION_PRESETS,
  RETENTION_RANGE_ERROR,
  validRetentionDays,
  type RetentionResult,
} from "@/lib/retention-options";

/**
 * How many days an organization keeps applicant details. Changes take effect on Save; shortening the
 * limit asks first when it would delete records straight away.
 */
export function RetentionControl({
  days,
  changedBy,
  changedAt,
  preview,
  save,
}: {
  days: number | null;
  changedBy: string | null;
  changedAt: Date | null;
  /** How many records a limit of this many days would delete now. */
  preview: (days: number) => Promise<number>;
  save: (days: number | null) => Promise<RetentionResult>;
}) {
  const [on, setOn] = useState(days !== null);
  const [value, setValue] = useState(String(days ?? 7));
  const [result, setResult] = useState<RetentionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

  // Start again from what's saved whenever it changes, e.g. after saving.
  useEffect(() => {
    setOn(days !== null);
    setValue(String(days ?? 7));
  }, [days]);

  const draft = on ? validRetentionDays(value) : null;
  const invalid = on && draft === null;
  const dirty = on ? draft !== days : days !== null;

  const submit = async () => {
    if (invalid) return;
    setResult(null);
    if (draft === null) {
      const ok = await confirm({
        title: "Stop deleting applicant details automatically?",
        message: "Applicant details will be kept until someone deletes them. Details already deleted can't be brought back.",
        confirmLabel: "Stop deleting",
      });
      if (!ok) return;
    } else if (days === null || draft < days) {
      const due = await preview(draft);
      if (due > 0) {
        const ok = await confirm({
          title: `Delete applicant details after ${daysLabel(draft)}?`,
          message: `${due} applicant record${due === 1 ? " is" : "s are"} already older than that and will be deleted now. Deleted details can't be recovered.`,
          confirmLabel: "Save and delete",
          tone: "danger",
        });
        if (!ok) return;
      }
    }
    startTransition(async () => setResult(await save(draft)));
  };

  const reset = () => {
    setOn(days !== null);
    setValue(String(days ?? 7));
    setResult(null);
  };

  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-900">Delete applicant details automatically</span>
            <ActiveBadge active={days !== null} on={days !== null ? `After ${daysLabel(days)}` : "On"} off="Off" />
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Each applicant&apos;s details and result are deleted this many days after their check, from the app, the database and
            its backups. Credit pull and employee counts are kept.
          </p>
        </div>
        <Switch on={on} onChange={setOn} label="Delete applicant details automatically" disabled={pending} />
      </div>

      {on && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-600">
          <span>Delete after</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_RETENTION_DAYS}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Days to keep applicant details"
            className={`w-20 rounded-lg border bg-white px-2 py-1 text-sm tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-navy-100 ${
              invalid ? "border-rose-400" : "border-slate-300 focus:border-navy-700"
            }`}
          />
          <span>days</span>
          <span className="ml-1 flex flex-wrap gap-1">
            {RETENTION_PRESETS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setValue(String(d))}
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  draft === d ? "bg-navy-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                {d === 365 ? "1 year" : d}
              </button>
            ))}
          </span>
        </div>
      )}
      {invalid && <p className="mt-1 text-xs text-rose-600">{RETENTION_RANGE_ERROR}</p>}

      {dirty && (
        <div className="mt-3 flex gap-2">
          <Button onClick={submit} disabled={pending || invalid} className="py-1.5">
            {pending ? "Saving…" : "Save"}
          </Button>
          <Button variant="secondary" onClick={reset} disabled={pending} className="py-1.5">
            Cancel
          </Button>
        </div>
      )}
      {result && <p className={`mt-2 text-xs ${result.error ? "text-rose-600" : "text-emerald-700"}`}>{result.error ?? result.ok}</p>}
      {changedAt && changedBy && (
        <p className="mt-2 text-xs text-slate-400">
          Last changed by {changedBy}, {formatDateTime(changedAt)}
        </p>
      )}
    </div>
  );
}
