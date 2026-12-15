"use client";

import { useActionState, useEffect, useState, useTransition, type FormEvent } from "react";
import { AlertTriangle, CircleCheck, CircleX, KeyRound, Loader2, Pencil, Plus, PlugZap, UserPlus } from "lucide-react";
import { useConfirm } from "@/components/ConfirmDialog";
import { Modal } from "@/components/Modal";
import { PasswordInput } from "@/components/PasswordInput";
import { PinStateFields } from "@/components/PinStateFields";
import { RetentionControl } from "@/components/RetentionControl";
import { ActiveBadge, BureauStatusBadge, Button, Field, inputClass, Switch } from "@/components/ui";
import { INQUIRY_PURPOSES } from "@/lib/bureaus/codes";
import {
  BUREAU_ENVIRONMENTS,
  CREDENTIAL_FIELDS,
  DEFAULT_EQUIFAX_SCOPE,
  ENDPOINT_PLACEHOLDERS,
  type BureauCode,
  type BureauStatus,
  type CredentialField,
  type ReportTrace,
} from "@/lib/bureaus/types";
import { formatDateTime, formatInr } from "@/lib/format";
import {
  addMissingDefaultPrograms,
  createOrganization,
  createUser,
  removeBureauCredentials,
  runBureauTestEnquiry,
  renameOrganization,
  saveBureauCredentials,
  setOrganizationActive,
  setOrganizationBureau,
  previewOrganizationRetention,
  setOrganizationFeature,
  setOrganizationRetention,
  setUserActive,
  testBureauConnection,
  updateUser,
  type BureauTestResult,
  type FormState,
  type OrganizationFeature,
} from "../actions";

/** Submits without React's automatic form reset, so typed values survive validation errors. */
function useSubmit(action: (fd: FormData) => void) {
  const [, startTransition] = useTransition();
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}

/** "New organization" button that opens the create form in a popup. */
export function NewOrganizationButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> New organization
      </Button>
      {open && (
        <Modal
          title="New organization"
          description="Creates the organization and its first admin login."
          onClose={() => setOpen(false)}
        >
          <CreateOrganizationForm onCancel={() => setOpen(false)} />
        </Modal>
      )}
    </>
  );
}

// On success the server action redirects to the new organization's page.
function CreateOrganizationForm({ onCancel }: { onCancel: () => void }) {
  const [state, action, pending] = useActionState(createOrganization, {});
  const onSubmit = useSubmit(action);
  const e = state.errors ?? {};
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label="Organization name" error={e.orgName} hint="e.g. the NBFC's legal or brand name">
        <input name="orgName" className={inputClass} />
      </Field>
      <div className="space-y-4 border-t border-slate-100 pt-4">
        <p className="text-sm font-semibold text-slate-900">First admin account</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Admin name" error={e.adminName}>
            <input name="adminName" className={inputClass} />
          </Field>
          <Field label="Admin email or username" error={e.adminEmail}>
            <input name="adminEmail" type="text" autoComplete="off" className={inputClass} />
          </Field>
        </div>
        <PasswordInput name="adminPassword" error={e.adminPassword} />
      </div>
      <ModalActions onCancel={onCancel} pending={pending} label="Create organization" />
    </form>
  );
}

/** "Rename" button that opens a popup with the organization name. */
export function RenameOrganizationButton({ orgId, name }: { orgId: string; name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Pencil className="h-4 w-4" /> Rename
      </Button>
      {open && (
        <Modal title="Rename organization" onClose={() => setOpen(false)} size="sm">
          <RenameOrganizationForm orgId={orgId} name={name} onDone={() => setOpen(false)} />
        </Modal>
      )}
    </>
  );
}

function RenameOrganizationForm({ orgId, name, onDone }: { orgId: string; name: string; onDone: () => void }) {
  const [state, action, pending] = useActionState(renameOrganization.bind(null, orgId), {});
  const onSubmit = useSubmit(action);
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);
  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <Field label="Organization name" error={state.errors?.orgName}>
        <input name="orgName" defaultValue={name} className={inputClass} />
      </Field>
      <ModalActions onCancel={onDone} pending={pending} label="Save name" />
    </form>
  );
}

