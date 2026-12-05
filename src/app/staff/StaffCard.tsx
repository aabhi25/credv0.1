import type { ReactNode } from "react";
import { APP_NAME, LogoMark } from "@/components/Logo";

/** The simple page frame employees see outside their program's link. */
export function StaffCard({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-navy-900 pb-28 pt-10">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20">
          <LogoMark className="h-7 w-7" />
        </div>
      </div>
      <main className="mx-auto -mt-20 max-w-md px-4 pb-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-navy-900/5 sm:p-8">{children}</div>
        <p className="mt-6 text-center text-xs text-slate-400">{APP_NAME}</p>
      </main>
    </div>
  );
}
