import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Clock, LogOut, ShieldAlert, UserRound } from "lucide-react";
import { APP_NAME, LogoMark } from "@/components/Logo";
import { getSessionUser } from "@/lib/auth";
import { BUREAU_LABELS, type BureauCode } from "@/lib/bureaus";
import { checkAccess } from "@/lib/check-access";
import { parseDateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { programAvailability } from "@/lib/eligibility";
import { logout } from "../../admin/login/actions";
import { CheckForm } from "./CheckForm";
import { needsIncome } from "@/lib/validation";

type Props = { params: Promise<{ slug: string }> };

async function getProgram(slug: string) {
  return db.program.findUnique({ where: { slug }, include: { organization: { select: { active: true } } } });
}

/** A paused program (or a suspended organization) keeps its link, but it takes no checks. */
const isOpen = (program: NonNullable<Awaited<ReturnType<typeof getProgram>>>) => program.active && program.organization.active;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const program = await getProgram((await params).slug);
  if (!program) return { title: "Link not found" };
  return { title: isOpen(program) ? `Check your pre-approval — ${program.name}` : `Not open right now — ${program.name}` };
}

export default async function CheckPage({ params }: Props) {
  const program = await getProgram((await params).slug);
  if (!program) notFound();
  if (!isOpen(program)) return <PausedPage category={program.category} staff={(await getSessionUser())?.role === "EMPLOYEE"} />;
  const user = await getSessionUser();
  const access = checkAccess(program, user);
  const severalPrograms = user?.role === "EMPLOYEE" && user.programIds.length > 1;
  if (!access.ok && access.reason === "SIGN_IN") redirect(`/admin/login?next=/check/${program.slug}`);
  if (!access.ok && access.reason === "CHANGE_PASSWORD") redirect(`/staff/password?next=/check/${program.slug}`);
  const checker = access.ok ? access.checker : null;
  const bureauLabel = BUREAU_LABELS[program.bureau as BureauCode] ?? program.bureau;
  // Applicants never see the internal reason (e.g. bureau not integrated), only that it isn't open yet.
  const available = (await programAvailability(program)).ok;
  const checksToday = checker
    ? await db.bureauPull.count({ where: { checkedById: checker.id, createdAt: { gte: parseDateRange({ range: "today" }).from! } } })
    : 0;

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-navy-900 pb-32 pt-12">
        <div className="mx-auto max-w-xl px-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20">
            <LogoMark className="h-7 w-7" />
          </div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-gold-400">{program.category}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Check your pre-approval</h1>
          <p className="mt-3 text-sm text-navy-200">
            {program.description || "Instant eligibility in under a minute."} Powered by {bureauLabel} bureau data.
          </p>
        </div>
      </div>
      <main className="mx-auto -mt-24 max-w-md px-4 pb-16">
        {checker && (
          <div className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-white/10 px-4 py-2 text-white ring-1 ring-white/20 backdrop-blur">
            <span className="flex min-w-0 items-center gap-2.5">
              <UserRound className="h-4 w-4 shrink-0 text-gold-400" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{checker.name}</span>
                <span className="block text-xs text-navy-200">
                  {checksToday} check{checksToday === 1 ? "" : "s"} today
                </span>
              </span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5 text-xs text-navy-100 sm:flex-row sm:items-center sm:gap-3">
              {severalPrograms && (
                <Link href="/staff?all=1" className="hover:text-white">
                  My programs
                </Link>
              )}
              {user?.role === "EMPLOYEE" && (
                <Link href="/staff/checks" className="hover:text-white">
                  My checks
                </Link>
              )}
              <Link href={`/staff/password?next=/check/${program.slug}`} className="hover:text-white">
                Change password
              </Link>
              <form action={logout}>
                <button className="inline-flex items-center gap-1 hover:text-white">
                  <LogOut className="h-3.5 w-3.5" /> Sign out
                </button>
              </form>
            </span>
          </div>
        )}
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xl shadow-navy-900/5 sm:p-8">
          {!access.ok ? (
            <div className="py-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
                <ShieldAlert className="h-6 w-6 text-slate-500" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-navy-900">This link isn&apos;t for your account</h2>
              <p className="mx-auto mt-2 max-w-xs text-sm text-slate-500">
                Your admin hasn&apos;t given you this program. Open one of your own programs, or ask your admin to add this one.
              </p>
              <div className="mt-5 flex justify-center gap-3 text-sm">
                <Link href="/staff?all=1" className="font-medium text-navy-700 hover:text-navy-900">
                  Go to my programs
                </Link>
                <form action={logout}>
                  <button className="font-medium text-slate-500 hover:text-navy-900">Sign out</button>
                </form>
              </div>
            </div>
          ) : available ? (
            <CheckForm slug={program.slug} bureauLabel={bureauLabel} askIncome={needsIncome(program)} staff={Boolean(checker)} />
          ) : (
            <div className="py-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
                <Clock className="h-6 w-6 text-slate-500" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-navy-900">Not available yet</h2>
              <p className="mx-auto mt-2 max-w-xs text-sm text-slate-500">
                Eligibility checks for this offer aren&apos;t open yet. Please check back later or contact the lender.
              </p>
            </div>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">{APP_NAME} · Secure eligibility check</p>
      </main>
    </div>
  );
}

function PausedPage({ category, staff }: { category: string; staff: boolean }) {
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="bg-navy-900 pb-32 pt-12">
        <div className="mx-auto max-w-xl px-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20">
            <LogoMark className="h-7 w-7" />
          </div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-gold-400">{category}</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Check your pre-approval</h1>
        </div>
      </div>
      <main className="mx-auto -mt-24 max-w-md px-4 pb-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl shadow-navy-900/5 sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
            <Clock className="h-6 w-6 text-slate-500" />
          </div>
          <h2 className="mt-4 text-lg font-semibold text-navy-900">This offer isn&apos;t open right now</h2>
          <p className="mx-auto mt-1 max-w-xs text-sm text-slate-500">
            Eligibility checks for it are paused. Please check again later.
          </p>
          {staff && (
            <Link href="/staff" className="mt-5 inline-block text-sm font-medium text-navy-700 hover:text-navy-900">
              Back to my programs
            </Link>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">{APP_NAME} · Secure eligibility check</p>
      </main>
    </div>
  );
}
