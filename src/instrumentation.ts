/** Runs once when the server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { moveLegacyPrograms } = await import("./lib/employees");
  await moveLegacyPrograms().catch((err) => console.error("[employees] Moving employee programs failed", err));
  const { moveLegacyRetention, startRetentionJob } = await import("./lib/retention");
  await moveLegacyRetention().catch((err) => console.error("[retention] Moving the 7-day switch failed", err));
  startRetentionJob();
}
