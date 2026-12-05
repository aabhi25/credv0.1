import { BUREAU_ENVIRONMENTS, BureauError, type BureauCode, type BureauReport } from "./bureaus/types";
import { createdIn, type DateRange } from "./date-range";
import { db } from "./db";

export type PullSource = "LINK" | "BULK" | "TEST";
export type PullOutcome = "REPORT" | "NO_RECORD" | "ERROR";

export const OUTCOME_LABELS: Record<PullOutcome, string> = {
  REPORT: "Report received",
  NO_RECORD: "No credit file",
  ERROR: "Error",
};

export const SOURCE_LABELS: Record<PullSource, string> = { LINK: "Link", BULK: "Bulk upload", TEST: "Platform test" };

/** "production", "uat" or "sandbox" when the address is one of the bureau's known ones, else its host. */
export function environmentOf(bureau: string, endpointUrl: string): string {
  let host = "";
  try {
    host = new URL(endpointUrl).host;
  } catch {
    return "";
  }
  const known = BUREAU_ENVIRONMENTS[bureau as BureauCode]?.find((e) => new URL(e.urls.endpointUrl).host === host);
  return known?.key ?? host;
}

export function environmentLabel(bureau: string, environment: string): string {
  return BUREAU_ENVIRONMENTS[bureau as BureauCode]?.find((e) => e.key === environment)?.label ?? (environment || "Unknown");
}

type PullMeta = {
  organizationId: string;
  bureau: string;
  endpointUrl: string;
  source: PullSource;
  program?: { id: string; name: string };
};

/**
 * Requests a report from the bureau and logs the pull, whatever the outcome. The log never holds
 * applicant details: only who asked, when, and what came back.
 */
export async function loggedPull(meta: PullMeta, fetchReport: () => Promise<BureauReport>): Promise<BureauReport> {
  const started = Date.now();
  let outcome: PullOutcome = "ERROR";
  let errorCode: string | null = null;
  try {
    const report = await fetchReport();
    outcome = report.hit ? "REPORT" : "NO_RECORD";
    return report;
  } catch (err) {
    errorCode = ((err instanceof BureauError && err.code) || "UNKNOWN").slice(0, 60);
    throw err;
  } finally {
    await db.bureauPull
      .create({
        data: {
          organizationId: meta.organizationId,
          bureau: meta.bureau,
          environment: environmentOf(meta.bureau, meta.endpointUrl),
          source: meta.source,
          programId: meta.program?.id ?? null,
          programName: meta.program?.name ?? "",
          outcome,
          errorCode,
          latencyMs: Date.now() - started,
        },
      })
      .catch((err) => console.error("[pulls] Couldn't log a bureau pull", err));
  }
}

export type PullTotals = { total: number; REPORT: number; NO_RECORD: number; ERROR: number; testEnvironment: number };

/** Pull counts by outcome for one organization (or all, for superadmins) in a date range. */
export async function pullTotals(organizationId: string | null, range: DateRange): Promise<PullTotals> {
  const where = { ...(organizationId && { organizationId }), ...createdIn(range) };
  const [byOutcome, notProduction] = await Promise.all([
    db.bureauPull.groupBy({ by: ["outcome"], where, _count: true }),
    db.bureauPull.count({ where: { ...where, environment: { not: "production" } } }),
  ]);
  const count = (o: PullOutcome) => byOutcome.find((r) => r.outcome === o)?._count ?? 0;
  const totals = { REPORT: count("REPORT"), NO_RECORD: count("NO_RECORD"), ERROR: count("ERROR") };
  return { total: totals.REPORT + totals.NO_RECORD + totals.ERROR, ...totals, testEnvironment: notProduction };
}

export type DayCount = { day: string; total: number; REPORT: number; NO_RECORD: number; ERROR: number };

/** Pulls per Indian calendar day, newest first. Days with no pulls are left out. */
export async function pullsByDay(organizationId: string, range: DateRange): Promise<DayCount[]> {
  // createdAt is stored as milliseconds since 1970; 19800 s is India's offset from UTC.
  const rows = await db.$queryRawUnsafe<{ day: string; outcome: string; n: bigint | number }[]>(
    `SELECT date(createdAt / 1000 + 19800, 'unixepoch') AS day, outcome, COUNT(*) AS n
       FROM BureauPull
      WHERE organizationId = ? AND createdAt >= ? AND createdAt < ?
      GROUP BY day, outcome
      ORDER BY day DESC`,
    organizationId,
    range.from?.getTime() ?? 0,
    range.to?.getTime() ?? Number.MAX_SAFE_INTEGER,
  );
  const days = new Map<string, DayCount>();
  for (const row of rows) {
    const entry = days.get(row.day) ?? { day: row.day, total: 0, REPORT: 0, NO_RECORD: 0, ERROR: 0 };
    const n = Number(row.n);
    entry.total += n;
    if (row.outcome === "REPORT" || row.outcome === "NO_RECORD" || row.outcome === "ERROR") entry[row.outcome] += n;
    days.set(row.day, entry);
  }
  return [...days.values()];
}

/** Short reason for a failed pull, from the stored error code. */
export function errorLabel(code: string | null): string {
  if (!code) return "";
  if (code === "IDENTITY_MISMATCH") return "Details didn't match";
  if (code === "TIMEOUT") return "The bureau didn't reply in time";
  if (code === "NETWORK") return "Couldn't reach the bureau";
  if (code.startsWith("OAUTH")) return "Bureau sign-in failed";
  if (code.startsWith("HTTP_5")) return "Bureau unavailable";
  return code;
}
