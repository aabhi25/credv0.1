"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { Field, inputClass } from "./ui";

function generatePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%";
  const bytes = crypto.getRandomValues(new Uint8Array(14));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/** A visible password field with a Generate button, for setting someone else's password. */
export function PasswordInput({
  name,
  error,
  optional = false,
  label,
  hint,
}: {
  name: string;
  error?: string;
  optional?: boolean;
  label?: string;
  hint?: string;
}) {
  const [value, setValue] = useState("");
  return (
    <Field
      label={label ?? (optional ? "New password (optional)" : "Password")}
      error={error}
      hint={hint ?? (optional ? "Leave blank to keep the current password" : "At least 8 characters. Share it securely.")}
    >
      <div className="flex gap-2">
        <input
          name={name}
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="new-password"
          spellCheck={false}
          className={`${inputClass} font-mono`}
        />
        <button
          type="button"
          onClick={() => setValue(generatePassword())}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-navy-900 hover:bg-slate-50"
        >
          <KeyRound className="h-3.5 w-3.5" /> Generate
        </button>
      </div>
    </Field>
  );
}