function ModalActions({ onCancel, pending, label }: { onCancel: () => void; pending: boolean; label: string }) {
  return (
    <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
      <Button type="button" variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : label}
      </Button>
    </div>
  );
}

/** Adds the default programs an organization doesn't have yet. */
export function AddDefaultProgramsButton({ orgId, missing }: { orgId: string; missing: string[] }) {
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<FormState | null>(null);
  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant="secondary"
        disabled={pending}
        title={`Adds: ${missing.join(", ")}`}
        onClick={() => startTransition(async () => setResult(await addMissingDefaultPrograms(orgId)))}
      >
        <Plus className="h-4 w-4" /> {pending ? "Adding…" : `Add default programs (${missing.length})`}
      </Button>
      {result && <span className={`text-xs ${result.errors ? "text-rose-600" : "text-emerald-700"}`}>{result.errors?.form ?? result.ok}</span>}
    </div>
  );
}

export function OrganizationStatusButton({ orgId, active, name }: { orgId: string; active: boolean; name: string }) {
  const [pending, startTransition] = useTransition();
  const confirm = useConfirm();
  return (
    <Button
      variant={active ? "secondary" : "primary"}
      disabled={pending}
      className={active ? "text-rose-700" : ""}
      onClick={async () => {
        const ok = await confirm(
          active
            ? {
                title: `Disable ${name}?`,
                message: "Its admins will be signed out and all its eligibility links will stop working until you enable it again.",
                confirmLabel: "Disable organization",
                tone: "danger",
              }
            : {
                title: `Enable ${name}?`,
                message: "Its admins can sign in again and its active eligibility links will work.",
                confirmLabel: "Enable organization",
              },
        );
        if (ok) startTransition(() => setOrganizationActive(orgId, !active));
      }}
    >
      {pending ? "Updating…" : active ? "Disable organization" : "Enable organization"}
    </Button>
  );
}

/** "Add admin" / "Add superadmin" button that opens the new-account form in a popup. */
export function AddUserButton({
  orgId,
  label,
  title,
  description,
}: {
  orgId: string | null;
  label: string;
  title: string;
  description: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} className="py-1.5">
        <UserPlus className="h-4 w-4" /> {label}
      </Button>
      {open && (
        <Modal title={title} description={description} onClose={() => setOpen(false)}>
          <CreateUserForm orgId={orgId} label={`Create ${label.replace(/^Add /, "")}`} onDone={() => setOpen(false)} />
        </Modal>
      )}
    </>
  );
}

function CreateUserForm({ orgId, label, onDone }: { orgId: string | null; label: string; onDone: () => void }) {
  const [state, action, pending] = useActionState(createUser.bind(null, orgId), {});
  const onSubmit = useSubmit(action);
  const e = state.errors ?? {};
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={e.name}>
          <input name="name" className={inputClass} />
        </Field>
        <Field label="Email or username" error={e.email}>
          <input name="email" type="text" autoComplete="off" className={inputClass} />
        </Field>
      </div>
      <PasswordInput name="password" error={e.password} />
      <ModalActions onCancel={onDone} pending={pending} label={label} />
    </form>
  );
}

