import Link from "next/link";
import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { APP_NAME, LogoMark } from "@/components/Logo";
import { logout } from "../admin/login/actions";

/** A wider frame for employees' own checks and reports. */
export function StaffShell({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-navy-900 text-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <Link href="/staff" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/20">
              <LogoMark className="h-5 w-5" />
            </span>
            <span className="text-sm font-semibold">{APP_NAME}</span>
          </Link>
          <nav className="flex items-center gap-4 text-xs text-navy-100">
            <span className="hidden text-navy-200 sm:inline">{name}</span>
            <Link href="/staff" className="hover:text-white">
              Check a customer
            </Link>
            <Link href="/staff/checks" className="hover:text-white">
              My checks
            </Link>
            <form action={logout}>
              <button className="inline-flex items-center gap-1 hover:text-white">
                <LogOut className="h-3.5 w-3.5" /> Sign out
              </button>
            </form>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  );
}
