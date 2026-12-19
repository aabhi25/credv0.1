import { environmentLabel, errorLabel, OUTCOME_LABELS, SOURCE_LABELS, type PullOutcome, type PullSource } from "@/lib/bureau-pulls";
import { BUREAU_LABELS, type BureauCode } from "@/lib/bureaus";
import { createdIn, parseDateRange } from "@/lib/date-range";
import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { afterCursor, PAGE_ORDER, PAGE_TAKE, toPage, type Page } from "@/lib/paging";

export const OUTCOMES = Object.keys(OUTCOME_LABELS) as PullOutcome[];

/** The pull log's filters, as they appear in its address. */
export type PullFilters = { range?: string; from?: string; to?: string; outcome?: string };

/** One credit pull as the log shows it. */
export type PullRow = {
  id: string;
  time: string;
  program: string;
  /** How it was sent, and who ran it: "Eligibility link · by Kushal". */
  via: string;
  bureau: string;
  environment: string;
  outcome: string;
  outcomeLabel: string;
  error: string | null;
  seconds: string;
};

const pick = (v: unknown) => (typeof v === "string" && v.length <= 40 ? v : undefined);

/** The filters the log understands, taken from anything the browser sent. */
export function cleanPullFilters(f: Record<string, unknown>): PullFilters {
  const outcome = pick(f.outcome);
  return { range: pick(f.range), from: pick(f.from), to: pick(f.to), outcome: OUTCOMES.includes(outcome as PullOutcome) ? outcome : undefined };
}

/** Where clause for the organization's pulls matching the filters. */
export function pullWhere(organizationId: string, f: PullFilters) {
  return { organizationId, ...createdIn(parseDateRange(f)), ...(f.outcome && { outcome: f.outcome }) };
}

/** A page of the organization's pulls after `cursor` (the first page without one). */
export async function pullPage(organizationId: string, filters: PullFilters, cursor: string | null): Promise<Page<PullRow>> {
  const pulls = await db.bureauPull.findMany({
    where: { AND: [pullWhere(organizationId, filters), afterCursor(cursor)] },
    orderBy: PAGE_ORDER,
    take: PAGE_TAKE,
  });
  const checkerIds = [...new Set(pulls.map((p) => p.checkedById).filter((id): id is string => Boolean(id)))];
  const checkers = new Map(
    (await db.adminUser.findMany({ where: { id: { in: checkerIds } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]),
  );
  return toPage(pulls, (p) => ({
    id: p.id,
    time: formatDateTime(p.createdAt),
    program: p.programName || "—",
    via: `${SOURCE_LABELS[p.source as PullSource] ?? p.source}${p.checkedById ? ` · by ${checkers.get(p.checkedById) ?? "a removed account"}` : ""}`,
    bureau: BUREAU_LABELS[p.bureau as BureauCode] ?? p.bureau,
    environment: environmentLabel(p.bureau, p.environment),
    outcome: p.outcome,
    outcomeLabel: OUTCOME_LABELS[p.outcome as PullOutcome] ?? p.outcome,
    error: p.errorCode ? errorLabel(p.errorCode) : null,
    seconds: `${(p.latencyMs / 1000).toFixed(1)}s`,
  }));
}
