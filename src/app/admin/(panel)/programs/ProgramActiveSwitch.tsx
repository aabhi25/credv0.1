"use client";

import { useState, useTransition } from "react";
import { useConfirm } from "@/components/ConfirmDialog";
import { Switch } from "@/components/ui";
import { setProgramActive } from "./actions";

/** Pauses or reopens a program's link from its card. Pausing asks first. */
export function ProgramActiveSwitch({ id, name, active }: { id: string; name: string; active: boolean }) {
  const [on, setOn] = useState(active);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();

  const change = async (next: boolean) => {
    if (!next) {
      const ok = await confirm({
        title: `Pause "${name}"?`,
        message:
          "Its link stops taking checks at once, for applicants and employees. Anyone who opens it is told the offer isn't open right now. Its rules, link and past checks are kept, and you can turn it back on any time.",
        confirmLabel: "Pause program",
        tone: "danger",
      });
      if (!ok) return;
    }
    setOn(next);
    setError(null);
    startTransition(async () => {
      const res = await setProgramActive(id, next);
      if (res.error) {
        setOn(!next);
        setError(res.error);
      }
    });
  };

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <span className={`text-xs font-medium ${on ? "text-emerald-700" : "text-slate-500"}`}>{on ? "Active" : "Paused"}</span>
        <Switch on={on} onChange={change} disabled={pending} label={on ? `Pause ${name}` : `Turn on ${name}`} />
      </div>
      {error && <span className="text-xs text-rose-600">{error}</span>}
    </div>
  );
}
