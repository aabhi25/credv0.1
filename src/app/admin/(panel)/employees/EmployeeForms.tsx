"use client";

import { useActionState, useEffect, useState, useTransition, type FormEvent } from "react";
import { KeyRound, Lock, Pencil, Trash2, UserPlus } from "lucide-react";
import { useConfirm } from "@/components/ConfirmDialog";
import { Modal } from "@/components/Modal";
import { PasswordInput } from "@/components/PasswordInput";
import { Button, Field, inputClass } from "@/components/ui";
import {
  createEmployee,
  deleteEmployee,
  resetEmployeePassword,
  setEmployeeActive,
  updateEmployee,
  type EmployeeFormState,
} from "./actions";

export type ProgramOption = { id: string; name: string; active: boolean; employeesOnly: boolean };
export type EmployeeData = { id: string; name: string; email: string; active: boolean; programIds: string[] };

/** Submits without React's automatic form reset, so typed values survive validation errors. */
function useSubmit(action: (fd: FormData) => void) {
  const [, startTransition] = useTransition();
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}

function useCloseOnSuccess(state: EmployeeFormState, onDone: () => void) {
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);
}

function Actions({ onCancel, pending, label }: { onCancel: () => void; pending: boolean; label: string }) {
  return (
    <div className="flex justify-end gap-2 pt-1">
      <Button type="button" variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : label}
      </Button>
    </div>
  );
}

function FormError({ state }: { state: EmployeeFormState }) {
  return state.errors?.form ? (
    <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 ring-1 ring-rose-200">{state.errors.form}</div>
  ) : null;
}

/** Tick boxes for the programs whose links this employee can use. */
function ProgramPicker({ programs, value = [], error }: { programs: ProgramOption[]; value?: string[]; error?: string }) {
  return (
    <fieldset>
      <legend className="mb-1 block text-[13px] font-medium text-slate-700">Programs</legend>
      <div className="max-h-56 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-300">
        {programs.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-slate-50">
            <input
              type="checkbox"
              name="programIds"
              value={p.id}
              defaultChecked={value.includes(p.id)}
              className="h-4 w-4 rounded border-slate-300 accent-navy-900"
            />
            <span className="flex-1 text-slate-800">{p.name}</span>
            {!p.active && <span className="text-xs text-amber-700">paused</span>}
            {p.employeesOnly && <Lock className="h-3.5 w-3.5 text-slate-400" aria-label="Employees only" />}
          </label>
        ))}
        {programs.length === 0 && <p className="px-3 py-3 text-sm text-slate-500">Create a program first.</p>}
      </div>
      {error ? (
        <span className="mt-1 block text-xs text-rose-600">{error}</span>
      ) : (
        <span className="mt-1 block text-xs text-slate-500">The eligibility links this employee can use. Tick one or more.</span>
      )}
    </fieldset>
  );
}

export function AddEmployeeButton({ programs }: { programs: ProgramOption[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <UserPlus className="h-4 w-4" /> Add employee
      </Button>
      {open && (
        <Modal
          title="Add an employee"
          description="They sign in with this email or username and the temporary password, then choose their own."
          onClose={() => setOpen(false)}
        >
          <AddEmployeeForm programs={programs} onDone={() => setOpen(false)} />
        </Modal>
      )}
    </>
  );
}

function AddEmployeeForm({ programs, onDone }: { programs: ProgramOption[]; onDone: () => void }) {
  const [state, action, pending] = useActionState(createEmployee, {});
  const onSubmit = useSubmit(action);
  const e = state.errors ?? {};
  useCloseOnSuccess(state, onDone);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <FormError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={e.name}>
          <input name="name" className={inputClass} />
        </Field>
        <Field label="Email or username" error={e.email}>
          <input name="email" type="text" autoComplete="off" autoCapitalize="none" className={inputClass} />
        </Field>
      </div>
      <PasswordInput
        name="password"
        label="Temporary password"
        hint="At least 8 characters. Share it with them securely; they'll choose their own when they first sign in."
        error={e.password}
      />
      <ProgramPicker programs={programs} error={e.programIds} />
      <Actions onCancel={onDone} pending={pending} label="Add employee" />
    </form>
  );
}

