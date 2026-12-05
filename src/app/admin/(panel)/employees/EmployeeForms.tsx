"use client";

import { useActionState, useEffect, useState, useTransition, type FormEvent } from "react";
import { KeyRound, Pencil, Trash2, UserPlus } from "lucide-react";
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
export type EmployeeData = { id: string; name: string; email: string; active: boolean; programId: string | null };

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

/** The program dropdown: the one link this employee can use. */
function ProgramSelect({ programs, value, error }: { programs: ProgramOption[]; value?: string | null; error?: string }) {
  return (
    <Field label="Program" error={error} hint="The only eligibility link this employee can use">
      <select name="programId" defaultValue={value ?? ""} className={inputClass}>
        <option value="" disabled>
          Choose a program
        </option>
        {programs.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {!p.active ? " (paused)" : ""}
          </option>
        ))}
      </select>
    </Field>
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
      <ProgramSelect programs={programs} error={e.programId} />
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
      <ProgramSelect programs={programs} value={employee.programId} error={e.programId} />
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
        <Modal title={`Edit ${employee.name}`} description="Change their name, sign-in ID or program." onClose={() => setOpen(null)}>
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
