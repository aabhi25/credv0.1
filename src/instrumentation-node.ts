// Server start-up work, loaded only in the Node.js runtime (see instrumentation.ts).

export async function startServer() {
  const { db } = await import("./lib/db");
  // Write-ahead logging lets pages read while bulk checks write. It's stored in the database file.
  await db.$queryRawUnsafe("PRAGMA journal_mode = WAL").catch((err) => console.error("[db] Couldn't turn on WAL", err));
  const { moveLegacyPrograms } = await import("./lib/employees");
  await moveLegacyPrograms().catch((err) => console.error("[employees] Moving employee programs failed", err));
  const { fillPastPullLimits } = await import("./lib/check-insights");
  await fillPastPullLimits().catch((err) => console.error("[pulls] Adding approved limits to earlier pulls failed", err));
  const { moveLegacyRetention, startRetentionJob } = await import("./lib/retention");
  await moveLegacyRetention().catch((err) => console.error("[retention] Moving the 7-day switch failed", err));
  startRetentionJob();
  const { startBulkRunner } = await import("./lib/bulk/runner");
  await startBulkRunner().catch((err) => console.error("[bulk] Starting bulk checks failed", err));
}
