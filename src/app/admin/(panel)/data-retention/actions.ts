"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { countExpiredApplicants, setRetention } from "@/lib/retention";
import { RETENTION_RANGE_ERROR, retentionSaved, validRetentionDays, type RetentionResult } from "@/lib/retention-options";

/** How many of this organization's applicant records a limit of `days` would delete now. */
export async function previewRetention(days: number): Promise<number> {
  const { organizationId } = await requireAdmin();
  const valid = validRetentionDays(days);
  return valid ? countExpiredApplicants(organizationId, valid) : 0;
}

/** Sets how many days this organization keeps applicant details (null: keep them). */
export async function saveRetention(days: number | null): Promise<RetentionResult> {
  const admin = await requireAdmin();
  if (days !== null && !validRetentionDays(days)) return { error: RETENTION_RANGE_ERROR };
  const deleted = await setRetention(admin.organizationId, days, admin.email);
  revalidatePath("/admin", "layout");
  revalidatePath("/superadmin", "layout");
  return { ok: retentionSaved(days, deleted) };
}
