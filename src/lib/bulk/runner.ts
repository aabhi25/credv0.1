import type { Program } from "@prisma/client";
import { db } from "../db";
import { programAvailability, runEligibilityCheck } from "../eligibility";
import { decryptJson } from "../secrets";
import type { ApplicantInput } from "../validation";
import { ERROR_STREAK_LIMIT } from "./constants";

// Runs bulk batches in the background, inside the app's own process, so they carry on with the tab
// closed. Each organization's oldest running batch goes first; batches of different organizations
// run side by side. Rows are taken in file order and marked SENDING just before their bureau call.

const TICK_MS = 3_000;
/** Identity mismatches are about one person's details, not the connection, so don't count towards a pause. */
const PERSONAL_ERRORS = /couldn't match|didn't match|mismatch/i;

type RunnerState = { timer?: NodeJS.Timeout; running: Set<string>; stopRequested: Set<string> };
const state = ((globalThis as { bulkRunner?: RunnerState }).bulkRunner ??= { running: new Set(), stopRequested: new Set() });

const interrupted = () => ({
  status: "DONE",
  checkedAt: new Date(),
  result: "ERROR",
  input: null,
  note: "Interrupted before the bureau answered. Not sent again, in case the bureau already counted it; check this person on their own if needed.",
});

/** Starts the runner when the server starts. Rows caught mid-call by a restart are marked failed, not sent again. */
export async function startBulkRunner() {
  if (state.timer) return;
  const { count } = await db.bulkRow.updateMany({ where: { status: "SENDING" }, data: interrupted() });
  if (count) console.log(`[bulk] Marked ${count} row(s) interrupted by a restart as failed`);
  state.timer = setInterval(() => void tick(), TICK_MS);
  state.timer.unref();
  void tick();
}

/** Asks running workers of a batch to stop taking rows (pause or stop). */
export function interruptBatch(batchId: string) {
  state.stopRequested.add(batchId);
}

/** Looks for running batches straight away, e.g. after one is started or resumed. */
export function nudgeBulkRunner() {
  void tick();
}

async function tick() {
  try {
    const batches = await db.bulkBatch.findMany({
      where: { status: "RUNNING" },
      orderBy: { startedAt: "asc" },
      select: { id: true, organizationId: true },
    });
    const busyOrgs = new Set<string>();
    for (const b of batches) {
      if (state.running.has(b.id)) busyOrgs.add(b.organizationId);
    }
    for (const b of batches) {
      if (state.running.has(b.id) || busyOrgs.has(b.organizationId)) continue;
      busyOrgs.add(b.organizationId);
      state.running.add(b.id);
      state.stopRequested.delete(b.id);
      runBatch(b.id)
        .catch((err) => console.error(`[bulk] Batch ${b.id} failed`, err))
        .finally(() => state.running.delete(b.id));
    }
  } catch (err) {
    console.error("[bulk] Couldn't look for batches to run", err);
  }
}

async function pause(batchId: string, reason: string) {
  await db.bulkBatch.updateMany({ where: { id: batchId, status: "RUNNING" }, data: { status: "PAUSED", pauseReason: reason } });
  console.log(`[bulk] Paused batch ${batchId}: ${reason}`);
}

