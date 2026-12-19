"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2, Pause, Play, Square, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui";
import { PARALLEL_OPTIONS, RECENT_DAYS } from "@/lib/bulk/constants";
import { discardBulk, pauseBulk, resumeBulk, setBulkSpeed, startBulk, stopBulk } from "../actions";

const n = (v: number) => v.toLocaleString("en-IN");

function useAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<{ error?: string }>, after?: () => void) =>
    startTransition(async () => {
      setError(null);
      const res = await action().catch(() => ({ error: "Something went wrong. Try again." }));
      if (res.error) setError(res.error);
      else {
        after?.();
        router.refresh();
      }
    });
  return { pending, error, run };
}

const ErrorLine = ({ error }: { error: string | null }) =>
  error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{error}</p> : null;

/** Review step: reuse recent results or not, consent, then start. */
export function ReviewStart({
  batchId,
  bureau,
  recent,
  pullsIfReuse,
  pullsIfNot,
  estimate,
}: {
  batchId: string;
  bureau: string;
  recent: number;
  pullsIfReuse: number;
  pullsIfNot: number;
  /** Rough duration for each choice, from the bureau's recent response times. */
  estimate: { reuse: string | null; noReuse: string | null };
}) {
  const confirm = useConfirm();
  const router = useRouter();
  const { pending, error, run } = useAction();
  const [reuse, setReuse] = useState(true);
  const [consent, setConsent] = useState(false);
  const pulls = reuse ? pullsIfReuse : pullsIfNot;
  const duration = reuse ? estimate.reuse : estimate.noReuse;

  const start = async () => {
    const ok = await confirm({
      title: `Send ${n(pulls)} enquir${pulls === 1 ? "y" : "ies"} to ${bureau}?`,
      message: (
        <>
          Each one is a credit pull {bureau} bills for. They run in the background{duration ? `, taking ${duration}` : ""}; you can
          pause or stop at any time, and rows not yet sent aren&apos;t billed.
        </>
      ),
      confirmLabel: `Start ${n(pulls)} checks`,
    });
    if (ok) run(() => startBulk(batchId, reuse, consent));
  };

  const discard = async () => {
    const ok = await confirm({
      title: "Discard this upload?",
      message: "Its rows are deleted and nothing is sent to the bureau.",
      confirmLabel: "Discard upload",
      tone: "danger",
    });
    if (ok) run(() => discardBulk(batchId), () => router.push("/admin/bulk"));
  };

  return (
    <div className="space-y-4">
      {recent > 0 && (
        <label className="flex items-start gap-2.5 text-sm text-slate-700">
          <input type="checkbox" checked={reuse} onChange={(e) => setReuse(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-navy-900" />
          <span>
            Use the earlier result for the {n(recent)} {recent === 1 ? "person" : "people"} checked for this program in the last {RECENT_DAYS} days,
            instead of pulling their report again
          </span>
        </label>
      )}
      <label className="flex items-start gap-2.5 text-sm text-slate-700">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-navy-900" />
        <span>I confirm we have each applicant&apos;s consent to fetch their credit report from {bureau}.</span>
      </label>
      <ErrorLine error={error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={start} disabled={!consent || pulls === 0 || pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          {pulls === 0 ? "Nothing to check" : `Start ${n(pulls)} checks`}
        </Button>
        <Button variant="secondary" onClick={discard} disabled={pending}>
          <Trash2 className="h-4 w-4" /> Discard
        </Button>
        {duration && pulls > 0 && <span className="text-xs text-slate-500">Takes {duration} at the current speed.</span>}
      </div>
    </div>
  );
}

/** Pause, resume and stop a batch; superadmins also set its speed. */
export function RunControls({ batchId, status, parallel, canSetSpeed, pending: left }: { batchId: string; status: string; parallel: number; canSetSpeed: boolean; pending: number }) {
  const confirm = useConfirm();
  const { pending, error, run } = useAction();

  const stop = async () => {
    const ok = await confirm({
      title: "Stop this bulk check?",
      message: `The ${n(left)} ${left === 1 ? "person" : "people"} not yet checked won't be sent to the bureau, so they aren't billed. Results so far are kept. A stopped batch can't be restarted; upload those rows again to check them.`,
      confirmLabel: "Stop for good",
      tone: "danger",
    });
    if (ok) run(() => stopBulk(batchId));
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {status === "RUNNING" ? (
          <Button variant="secondary" onClick={() => run(() => pauseBulk(batchId))} disabled={pending}>
            <Pause className="h-4 w-4" /> Pause
          </Button>
        ) : (
          <Button onClick={() => run(() => resumeBulk(batchId))} disabled={pending}>
            <Play className="h-4 w-4" /> Resume
          </Button>
        )}
        <Button variant="secondary" onClick={stop} disabled={pending} className="text-rose-700 hover:bg-rose-50">
          <Square className="h-4 w-4" /> Stop
        </Button>
        {pending && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
        {canSetSpeed && (
          <label className="ml-auto flex items-center gap-2 text-xs text-slate-600">
            Checks at a time
            <select
              value={parallel}
              disabled={pending}
              onChange={(e) => run(() => setBulkSpeed(batchId, Number(e.target.value)))}
              className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
            >
              {PARALLEL_OPTIONS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

/** For an upload that didn't finish. */
export function DiscardUpload({ batchId }: { batchId: string }) {
  const router = useRouter();
  const { pending, error, run } = useAction();
  return (
    <div className="space-y-2">
      <Button variant="secondary" onClick={() => run(() => discardBulk(batchId), () => router.push("/admin/bulk"))} disabled={pending}>
        <Trash2 className="h-4 w-4" /> Discard and upload again
      </Button>
      <ErrorLine error={error} />
    </div>
  );
}