type UserRowData = {
  id: string;
  name: string;
  email: string;
  active: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function UserRow({ user, isSelf = false }: { user: UserRowData; isSelf?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [statusPending, startTransition] = useTransition();
  const [statusError, setStatusError] = useState<string | null>(null);
  const confirm = useConfirm();

  const toggle = async () => {
    const ok = await confirm(
      user.active
        ? {
            title: `Disable ${user.name}?`,
            message: `${user.email} will be signed out and can't sign in until you enable the account again.`,
            confirmLabel: "Disable account",
            tone: "danger",
          }
        : {
            title: `Enable ${user.name}?`,
            message: `${user.email} will be able to sign in again.`,
            confirmLabel: "Enable account",
          },
    );
    if (!ok) return;
    startTransition(async () => {
      const res = await setUserActive(user.id, !user.active);
      setStatusError(res.error ?? null);
    });
  };

  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
            user.active ? "bg-navy-50 text-navy-700" : "bg-slate-100 text-slate-400"
          }`}
        >
          {initials(user.name) || "?"}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-900">{user.name}</span>
            {isSelf && <span className="text-xs text-slate-400">(you)</span>}
            <ActiveBadge active={user.active} on="Active" off="Disabled" />
          </div>
          <div className="truncate text-xs text-slate-500">
            {user.email} · {user.lastLoginAt ? `last sign-in ${formatDateTime(user.lastLoginAt)}` : "never signed in"}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </button>
          {!isSelf && (
            <button
              type="button"
              onClick={toggle}
              disabled={statusPending}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
                user.active ? "text-rose-700 hover:bg-rose-50" : "bg-navy-900 text-white hover:bg-navy-800"
              }`}
            >
              {statusPending ? "Updating…" : user.active ? "Disable" : "Enable"}
            </button>
          )}
        </div>
      </div>
      {statusError && <p className="mt-2 text-sm text-rose-600">{statusError}</p>}
      {editing && (
        <Modal title={`Edit ${user.name}`} description="Change the name, sign-in ID or password." onClose={() => setEditing(false)}>
          <EditUserForm user={user} onDone={() => setEditing(false)} />
        </Modal>
      )}
    </li>
  );
}

function EditUserForm({ user, onDone }: { user: UserRowData; onDone: () => void }) {
  const [state, action, pending] = useActionState(updateUser.bind(null, user.id), {});
  const onSubmit = useSubmit(action);
  const e = state.errors ?? {};
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" error={e.name}>
          <input name="name" defaultValue={user.name} className={inputClass} />
        </Field>
        <Field label="Email or username" error={e.email}>
          <input name="email" type="text" defaultValue={user.email} autoComplete="off" className={inputClass} />
        </Field>
      </div>
      <PasswordInput name="password" error={e.password} optional />
      <p className="text-xs text-slate-500">Changing the password signs this person out of every device.</p>
      <ModalActions onCancel={onDone} pending={pending} label="Save changes" />
    </form>
  );
}

type OrgBureau = {
  code: string;
  label: string;
  enabled: boolean;
  status: BureauStatus;
  programs: number;
  integrated: boolean;
  credential: {
    hint: string;
    endpointUrl: string;
    updatedAt: Date;
    lastTestedAt: Date | null;
    lastTestOk: boolean | null;
    lastTestMessage: string | null;
    /** False when required fields are missing, e.g. saved for an older connection method. */
    complete: boolean;
    savedKeys: string[];
  } | null;
};

