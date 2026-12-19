"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { addRows, createBatch, finishUpload, startBatch, stopBatch } from "@/lib/bulk/batches";
import { DEFAULT_PARALLEL, PARALLEL_OPTIONS, UPLOAD_CHUNK_ROWS } from "@/lib/bulk/constants";
import { interruptBatch, nudgeBulkRunner } from "@/lib/bulk/runner";
import { db, withSecureDelete } from "@/lib/db";
import { programAvailability } from "@/lib/eligibility";
import type { Page } from "@/lib/paging";
import { batchRowPage, rowFilter, type BatchRowView } from "./rows";

type Result = { error?: string };

// Long values are cut, not blanked, so the row still gets the right "too long" message.
const field = z.unknown().transform((v) => (typeof v === "string" || typeof v === "number" ? String(v).slice(0, 300) : ""));
const uploadRowSchema = z.object({
  name: field,
  mobile: field,
  pan: field,
  dob: field,
  address: field,
  state: field,
  pincode: field,
  monthlyIncome: field,
});
const chunkSchema = z.array(uploadRowSchema).min(1).max(UPLOAD_CHUNK_ROWS);

/** The batch, if it belongs to the signed-in admin's organization. */
async function ownBatch(batchId: string) {
  const admin = await requireAdmin();
  if (typeof batchId !== "string" || batchId.length > 40) return { admin, batch: null };
  const batch = await db.bulkBatch.findFirst({ where: { id: batchId, organizationId: admin.organizationId }, include: { program: true } });
  return { admin, batch };
}

export async function createBulkUpload(programId: string, fileName: string, total: number): Promise<Result & { id?: string }> {
  const admin = await requireAdmin();
  const program = await db.program.findFirst({ where: { id: String(programId), organizationId: admin.organizationId } });
  if (!program) return { error: "Choose a program" };
  try {
    const { id } = await createBatch(admin.organizationId, program.id, admin.id, String(fileName), Number(total));
    return { id };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Couldn't start the upload" };
  }
}

export async function uploadBulkRows(batchId: string, firstRowNo: number, rows: unknown): Promise<Result> {
  const { batch } = await ownBatch(batchId);
  if (!batch || batch.status !== "UPLOADING") return { error: "This upload can't take more rows" };
  const parsed = chunkSchema.safeParse(rows);
  if (!parsed.success) return { error: "Those rows couldn't be read" };
  try {
    await addRows(batch, Number(firstRowNo), parsed.data);
    return {};
  } catch (err) {
    console.error("[bulk] Adding rows failed", err);
    return { error: err instanceof Error ? err.message : "Couldn't save those rows" };
  }
}

export async function finishBulkUpload(batchId: string): Promise<Result> {
  const { batch } = await ownBatch(batchId);
  if (!batch || batch.status !== "UPLOADING") return { error: "Upload not found" };
  return (await finishUpload(batch.id, batch.total)) ? {} : { error: "Some rows didn't arrive. Upload the file again." };
}

export async function startBulk(batchId: string, reuseRecent: boolean, consent: boolean): Promise<Result> {
  const { admin, batch } = await ownBatch(batchId);
  if (!batch || batch.status !== "READY") return { error: "This upload can't be started" };
  if (consent !== true) return { error: "Confirm you have every applicant's consent first" };
  const availability = await programAvailability(batch.program);
  if (!availability.ok) return { error: `Can't run checks: ${availability.reason}.` };
  await startBatch(batch.id, reuseRecent === true, batch.parallel || DEFAULT_PARALLEL);
  console.info(`Admin ${admin.id} started bulk batch ${batch.id} (${batch.total} rows) and confirmed applicant consent`);
  nudgeBulkRunner();
  revalidatePath("/admin/bulk", "layout");
  return {};
}

export async function pauseBulk(batchId: string): Promise<Result> {
  const { batch } = await ownBatch(batchId);
  if (!batch || batch.status !== "RUNNING") return { error: "This batch isn't running" };
  await db.bulkBatch.update({ where: { id: batch.id }, data: { status: "PAUSED", pauseReason: null } });
  interruptBatch(batch.id);
  revalidatePath("/admin/bulk", "layout");
  return {};
}

export async function resumeBulk(batchId: string): Promise<Result> {
  const { batch } = await ownBatch(batchId);
  if (!batch || batch.status !== "PAUSED") return { error: "This batch isn't paused" };
  const availability = await programAvailability(batch.program);
  if (!availability.ok) return { error: `Can't run checks: ${availability.reason}.` };
  await db.bulkBatch.update({ where: { id: batch.id }, data: { status: "RUNNING", pauseReason: null } });
  nudgeBulkRunner();
  revalidatePath("/admin/bulk", "layout");
  return {};
}

export async function stopBulk(batchId: string): Promise<Result> {
  const { batch } = await ownBatch(batchId);
  if (!batch || !["RUNNING", "PAUSED"].includes(batch.status)) return { error: "This batch can't be stopped" };
  interruptBatch(batch.id);
  await stopBatch(batch.id);
  revalidatePath("/admin/bulk", "layout");
  return {};
}

/** Deletes an upload that was never started. */
export async function discardBulk(batchId: string): Promise<Result> {
  const { batch } = await ownBatch(batchId);
  if (!batch || !["UPLOADING", "READY"].includes(batch.status)) return { error: "Only an upload that hasn't started can be discarded" };
  await withSecureDelete((tx) => tx.bulkBatch.delete({ where: { id: batch.id } }));
  revalidatePath("/admin/bulk", "layout");
  return {};
}

/** Superadmins only: how many checks go to the bureau at a time, as the bureau allows. */
export async function setBulkSpeed(batchId: string, parallel: number): Promise<Result> {
  const { admin, batch } = await ownBatch(batchId);
  if (!admin.viewingAsSuperadmin) return { error: "Only the platform team can change the speed" };
  if (!batch || ["DONE", "STOPPED"].includes(batch.status)) return { error: "This batch has finished" };
  if (!(PARALLEL_OPTIONS as readonly number[]).includes(parallel)) return { error: "Choose a listed speed" };
  await db.bulkBatch.update({ where: { id: batch.id }, data: { parallel } });
  revalidatePath("/admin/bulk", "layout");
  return {};
}

export async function moreBatchRows(batchId: string, filter: string, cursor: string): Promise<Page<BatchRowView>> {
  const { batch } = await ownBatch(batchId);
  if (!batch) return { rows: [], next: null };
  return batchRowPage(batch.id, rowFilter(filter), cursor);
}
