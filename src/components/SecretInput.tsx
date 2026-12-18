"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { inputClass } from "./ui";

/** A password-style input with an eye button that shows or hides what's typed. */
export function SecretInput({
  className = inputClass,
  what = "password",
  ...props
}: Omit<ComponentProps<"input">, "type"> & { what?: string }) {
  const [shown, setShown] = useState(false);
  const toggle = `${shown ? "Hide" : "Show"} ${what}`;
  return (
    <div className="relative">
      <input
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...props}
        type={shown ? "text" : "password"}
        className={`${className} pr-10`}
      />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={toggle}
        aria-pressed={shown}
        title={toggle}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-slate-400 hover:text-navy-900 focus:outline-none focus-visible:text-navy-900 focus-visible:ring-2 focus-visible:ring-navy-100"
      >
        {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}
