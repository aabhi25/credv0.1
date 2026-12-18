"use client";

import { useActionState } from "react";
import { SecretInput } from "@/components/SecretInput";
import { Button, Field } from "@/components/ui";
import { changePassword, type PasswordState } from "./actions";

export function PasswordForm({ temporary, next }: { temporary: boolean; next: string | null }) {
  const [state, action, pending] = useActionState<PasswordState, FormData>(changePassword, {});
  const e = state.errors ?? {};
  return (
    <form action={action} className="space-y-4">
      {next && <input type="hidden" name="next" value={next} />}
      {e.form && <div className="rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700 ring-1 ring-rose-200">{e.form}</div>}
      {!temporary && (
        <Field label="Current password" error={e.current}>
          <SecretInput name="current" autoComplete="current-password" required />
        </Field>
      )}
      <Field label="New password" error={e.password} hint="At least 8 characters">
        <SecretInput name="password" autoComplete="new-password" required />
      </Field>
      <Field label="New password again" error={e.again}>
        <SecretInput name="again" autoComplete="new-password" required />
      </Field>
      <Button type="submit" disabled={pending} className="w-full py-3">
        {pending ? "Saving…" : "Save password"}
      </Button>
    </form>
  );
}
