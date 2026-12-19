"use client";

import { createContext, useContext, useState, useTransition, type ReactNode } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/ConfirmDialog";
import { deleteApplicants } from "./actions";

type Selection = {
  /** Applicants loaded in the list so far. */
  shownIds: string[];
  setShownIds: (ids: string[]) => void;
  selected: Set<string>;
  toggle: (id: string) => void;
  setAll: (on: boolean) => void;
  /** Deleted here, so the list drops them without reloading. */
  deleted: Set<string>;
  markDeleted: (ids: string[]) => void;
};

const SelectionContext = createContext<Selection | null>(null);

/** The selection, or null where applicants can't be deleted. */
export function useOptionalSelection() {
  return useContext(SelectionContext);
}

function useSelection() {
  const s = useContext(SelectionContext);
  if (!s) throw new Error("Use inside <ApplicantSelection>");
  return s;
}

/** Ticked applicants among those loaded, for a superadmin's delete. */
export function ApplicantSelection({ children }: { children: ReactNode }) {
  const [shownIds, setShownIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleted, setDeleted] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const setAll = (on: boolean) => setSelected(on ? new Set(shownIds) : new Set());
  const markDeleted = (ids: string[]) => {
    setDeleted((prev) => new Set([...prev, ...ids]));
    setSelected(new Set());
  };
  return (
    <SelectionContext.Provider value={{ shownIds, setShownIds, selected, toggle, setAll, deleted, markDeleted }}>
      {children}
    </SelectionContext.Provider>
  );
}

const box = "h-4 w-4 rounded border-slate-300 accent-navy-900";

export function SelectAllBox() {
  const { shownIds, selected, setAll } = useSelection();
  const all = shownIds.length > 0 && shownIds.every((id) => selected.has(id));
  return (
    <input
      type="checkbox"
      aria-label="Select all loaded applicants"
      title="Selects the applicants loaded so far"
      className={box}
      checked={all}
      disabled={shownIds.length === 0}
      ref={(el) => {
        if (el) el.indeterminate = selected.size > 0 && !all;
      }}
      onChange={(e) => setAll(e.target.checked)}
    />
  );
}

export function SelectBox({ id, name }: { id: string; name: string }) {
  const { selected, toggle } = useSelection();
  return (
    <input type="checkbox" aria-label={`Select ${name}`} className={box} checked={selected.has(id)} onChange={() => toggle(id)} />
  );
}

export function DeleteSelected() {
  const { selected, markDeleted } = useSelection();
  const confirm = useConfirm();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const count = selected.size;

  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${count} applicant${count === 1 ? "" : "s"}?`,
      message: (
        <>
          Their name, mobile, PAN, score and result are removed from CredCap for good and can&apos;t be recovered. The credit
          pull log keeps its counts, because {count === 1 ? "that enquiry was" : "those enquiries were"} already sent to the
          bureau. Server backups keep a copy for up to 14 days.
        </>
      ),
      confirmLabel: count === 1 ? "Delete applicant" : `Delete ${count} applicants`,
      tone: "danger",
    });
    if (!ok) return;
    startTransition(async () => {
      const ids = [...selected];
      const res = await deleteApplicants(ids);
      if (res.error) setMessage({ text: res.error, error: true });
      else {
        markDeleted(ids);
        setMessage({ text: `Deleted ${res.deleted} applicant${res.deleted === 1 ? "" : "s"}.`, error: false });
      }
    });
  };

  return (
    <div className="flex items-center gap-3">
      {message && <span className={`text-sm ${message.error ? "text-rose-600" : "text-emerald-700"}`}>{message.text}</span>}
      <button
        type="button"
        onClick={remove}
        disabled={count === 0 || pending}
        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
        {count ? `Delete ${count} selected` : "Delete selected"}
      </button>
    </div>
  );
}