/** Works through a batch until it's finished, paused, stopped or its speed changes. */
async function runBatch(batchId: string) {
  const batch = await db.bulkBatch.findUnique({ where: { id: batchId }, include: { program: true } });
  if (!batch || batch.status !== "RUNNING") return;
  // Nothing of this batch is in flight now, so a row still SENDING was cut off by an earlier failure.
  await db.bulkRow.updateMany({ where: { batchId, status: "SENDING" }, data: interrupted() });
  const parallel = Math.max(1, batch.parallel);
  const refillSize = Math.max(10, parallel * 2);

  let queue: { id: string; rowNo: number; input: string | null }[] = [];
  let lastRowNo = 0;
  let exhausted = false;
  let halt = false;
  let errorStreak = 0;
  let lastError = "";
  let refilling: Promise<void> | null = null;
  let program: Program = batch.program;

  // Re-reads the batch before each handful of rows, so pausing, stopping, a speed change or the
  // bureau being switched off takes effect within a few rows.
  const refill = async () => {
    const current = await db.bulkBatch.findUnique({ where: { id: batchId }, select: { status: true, parallel: true, program: true } });
    if (!current || current.status !== "RUNNING" || current.parallel !== parallel) {
      halt = true;
      return;
    }
    program = current.program;
    const availability = await programAvailability(program);
    if (!availability.ok) {
      halt = true;
      await pause(batchId, `${availability.reason}. Resume when it's available again.`);
      return;
    }
    const rows = await db.bulkRow.findMany({
      where: { batchId, status: "PENDING", rowNo: { gt: lastRowNo } },
      orderBy: { rowNo: "asc" },
      take: refillSize,
      select: { id: true, rowNo: true, input: true },
    });
    if (rows.length === 0) exhausted = true;
    else {
      lastRowNo = rows[rows.length - 1].rowNo;
      queue = queue.concat(rows);
    }
  };

  const next = async () => {
    while (queue.length === 0 && !exhausted && !halt) {
      refilling ??= refill().finally(() => (refilling = null));
      await refilling;
    }
    if (halt || state.stopRequested.has(batchId)) return null;
    return queue.shift() ?? null;
  };

  /** Checks one row. Errors here are recorded on the row, so one bad row never stops the batch. */
  const checkRow = async (row: { id: string; input: string | null }) => {
    if (!row.input) {
      await db.bulkRow.update({ where: { id: row.id }, data: { status: "DONE", result: "ERROR", checkedAt: new Date(), note: "The applicant's details were missing" } });
      return;
    }
    const marked = await db.bulkRow.updateMany({ where: { id: row.id, status: "PENDING" }, data: { status: "SENDING" } });
    if (marked.count === 0) return; // stopped meanwhile
    let input: ApplicantInput;
    try {
      input = decryptJson<ApplicantInput>(row.input);
    } catch {
      await db.bulkRow.update({ where: { id: row.id }, data: { status: "DONE", result: "ERROR", checkedAt: new Date(), input: null, note: "The applicant's details couldn't be read" } });
      return;
    }
    const outcome = await runEligibilityCheck(program, input, "BULK", batch.createdById);
    await db.bulkRow.update({
      where: { id: row.id },
      data: {
        status: "DONE",
        result: outcome.status,
        checkId: outcome.id,
        checkedAt: new Date(),
        input: null,
        note: outcome.status === "ERROR" ? (outcome.reasons[0] ?? "") : "",
      },
    });

    if (outcome.status !== "ERROR" || outcome.mismatch || PERSONAL_ERRORS.test(outcome.reasons[0] ?? "")) errorStreak = 0;
    else {
      errorStreak++;
      lastError = (outcome.reasons[0] ?? "Bureau request failed").replace(/\.+$/, "");
      if (errorStreak >= ERROR_STREAK_LIMIT && !halt) {
        halt = true;
        await pause(batchId, `The bureau returned errors for ${ERROR_STREAK_LIMIT} people in a row (latest: ${lastError}). Check the connection, then resume.`);
      }
    }
  };

  const worker = async () => {
    for (let row = await next(); row; row = await next()) {
      try {
        await checkRow(row);
      } catch (err) {
        console.error(`[bulk] Row ${row.rowNo} of batch ${batchId} failed`, err);
        await db.bulkRow.updateMany({ where: { id: row.id, status: { in: ["PENDING", "SENDING"] } }, data: interrupted() }).catch(() => undefined);
      }
    }
  };

  await Promise.all(Array.from({ length: parallel }, worker));
  state.stopRequested.delete(batchId);

  if (exhausted && !halt) {
    const left = await db.bulkRow.count({ where: { batchId, status: { in: ["PENDING", "SENDING"] } } });
    if (left === 0) {
      await db.$transaction([
        db.bulkRow.updateMany({ where: { batchId, status: { in: ["DUPLICATE", "RECENT"] } }, data: { input: null } }),
        db.bulkBatch.updateMany({ where: { id: batchId, status: "RUNNING" }, data: { status: "DONE", finishedAt: new Date() } }),
      ]);
      console.log(`[bulk] Finished batch ${batchId}`);
    }
  }
}
