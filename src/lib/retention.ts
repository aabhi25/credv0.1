import { db, withSecureDelete } from "./db";

/** Organizations with auto-delete on keep applicant details for at most this many days. */
export const RETENTION_DAYS = 7;

const DAY_MS = 24 * 60 * 60_000;
const RUN_EVERY_MS = 15 * 60_000;
// Deleted an hour early, so no applicant outlives 7 days even if a run is late.
const MARGIN_MS = 60 * 60_000;

/** Checks made before this time are due for deletion. */
export function retentionCutoff(now = new Date()): Date {
  return new Date(now.getTime() - RETENTION_DAYS * DAY_MS + MARGIN_MS);
}

function expiredWhere(organizationIds: string[], now: Date) {
  return { program: { organizationId: { in: organizationIds } }, createdAt: { lt: retentionCutoff(now) } };
}

/** How many applicant records the next run would delete for one organization. */
export function countExpiredApplicants(organizationId: string, now = new Date()) {
  return db.eligibilityCheck.count({ where: expiredWhere([organizationId], now) });
}

/**
 * Deletes applicant records past the retention period for every organization with auto-delete on
 * (or just the one given), overwriting them in the database file. Backups are cleaned by deploy/backup.sh.
 */
export async function deleteExpiredApplicants(now = new Date(), organizationId?: string): Promise<number> {
  const orgs = await db.organization.findMany({
    where: { autoDeleteApplicants: true, ...(organizationId && { id: organizationId }) },
    select: { id: true },
  });
  if (orgs.length === 0) return 0;
  const { count } = await withSecureDelete((tx) =>
    tx.eligibilityCheck.deleteMany({ where: expiredWhere(orgs.map((o) => o.id), now) }),
  );
  if (count) console.log(`[retention] Deleted ${count} applicant record(s) older than ${RETENTION_DAYS} days`);
  return count;
}

const started = globalThis as unknown as { credcapRetentionJob?: boolean };

/** Runs the deletion now and every 15 minutes while the server is up. */
export function startRetentionJob() {
  if (started.credcapRetentionJob) return;
  started.credcapRetentionJob = true;
  const run = () => deleteExpiredApplicants().catch((err) => console.error("[retention] Deleting old applicants failed", err));
  void run();
  setInterval(run, RUN_EVERY_MS).unref();
}
