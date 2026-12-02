"use client";

import { useState, useTransition } from "react";
import { Power } from "lucide-react";
import { useConfirm } from "@/components/ConfirmDialog";
import { ActiveBadge, Card, CardHeader, Switch } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { setBureauOn } from "./actions";

export type BureauSwitchItem = {
  code: string;
  label: string;
  on: boolean;
  /** Active programs that use this bureau. */
  programs: number;
  changedBy: string | null;
  changedAt: Date | null;
};

/** Dashboard switches that stop or restart all enquiries to a credit bureau. */
export function BureauSwitches({ bureaus }: { bureaus: BureauSwitchItem[] }) {
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const confirm = useConfirm();

  const toggle = async (b: BureauSwitchItem, on: boolean) => {
    if (!on) {
      const ok = await confirm({
        title: `Switch off ${b.label}?`,
        message: `No ${b.label} enquiries will be made. ${b.programs} active program link${b.programs === 1 ? "" : "s"} will show applicants "Not available yet" and bulk uploads won't run until you switch it back on.`,
        confirmLabel: `Switch off ${b.label}`,
        tone: "danger",
      });
      if (!ok) return;
    }
    setPending(b.code);
    setError(null);
    startTransition(async () => {
      const result = await setBureauOn(b.code, on);
      if (result.error) setError(result.error);
      setPending(null);
    });
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader title="Credit bureau switch" subtitle="Stop or restart all eligibility checks that pull a credit report" />
      <ul className="divide-y divide-slate-100">
        {bureaus.map((b) => (
          <li key={b.code} className="flex items-center gap-4 px-5 py-3.5">
            <span
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${b.on ? "bg-emerald-50 text-emerald-600" : "bg-slate-100 text-slate-500"}`}
            >
              <Power className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-900">{b.label}</span>
                <ActiveBadge active={b.on} on="On" off="Off" />
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {b.on
                  ? `Eligibility checks pull live ${b.label} reports.`
                  : `No ${b.label} enquiries are made. Links show applicants "Not available yet".`}
                {b.changedAt && b.changedBy && ` Switched ${b.on ? "on" : "off"} by ${b.changedBy}, ${formatDateTime(b.changedAt)}.`}
              </p>
            </div>
            <Switch
              on={b.on}
              onChange={(on) => toggle(b, on)}
              label={`Switch ${b.label} ${b.on ? "off" : "on"}`}
              disabled={pending === b.code}
            />
          </li>
        ))}
      </ul>
      {error && <p className="border-t border-slate-100 px-5 py-2 text-xs text-rose-600">{error}</p>}
    </Card>
  );
}
