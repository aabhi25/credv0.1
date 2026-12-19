import type { Program } from "@prisma/client";
import { db, withSecureDelete } from "../db";
import { hashPan } from "../eligibility";
import { encryptJson } from "../secrets";
import { applicantSchemaFor } from "../validation";
import { placeRows } from "./classify";
import { FIX_DAYS, MAX_BULK_ROWS, RECENT_DAYS, summarizeCounts, UNSTARTED_HOURS, UPLOAD_CHUNK_ROWS, type UploadRow } from "./constants";

const DAY_MS = 24 * 60 * 60_000;

const dateLabel = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(d);

/** Counts of a batch's rows. */
export async function batchCounts(batchId: string) {
  const groups = await db.bulkRow.groupBy({ by: ["status", "result"], where: { batchId }, _count: { _all: true } });
  return summarizeCounts(groups.map((g) => ({ status: g.status, result: g.result, count: g._count._all })));
}

/** A new batch, waiting for its rows. */
export function createBatch(organizationId: string, programId: string, createdById: string, fileName: string, total: number) {
  if (!Number.isInteger(total) || total < 1 || total > MAX_BULK_ROWS) throw new Error(`A file can have 1 to ${MAX_BULK_ROWS.toLocaleString("en-IN")} rows`);
  return db.bulkBatch.create({
    data: { organizationId, programId, createdById, fileName: fileName.slice(0, 200) || "upload.csv", total },
    select: { id: true },
  });
}

/**
 * Adds one chunk of the file, starting at line `firstRowNo`. Sending the same chunk again replaces
 * it, so an interrupted upload can carry on. Returns how many rows were added.
 */
export async function addRows(batch: { id: string; total: number; program: Program }, firstRowNo: number, rows: UploadRow[]) {
  if (rows.length === 0 || rows.length > UPLOAD_CHUNK_ROWS) throw new Error("Send 1 to 500 rows at a time");
  const lastRowNo = firstRowNo + rows.length - 1;
  if (!Number.isInteger(firstRowNo) || firstRowNo < 2 || lastRowNo > batch.total + 1) throw new Error("Those rows aren't in the file");

  const schema = applicantSchemaFor(batch.program);
  const parsed = rows.map((row, i) => ({ rowNo: firstRowNo + i, row, result: schema.safeParse(row) }));
  const valid = parsed.flatMap((p) => (p.result.success ? [{ rowNo: p.rowNo, data: p.result.data, panHash: hashPan(p.result.data.pan) }] : []));
  const hashes = [...new Set(valid.map((v) => v.panHash))];

  await db.bulkRow.deleteMany({ where: { batchId: batch.id, rowNo: { gte: firstRowNo, lte: lastRowNo } } });
  const [earlier, recentChecks] = await Promise.all([
    db.bulkRow.findMany({ where: { batchId: batch.id, panHash: { in: hashes } }, select: { panHash: true, rowNo: true } }),
    db.eligibilityCheck.findMany({
      where: { programId: batch.program.id, panHash: { in: hashes }, status: { not: "ERROR" }, createdAt: { gte: new Date(Date.now() - RECENT_DAYS * DAY_MS) } },
      orderBy: { createdAt: "desc" },
      select: { id: true, panHash: true, status: true, createdAt: true },
    }),
  ]);
  const seen = new Map<string, number>();
  for (const e of earlier) if (e.panHash && (seen.get(e.panHash) ?? Infinity) > e.rowNo) seen.set(e.panHash, e.rowNo);
  const recent = new Map<string, (typeof recentChecks)[number]>();
  for (const c of recentChecks) if (!recent.has(c.panHash)) recent.set(c.panHash, c);
  const placements = placeRows(valid, seen, recent);

  const data = parsed.map((p) => {
    if (!p.result.success) {
      const note = [...new Set(p.result.error.issues.map((e) => e.message))].join("; ");
      return { batchId: batch.id, rowNo: p.rowNo, status: "INVALID", note, input: encryptJson(p.row) };
    }
    const index = valid.findIndex((v) => v.rowNo === p.rowNo);
    const place = placements[index];
    const { panHash } = valid[index];
    if (place.status === "DUPLICATE") return { batchId: batch.id, rowNo: p.rowNo, status: "DUPLICATE", panHash, note: `Same PAN as row ${place.firstRow}` };
    if (place.status === "RECENT") {
      return {
        batchId: batch.id, rowNo: p.rowNo, status: "RECENT", panHash, checkId: place.checkId, result: place.result,
        note: `Checked for this program on ${dateLabel(place.checkedAt)}`, input: encryptJson(p.result.data),
      };
    }
    return { batchId: batch.id, rowNo: p.rowNo, status: "PENDING", panHash, input: encryptJson(p.result.data) };
  });
  await db.bulkRow.createMany({ data });
  return data.length;
}

/** The upload is complete when every line of the file has a row. */
export async function finishUpload(batchId: string, total: number) {
  const received = await db.bulkRow.count({ where: { batchId } });
  if (received !== total) return false;
  await db.bulkBatch.update({ where: { id: batchId }, data: { status: "READY" } });
  return true;
}

/** Starts a reviewed batch. Applicant details of reused rows are dropped, as they won't be sent. */
export async function startBatch(batchId: string, reuseRecent: boolean, parallel: number) {
  await db.$transaction([
    reuseRecent
      ? db.bulkRow.updateMany({ where: { batchId, status: "RECENT" }, data: { input: null } })
      : db.bulkRow.updateMany({ where: { batchId, status: "RECENT" }, data: { status: "PENDING", checkId: null, result: null, note: "" } }),
    db.bulkBatch.update({
      where: { id: batchId },
      data: { status: "RUNNING", reuseRecent, parallel, consentAt: new Date(), startedAt: new Date(), pauseReason: null },
    }),
  ]);
}

/** Stops a batch for good: rows not yet sent are never sent, and their details are deleted. */
export async function stopBatch(batchId: string) {
  await withSecureDelete(async (tx) => {
    await tx.bulkRow.updateMany({ where: { batchId, status: { in: ["PENDING", "RECENT"] } }, data: { status: "CANCELLED", input: null, result: null, checkId: null } });
    await tx.bulkRow.updateMany({ where: { batchId, status: { in: ["DUPLICATE"] } }, data: { input: null } });
    await tx.bulkBatch.update({ where: { id: batchId }, data: { status: "STOPPED", finishedAt: new Date() } });
  });
}

/**
 * Housekeeping, run with the data-retention job: deletes uploads never started, and the details of
 * rows to fix once they've been kept FIX_DAYS.
 */
export async function cleanUpBulk(now = new Date()) {
  const unstarted = await withSecureDelete((tx) =>
    tx.bulkBatch.deleteMany({ where: { status: { in: ["UPLOADING", "READY"] }, createdAt: { lt: new Date(now.getTime() - UNSTARTED_HOURS * 60 * 60_000) } } }),
  );
  const fixes = await withSecureDelete((tx) =>
    tx.bulkRow.updateMany({
      where: { status: "INVALID", input: { not: null }, batch: { createdAt: { lt: new Date(now.getTime() - FIX_DAYS * DAY_MS) } } },
      data: { input: null },
    }),
  );
  if (unstarted.count) console.log(`[bulk] Deleted ${unstarted.count} upload(s) that were never started`);
  if (fixes.count) console.log(`[bulk] Deleted the details of ${fixes.count} row(s) to fix, after ${FIX_DAYS} days`);
}
