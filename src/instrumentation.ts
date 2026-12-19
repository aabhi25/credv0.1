/** Runs once when the server starts. */
export async function register() {
  // Written this way so the edge build drops the import: start-up code needs Node.js (crypto, the database).
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    const { startServer } = await import("./instrumentation-node");
    await startServer();
  }
}