/** Superadmin switches for which credit bureaus an organization may use, plus its API credentials. */
export function OrganizationBureaus({ orgId, orgName, bureaus }: { orgId: string; orgName: string; bureaus: OrgBureau[] }) {
  const [pendingCode, setPendingCode] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [testing, setTesting] = useState<OrgBureau | null>(null);
  const [, startTransition] = useTransition();
  const confirm = useConfirm();

  const toggle = async (b: OrgBureau) => {
    if (b.enabled && b.programs > 0) {
      const ok = await confirm({
        title: `Disable ${b.label} for ${orgName}?`,
        message: `${b.programs} program(s) use it. Their eligibility links will show "Not available yet" and no checks will run until you enable it again.`,
        confirmLabel: "Disable bureau",
        tone: "danger",
      });
      if (!ok) return;
    }
    setPendingCode(b.code);
    startTransition(async () => {
      await setOrganizationBureau(orgId, b.code, !b.enabled);
      setPendingCode(null);
    });
  };

  const remove = async (b: OrgBureau) => {
    const ok = await confirm({
      title: `Remove ${b.label} credentials?`,
      message: `${orgName}'s programs on ${b.label} will stop running checks until new credentials are saved.`,
      confirmLabel: "Remove credentials",
      tone: "danger",
    });
    if (!ok) return;
    setPendingCode(b.code);
    startTransition(async () => {
      await removeBureauCredentials(orgId, b.code);
      setPendingCode(null);
      setEditing(null);
    });
  };

  return (
    <ul className="divide-y divide-slate-100">
      {bureaus.map((b) => (
        <li key={b.code} className="px-5 py-3">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-slate-900">{b.label}</span>
                <BureauStatusBadge status={b.status} />
              </div>
              <div className="mt-0.5 text-xs text-slate-500">
                {b.enabled ? "Visible to this organization" : "Hidden from this organization"} · used by {b.programs} program(s)
              </div>
            </div>
            <Switch
              on={b.enabled}
              onChange={() => toggle(b)}
              label={`${b.enabled ? "Disable" : "Enable"} ${b.label} for ${orgName}`}
              disabled={pendingCode === b.code}
            />
          </div>

          {b.integrated && (
            <div className="mt-2.5 rounded-lg bg-slate-50 px-3 py-2.5 ring-1 ring-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-1.5 text-slate-600">
                  <KeyRound className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  {b.credential ? (
                    <span className="min-w-0">
                      <span className="block truncate">
                        API credentials saved · {b.credential.hint} · {new URL(b.credential.endpointUrl).host} · updated{" "}
                        {formatDateTime(b.credential.updatedAt)}
                      </span>
                      {b.credential.complete ? (
                        <LastTest credential={b.credential} />
                      ) : (
                        <span className="mt-0.5 flex items-center gap-1 text-amber-800">
                          <AlertTriangle className="h-3.5 w-3.5" /> Missing required details (e.g. OAuth client ID and secret).
                          Click Update.
                        </span>
                      )}
                    </span>
                  ) : (
                    <span>No API credentials yet. Checks can&apos;t run until they&apos;re added.</span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setEditing(editing === b.code ? null : b.code)}
                    className="rounded-md px-2 py-1 font-medium text-navy-700 hover:bg-white"
                  >
                    {editing === b.code ? "Close" : b.credential ? "Update" : "Add credentials"}
                  </button>
                  {b.credential && (
                    <button
                      type="button"
                      onClick={() => setTesting(b)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-navy-700 hover:bg-white"
                    >
                      <PlugZap className="h-3.5 w-3.5" /> Test
                    </button>
                  )}
                  {b.credential && (
                    <button
                      type="button"
                      onClick={() => remove(b)}
                      disabled={pendingCode === b.code}
                      className="rounded-md px-2 py-1 font-medium text-rose-700 hover:bg-white disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
              {editing === b.code && (
                <BureauCredentialsForm orgId={orgId} bureau={b.code as BureauCode} existing={b.credential} onSaved={() => setEditing(null)} />
              )}
            </div>
          )}
        </li>
      ))}
      {testing && (
        <Modal
          title={`Test ${testing.label} connection`}
          description={`Uses ${orgName}'s saved credentials`}
          onClose={() => setTesting(null)}
        >
          <BureauTestPanel orgId={orgId} bureau={testing.code as BureauCode} label={testing.label} />
        </Modal>
      )}
    </ul>
  );
}

function LastTest({ credential }: { credential: NonNullable<OrgBureau["credential"]> }) {
  if (!credential.lastTestedAt) return <span className="mt-0.5 block text-slate-400">Not tested yet</span>;
  return (
    <span
      title={credential.lastTestMessage ?? undefined}
      className={`mt-0.5 flex items-center gap-1 ${credential.lastTestOk ? "text-emerald-700" : "text-rose-700"}`}
    >
      {credential.lastTestOk ? <CircleCheck className="h-3.5 w-3.5" /> : <CircleX className="h-3.5 w-3.5" />}
      Last test {credential.lastTestOk ? "passed" : "failed"} · {formatDateTime(credential.lastTestedAt)}
    </span>
  );
}

function TestOutcome({ result }: { result: BureauTestResult }) {
  return (
    <div
      role="status"
      className={`flex gap-2 rounded-lg px-3 py-2.5 text-sm ring-1 ${
        result.ok ? "bg-emerald-50 text-emerald-900 ring-emerald-200" : "bg-rose-50 text-rose-900 ring-rose-200"
      }`}
    >
      {result.ok ? <CircleCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <CircleX className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />}
      <span>{result.message}</span>
    </div>
  );
}

/** Pretty JSON when the reply is JSON, otherwise the text as received. */
function readable(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** The exact request and reply of a test enquiry, to copy or download for the bureau's support team. */
function TraceForSupport({ trace, label }: { trace: ReportTrace; label: string }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const full = {
    sentAt: trace.sentAt,
    url: trace.url,
    status: trace.status,
    transactionId: trace.transactionId,
    requestHeaders: trace.requestHeaders,
    request: trace.request,
    responseHeaders: trace.responseHeaders,
    response: readable(trace.response),
  };
  const text = JSON.stringify(full, null, 2);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied(null), 3000);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${label.toLowerCase()}-request-and-reply-${trace.sentAt.replace(/[:.]/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const block = "max-h-60 overflow-auto rounded-md bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100";
  return (
    <div className="space-y-2 rounded-lg px-3 py-3 ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900">For {label} support</h4>
        <div className="flex gap-1.5">
          <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={copy}>
            {copied === "yes" ? "Copied" : copied === "failed" ? "Couldn't copy: use Download" : "Copy request and reply"}
          </Button>
          <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={download}>
            Download .json
          </Button>
        </div>
      </div>
      <p className="text-xs text-slate-500">
        The exact request CredCap sent and {label}&apos;s reply
        {trace.status !== null ? ` (HTTP ${trace.status})` : ""}
        {trace.transactionId ? `, ${label} transaction ${trace.transactionId}` : ""}, sent {formatDateTime(new Date(trace.sentAt))}. The
        password, security code and access token are hidden. It contains this person&apos;s details, so send it only to {label}. It
        isn&apos;t saved anywhere.
      </p>
      <details>
        <summary className="cursor-pointer text-xs font-medium text-slate-700">Request</summary>
        <pre className={`mt-1.5 ${block}`}>{JSON.stringify({ url: trace.url, headers: trace.requestHeaders, body: trace.request }, null, 2)}</pre>
      </details>
      <details open>
        <summary className="cursor-pointer text-xs font-medium text-slate-700">Reply</summary>
        <pre className={`mt-1.5 ${block}`}>
          {typeof full.response === "string" ? full.response : JSON.stringify(full.response, null, 2)}
        </pre>
      </details>
    </div>
  );
}

function BureauTestPanel({ orgId, bureau, label }: { orgId: string; bureau: BureauCode; label: string }) {
  const [quick, setQuick] = useState<BureauTestResult | null>(null);
  const [quickPending, startQuick] = useTransition();
  const [enquiry, enquiryAction, enquiryPending] = useActionState(runBureauTestEnquiry.bind(null, orgId, bureau), null);
  const onSubmit = useSubmit(enquiryAction);
  const [showEnquiry, setShowEnquiry] = useState(false);
  const e = enquiry?.errors ?? {};

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Quick check</h3>
          <p className="text-xs text-slate-500">
            Connects to {label} and checks the login with a blank enquiry. No credit report is pulled.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={quickPending}
          onClick={() => startQuick(async () => setQuick(await testBureauConnection(orgId, bureau)))}
        >
          {quickPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Checking… (up to 15s)
            </>
          ) : (
            <>
              <PlugZap className="h-4 w-4" /> Run quick check
            </>
          )}
        </Button>
        {quick && <TestOutcome result={quick} />}
      </section>

      <section className="space-y-3 border-t border-slate-100 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Test enquiry</h3>
            <p className="text-xs text-slate-500">Pulls a real report for one applicant to confirm everything end to end.</p>
          </div>
          {!showEnquiry && (
            <button type="button" onClick={() => setShowEnquiry(true)} className="shrink-0 text-xs font-medium text-navy-700 hover:underline">
              Set up
            </button>
          )}
        </div>
        {showEnquiry && (
          <form onSubmit={onSubmit} className="space-y-3">
            <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
              <AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />
              Use the bureau&apos;s UAT test applicants only. Against a production address this is a real credit enquiry on
              a real person.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" error={e.name}>
                <input name="name" className={inputClass} />
              </Field>
              <Field label="PAN" error={e.pan}>
                <input name="pan" maxLength={10} className={`${inputClass} uppercase`} />
              </Field>
              <Field label="Date of birth" error={e.dob}>
                <input name="dob" type="date" className={inputClass} />
              </Field>
              <Field label="Mobile" error={e.mobile}>
                <input name="mobile" inputMode="numeric" maxLength={14} className={inputClass} />
              </Field>
            </div>
            <Field label="Address" error={e.address}>
              <input name="address" className={inputClass} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-3">
              <PinStateFields errors={e} />
              <Field label="Loan type">
                <select name="inquiryPurpose" defaultValue="05" className={inputClass}>
                  {INQUIRY_PURPOSES.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Button type="submit" disabled={enquiryPending}>
              {enquiryPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Pulling report… (up to 30s)
                </>
              ) : (
                "Run test enquiry"
              )}
            </Button>
            {enquiry && !enquiry.errors && <TestOutcome result={enquiry} />}
            {enquiry?.trace && <TraceForSupport trace={enquiry.trace} label={label} />}
            {enquiry?.report && (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg bg-slate-50 px-3 py-2.5 text-xs ring-1 ring-slate-200 sm:grid-cols-4">
                <div>
                  <dt className="text-slate-500">Credit file</dt>
                  <dd className="font-semibold text-slate-900">{enquiry.report.hit ? "Found" : "None"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Score</dt>
                  <dd className="font-semibold text-slate-900">{enquiry.report.score ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Monthly EMIs</dt>
                  <dd className="font-semibold text-slate-900">{formatInr(enquiry.report.existingEmi)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Defaults</dt>
                  <dd className="font-semibold text-slate-900">{enquiry.report.defaults}</dd>
                </div>
                <div className="col-span-2 sm:col-span-4">
                  <dt className="text-slate-500">Report number</dt>
                  <dd className="font-mono text-slate-900">{enquiry.report.bureauRef ?? "—"}</dd>
                </div>
              </dl>
            )}
          </form>
        )}
      </section>
    </div>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function BureauCredentialsForm({
  orgId,
  bureau,
  existing,
  onSaved,
}: {
  orgId: string;
  bureau: BureauCode;
  existing: OrgBureau["credential"];
  onSaved: () => void;
}) {
  const [state, action, pending] = useActionState(saveBureauCredentials.bind(null, orgId, bureau), {});
  const onSubmit = useSubmit(action);
  const fields = CREDENTIAL_FIELDS[bureau] ?? [];
  const environments = BUREAU_ENVIRONMENTS[bureau] ?? [];
  const urlKeys = new Set(Object.keys(environments[0]?.urls ?? {}));
  const savedEndpoint = existing?.complete ? existing.endpointUrl : "";
  // Pick the environment the saved address belongs to; new credentials start on the first (sandbox).
  const [envKey, setEnvKey] = useState(() =>
    environments.length === 0
      ? "custom"
      : savedEndpoint
        ? (environments.find((env) => env.urls.endpointUrl === savedEndpoint)?.key ?? "custom")
        : environments[0].key,
  );
  const env = environments.find((x) => x.key === envKey);
  const required = fields.filter((f) => !f.optional && !(env && urlKeys.has(f.key)));
  const optional = fields.filter((f) => f.optional);
  const saved = new Set(existing?.savedKeys ?? []);
  const e = state.errors ?? {};

  useEffect(() => {
    if (state.ok) onSaved();
  }, [state, onSaved]);

  const input = (f: CredentialField) => (
    <Field key={f.key} label={f.label} error={e[f.key]} hint={f.hint}>
      <input
        name={f.key}
        type={f.secret ? "password" : "text"}
        maxLength={f.maxLength}
        placeholder={saved.has(f.key) ? (f.secret ? "•••••• (saved; leave blank to keep)" : "Saved; leave blank to keep") : (f.placeholder ?? "")}
        autoComplete={f.secret ? "new-password" : "off"}
        spellCheck={false}
        className={`${inputClass} font-mono`}
      />
    </Field>
  );

  return (
    <form onSubmit={onSubmit} className="mt-3 space-y-3 border-t border-slate-200 pt-3" autoComplete="off">
      <p className="text-xs text-slate-500">
        Use the API access Equifax issued to this organization (client ID and secret from Equifax&apos;s developer portal).
        Everything is stored encrypted and secrets are never shown again.
      </p>
      {environments.length > 0 && (
        <Field label="Environment" hint={env?.hint ?? "Enter the addresses Equifax gave you."}>
          <select value={envKey} onChange={(ev) => setEnvKey(ev.target.value)} className={inputClass}>
            {environments.map((x) => (
              <option key={x.key} value={x.key}>
                {x.label}
              </option>
            ))}
            <option value="custom">Custom addresses</option>
          </select>
        </Field>
      )}
      {env ? (
        <dl className="space-y-1 rounded-lg bg-white px-3 py-2 text-xs ring-1 ring-slate-200">
          {Object.entries(env.urls).map(([key, url]) => (
            <div key={key} className="flex min-w-0 flex-wrap gap-x-2">
              <dt className="text-slate-500">{key === "endpointUrl" ? "Report API" : (fields.find((f) => f.key === key)?.label ?? key)}</dt>
              <dd className="min-w-0 break-all font-mono text-slate-700">{url}</dd>
              <input type="hidden" name={key} value={url} />
            </div>
          ))}
          {bureau === "EQUIFAX" && (
            <div className="flex min-w-0 flex-wrap gap-x-2">
              <dt className="text-slate-500">Scope</dt>
              <dd className="min-w-0 break-all font-mono text-slate-700">{DEFAULT_EQUIFAX_SCOPE}</dd>
              <dd className="text-slate-400">(a permission name, sent with the token request; not an address)</dd>
            </div>
          )}
          {(e.endpointUrl || [...urlKeys].some((k) => e[k])) && (
            <p className="text-rose-600">{e.endpointUrl ?? [...urlKeys].map((k) => e[k]).find(Boolean)}</p>
          )}
        </dl>
      ) : (
        <Field
          label="Report API address"
          error={e.endpointUrl}
          hint={
            existing && !existing.complete
              ? `Replace the old address (${hostOf(existing.endpointUrl)}) with the sandbox, UAT or production address from Equifax`
              : "Sandbox, UAT or production address from Equifax"
          }
        >
          <input
            name="endpointUrl"
            defaultValue={savedEndpoint}
            placeholder={ENDPOINT_PLACEHOLDERS[bureau] ?? "https://"}
            className={`${inputClass} font-mono`}
          />
        </Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">{required.map((f) => (f.url ? <div key={f.key} className="sm:col-span-2">{input(f)}</div> : input(f)))}</div>
      {optional.length > 0 && (
        <details className="rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200" open={optional.some((f) => saved.has(f.key) || e[f.key])}>
          <summary className="cursor-pointer text-xs font-medium text-slate-700">
            Optional details <span className="font-normal text-slate-500">(only if Equifax asks for them)</span>
          </summary>
          <div className="mt-3 grid gap-3 pb-1 sm:grid-cols-2">{optional.map(input)}</div>
        </details>
      )}
      {e.form && <p className="text-xs text-rose-600">{e.form}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : existing ? "Update credentials" : "Save credentials"}
      </Button>
    </form>
  );
}

/** Features a superadmin turns on for one organization. */
export function OrganizationFeatures({
  orgId,
  orgName,
  retention,
  adminBureauSwitch,
  employeeLogins,
  employeeCount,
  switchedOff,
}: {
  orgId: string;
  orgName: string;
  /** How long it keeps applicant details; its admins can change this too. */
  retention: { days: number | null; changedBy: string | null; changedAt: Date | null };
  adminBureauSwitch: boolean;
  employeeLogins: boolean;
  /** Active employee accounts, signed out if employee logins are turned off. */
  employeeCount: number;
  /** Bureaus this organization has switched off. */
  switchedOff: string[];
}) {
  const [pending, setPending] = useState<OrganizationFeature | null>(null);
  const [result, setResult] = useState<{ feature: OrganizationFeature; state: FormState } | null>(null);
  const [, startTransition] = useTransition();
  const confirm = useConfirm();

  const features: { key: OrganizationFeature; on: boolean; title: string; description: string }[] = [
    {
      key: "adminBureauSwitch",
      on: adminBureauSwitch,
      title: "Bureau on/off switch for admins",
      description: "Its admins get a switch on their dashboard to stop and restart all credit bureau enquiries, e.g. Equifax.",
    },
    {
      key: "employeeLogins",
      on: employeeLogins,
      title: "Employee logins",
      description:
        "Its admins can add employees, such as salespeople, who sign in to run checks on the programs chosen for them, and limit program links to those employees.",
    },
  ];

  const toggle = async (key: OrganizationFeature, on: boolean) => {
    let ok = true;
    if (key === "employeeLogins" && !on && employeeCount) {
      ok = await confirm({
        title: `Turn off employee logins for ${orgName}?`,
        message: `Its ${employeeCount} employee${employeeCount === 1 ? " is" : "s are"} signed out at once and can't sign in. Links limited to employees stay closed to everyone except its admins. Turning it back on restores their access.`,
        confirmLabel: "Turn off employee logins",
        tone: "danger",
      });
    } else if (key === "adminBureauSwitch" && !on && switchedOff.length) {
      ok = await confirm({
        title: "Take the bureau switch away?",
        message: `${orgName} has switched off ${switchedOff.join(" and ")}. Taking the switch away switches it back on, so its eligibility checks run again.`,
        confirmLabel: "Take away and switch on",
      });
    }
    if (!ok) return;
    setPending(key);
    startTransition(async () => {
      const state = await setOrganizationFeature(orgId, key, on);
      setResult({ feature: key, state });
      setPending(null);
    });
  };

  return (
    <ul className="divide-y divide-slate-100">
      <li className="px-5 py-3">
        <RetentionControl
          days={retention.days}
          changedBy={retention.changedBy}
          changedAt={retention.changedAt}
          preview={(days) => previewOrganizationRetention(orgId, days)}
          save={(days) => setOrganizationRetention(orgId, days)}
        />
        <p className="mt-1 text-xs text-slate-400">{orgName}&apos;s admins can change this too, under Data retention.</p>
      </li>
      {features.map((f) => (
        <li key={f.key} className="flex items-center justify-between gap-4 px-5 py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-slate-900">{f.title}</span>
              <ActiveBadge active={f.on} on="On" off="Off" />
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{f.description}</p>
            {result?.feature === f.key && (
              <p className={`mt-1 text-xs ${result.state.errors ? "text-rose-600" : "text-emerald-700"}`}>
                {result.state.errors?.form ?? result.state.ok}
              </p>
            )}
          </div>
          <Switch on={f.on} onChange={(on) => toggle(f.key, on)} label={`${f.title} for ${orgName}`} disabled={pending === f.key} />
        </li>
      ))}
    </ul>
  );
}
