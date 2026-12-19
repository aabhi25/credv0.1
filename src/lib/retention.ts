import { db, withSecureDelete } from "./db";
import { daysLabel } from "./retention-options";

const DAY_MS = 24 * 60 * 60_000;
const RUN_EVERY_MS = 15 * 60_000;
// Deleted an hour early, so no applicant outlives the limit even if a run is late.
const MARGIN_MS = 60 * 60_000;

/** Checks made before this time are due for deletion under a limit of `days`. */
export function retentionCutoff(days: number, now = new Date()): Date {
  return new Date(now.getTime() - days * DAY_MS + MARGIN_MS);
}

function expiredWhere(organizationId: string, days: number, now: Date) {
  return { program: { organizationId }, createdAt: { lt: retentionCutoff(days, now) } };
}

/** How many of an organization's applicant records a limit of `days` would delete right now. */
export function countExpiredApplicants(organizationId: string, days: number, now = new Date()) {
  return db.eligibilityCheck.count({ where: expiredWhere(organizationId, days, now) });
}

/**
 * Deletes applicant records past each organization's limit (or just the one given), overwriting
 * them in the database file. Backups are cleaned by deploy/backup.sh.
 */
export async function deleteExpiredApplicants(now = new Date(), organizationId?: string): Promise<number> {
  const orgs = await db.organization.findMany({
    where: { retentionDays: { not: null }, ...(organizationId && { id: organizationId }) },
    select: { id: true, retentionDays: true },
  });
  let total = 0;
  for (const org of orgs) {
    const days = org.retentionDays!;
    const { count } = await withSecureDelete((tx) => tx.eligibilityCheck.deleteMany({ where: expiredWhere(org.id, days, now) }));
    if (count) console.log(`[retention] Deleted ${count} applicant record(s) older than ${daysLabel(days)}`);
    total += count;
  }
  return total;
}

/**
 * Sets how long an organization keeps applicant details (null: keep them) and deletes what is
 * already past the new limit. Returns how many records were deleted.
 */
export async function setRetention(organizationId: string, days: number | null, changedBy: string): Promise<number> {
  await db.organization.update({
    where: { id: organizationId },
    data: { retentionDays: days, retentionChangedAt: new Date(), retentionChangedBy: changedBy, autoDeleteApplicants: false },
  });
  return days === null ? 0 : deleteExpiredApplicants(new Date(), organizationId);
}

/** Turns the old fixed 7-day switch into a number of days. Does nothing once done. */
export async function moveLegacyRetention(): Promise<number> {
  const { count } = await db.organization.updateMany({
    where: { autoDeleteApplicants: true, retentionDays: null },
    data: { retentionDays: 7, autoDeleteApplicants: false },
  });
  if (count) console.log(`[retention] Moved ${count} organization(s) from the 7-day switch to a number of days`);
  return count;
}

const started = globalThis as unknown as { credcapRetentionJob?: boolean };

/** Runs the deletion now and every 15 minutes while the server is up. */
export function startRetentionJob() {
  if (started.credcapRetentionJob) return;
  started.credcapRetentionJob = true;
  const run = async () => {
    await deleteExpiredApplicants().catch((err) => console.error("[retention] Deleting old applicants failed", err));
    const { cleanUpBulk } = await import("./bulk/batches");
    await cleanUpBulk().catch((err) => console.error("[bulk] Cleaning up uploads failed", err));
  };
  void run();
  setInterval(run, RUN_EVERY_MS).unref();
}
