import type { Prisma } from "@prisma/client";
import { db } from "./db";

/*
 * Dashboard figures come from the pull log, not from applicants: every bureau enquiry is billed and
 * logged, and the log keeps it when the applicant, their program or their details are deleted.
 */

export type CheckInsights = { checks: number; eligible: number; approvedLimit: number; avgLatencyMs: number };

export async function checkInsights(where: Prisma.BureauPullWhereInput): Promise<CheckInsights> {
  const [all, eligible] = await Promise.all([
    db.bureauPull.aggregate({ where, _count: true, _avg: { latencyMs: true } }),
    db.bureauPull.aggregate({ where: { ...where, decision: "APPROVED" }, _count: true, _sum: { approvedLimit: true } }),
  ]);
  return {
    checks: all._count,
    eligible: eligible._count,
    approvedLimit: eligible._sum.approvedLimit ?? 0,
    avgLatencyMs: Math.round(all._avg.latencyMs ?? 0),
  };
}

export type CheckCounts = { checks: number; eligible: number };
const add = (counts: Map<string, CheckCounts>, key: string, n: number, approved: boolean) => {
  const c = counts.get(key) ?? { checks: 0, eligible: 0 };
  c.checks += n;
  if (approved) c.eligible += n;
  counts.set(key, c);
};

/** Checks and eligible applicants per program, with each program's name as logged (for deleted ones). */
export async function checksByProgram(where: Prisma.BureauPullWhereInput) {
  const rows = await db.bureauPull.groupBy({
    by: ["programId", "programName", "decision"],
    where: { ...where, programId: { not: null } },
    _count: true,
  });
  const counts = new Map<string, CheckCounts>();
  const names = new Map<string, string>();
  for (const r of rows) {
    add(counts, r.programId!, r._count, r.decision === "APPROVED");
    if (r.programName) names.set(r.programId!, r.programName);
  }
  return { counts, names };
}

/** Checks and eligible applicants per organization. */
export async function checksByOrganization(where: Prisma.BureauPullWhereInput = {}) {
  const rows = await db.bureauPull.groupBy({ by: ["organizationId", "decision"], where, _count: true });
  const counts = new Map<string, CheckCounts>();
  for (const r of rows) add(counts, r.organizationId, r._count, r.decision === "APPROVED");
  return counts;
}

type PullToFill = { id: string; programId: string | null; checkedById: string | null; source: string; createdAt: Date };
type ApprovedCheck = { programId: string; checkedById: string | null; source: string; createdAt: Date; approvedLimit: number };

/** A check is saved within moments of its pull; one this much later belongs to a later pull. */
const CHECK_AFTER_PULL_MS = 30_000;

/**
 * Pairs approved pulls with the approved checks saved just after them (same program, person and
 * source), each check used once. Returns pull id → limit. A pull whose check was deleted gets none.
 */
export function matchPullLimits(pulls: PullToFill[], checks: ApprovedCheck[]): Map<string, number> {
  const key = (r: { programId: string | null; checkedById: string | null; source: string }) =>
    `${r.programId}|${r.checkedById ?? ""}|${r.source}`;
  const byKey = new Map<string, ApprovedCheck[]>();
  for (const c of [...checks].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    byKey.set(key(c), [...(byKey.get(key(c)) ?? []), c]);
  }
  const next = new Map<string, number>();
  const limits = new Map<string, number>();
  for (const p of [...pulls].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) {
    const list = byKey.get(key(p)) ?? [];
    let i = next.get(key(p)) ?? 0;
    // Checks saved before this pull belong to no pull still waiting (theirs was earlier).
    while (i < list.length && list[i].createdAt < p.createdAt) i++;
    if (i < list.length && list[i].createdAt.getTime() - p.createdAt.getTime() <= CHECK_AFTER_PULL_MS) {
      limits.set(p.id, list[i].approvedLimit);
      i++;
    }
    next.set(key(p), i);
  }
  return limits;
}

/**
 * Pulls from before the log kept approved limits take them from their applicant's check, where that
 * still exists. Runs when the server starts; pulls whose check was deleted stay without a limit.
 */
export async function fillPastPullLimits(): Promise<number> {
  const pulls = await db.bureauPull.findMany({
    where: { decision: "APPROVED", approvedLimit: null, source: { in: ["LINK", "BULK"] } },
    select: { id: true, programId: true, checkedById: true, source: true, createdAt: true },
  });
  if (!pulls.length) return 0;
  const times = pulls.map((p) => p.createdAt.getTime());
  // Not Math.min(...times): spreading a lakh values can overflow the stack.
  const first = times.reduce((a, b) => Math.min(a, b));
  const last = times.reduce((a, b) => Math.max(a, b));
  const checks = await db.eligibilityCheck.findMany({
    where: {
      status: "APPROVED",
      programId: { in: [...new Set(pulls.map((p) => p.programId).filter((id): id is string => Boolean(id)))] },
      createdAt: { gte: new Date(first), lte: new Date(last + CHECK_AFTER_PULL_MS) },
    },
    select: { programId: true, checkedById: true, source: true, createdAt: true, approvedLimit: true },
  });
  const limits = matchPullLimits(pulls, checks);
  const updates = [...limits].map(([id, approvedLimit]) => db.bureauPull.update({ where: { id }, data: { approvedLimit } }));
  for (let i = 0; i < updates.length; i += 500) await db.$transaction(updates.slice(i, i + 500));
  if (limits.size) console.log(`[pulls] Added the approved limit to ${limits.size} earlier pull(s)`);
  return limits.size;
}