function EditEmployeeForm({ employee, programs, onDone }: { employee: EmployeeData; programs: ProgramOption[]; onDone: () => void }) {
  const [state, action, pending] = useActionState(updateEmployee.bind(null, employee.id), {});
  const onSubmit = useSubmit(action);
  const e = state.errors ?? {};
  useCloseOnSuccess(state, onDone);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <FormError state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={e.name}>
          <input name="name" defaultValue={employee.name} className={inputClass} />
        </Field>
        <Field label="Email or username" error={e.email}>
          <input name="email" type="text" defaultValue={employee.email} autoComplete="off" autoCapitalize="none" className={inputClass} />
        </Field>
      </div>
      <ProgramPicker programs={programs} value={employee.programIds} error={e.programIds} />
      <Actions onCancel={onDone} pending={pending} label="Save changes" />
    </form>
  );
}

function ResetPasswordForm({ employee, onDone }: { employee: EmployeeData; onDone: () => void }) {
  const [state, action, pending] = useActionState(resetEmployeePassword.bind(null, employee.id), {});
  const onSubmit = useSubmit(action);
  useCloseOnSuccess(state, onDone);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <FormError state={state} />
      <PasswordInput
        name="password"
        label="New temporary password"
        hint="They're signed out everywhere and choose their own password when they next sign in."
        error={state.errors?.password}
      />
      <Actions onCancel={onDone} pending={pending} label="Reset password" />
    </form>
  );
}

/** Edit, reset password and disable buttons for one employee. */
export function EmployeeActions({
  employee,
  programs,
  canDelete,
}: {
  employee: EmployeeData;
  programs: ProgramOption[];
  /** Only someone who has never run a check can be deleted. */
  canDelete: boolean;
}) {
  const [open, setOpen] = useState<"edit" | "password" | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirm();

  const toggle = async () => {
    const ok = await confirm(
      employee.active
        ? {
            title: `Disable ${employee.name}?`,
            message: "They'll be signed out at once and can't sign in or run checks. Their past checks stay counted.",
            confirmLabel: "Disable employee",
            tone: "danger",
          }
        : { title: `Enable ${employee.name}?`, message: "They'll be able to sign in and run checks again.", confirmLabel: "Enable employee" },
    );
    if (!ok) return;
    startTransition(async () => setError((await setEmployeeActive(employee.id, !employee.active)).error ?? null));
  };

  const remove = async () => {
    const ok = await confirm({
      title: `Delete ${employee.name}?`,
      message: `Their account (${employee.email}) is removed for good and can't be recovered. They haven't run any checks, so no records are lost.`,
      confirmLabel: "Delete employee",
      tone: "danger",
    });
    if (!ok) return;
    startTransition(async () => setError((await deleteEmployee(employee.id)).error ?? null));
  };

  const button = "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium";
  return (
    <div className="-ml-1.5 mt-1 flex flex-wrap items-center gap-0.5">
      <button type="button" onClick={() => setOpen("edit")} className={`${button} text-slate-700 hover:bg-slate-100`}>
        <Pencil className="h-3.5 w-3.5" /> Edit
      </button>
      <button
        type="button"
        onClick={() => setOpen("password")}
        title="Give a new temporary password"
        className={`${button} text-slate-700 hover:bg-slate-100`}
      >
        <KeyRound className="h-3.5 w-3.5" /> Password
      </button>
      <button
        type="button"
        onClick={toggle}
        disabled={pending}
        className={`${button} disabled:opacity-50 ${employee.active ? "text-rose-700 hover:bg-rose-50" : "bg-navy-900 text-white hover:bg-navy-800"}`}
      >
        {pending ? "Updating…" : employee.active ? "Disable" : "Enable"}
      </button>
      {canDelete && (
        <button
          type="button"
          onClick={remove}
          disabled={pending}
          title="Delete (only possible before they run any checks)"
          className={`${button} text-rose-700 hover:bg-rose-50 disabled:opacity-50`}
        >
          <Trash2 className="h-3.5 w-3.5" /> Delete
        </button>
      )}
      {error && <span className="text-xs text-rose-600">{error}</span>}
      {open === "edit" && (
        <Modal title={`Edit ${employee.name}`} description="Change their name, sign-in ID or programs." onClose={() => setOpen(null)}>
          <EditEmployeeForm employee={employee} programs={programs} onDone={() => setOpen(null)} />
        </Modal>
      )}
      {open === "password" && (
        <Modal title={`Reset ${employee.name}'s password`} description={employee.email} onClose={() => setOpen(null)}>
          <ResetPasswordForm employee={employee} onDone={() => setOpen(null)} />
        </Modal>
      )}
    </div>
  );
}
