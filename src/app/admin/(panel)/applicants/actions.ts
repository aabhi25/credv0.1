"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { withSecureDelete } from "@/lib/db";
import type { Page } from "@/lib/paging";
import { applicantPage, cleanFilters, type ApplicantRow } from "./rows";

const idsSchema = z.array(z.string().min(1).max(40)).min(1).max(200);

/**
 * Superadmin only, e.g. to clear test checks. Credit pulls stay in the pull log: the bureau has
 * already billed those enquiries, and the log holds no applicant details.
 */
export async function deleteApplicants(ids: string[]): Promise<{ deleted?: number; error?: string }> {
  const admin = await requireAdmin();
  if (!admin.viewingAsSuperadmin) return { error: "Only a superadmin can delete applicants." };
  const parsed = idsSchema.safeParse(ids);
  if (!parsed.success) return { error: "Select between 1 and 200 applicants." };

  const { count } = await withSecureDelete((tx) =>
    tx.eligibilityCheck.deleteMany({
      where: { id: { in: [...new Set(parsed.data)] }, program: { organizationId: admin.organizationId } },
    }),
  );
  console.info(`Superadmin ${admin.id} deleted ${count} applicant check(s) of organization ${admin.organizationId}`);
  revalidatePath("/admin", "layout");
  return { deleted: count };
}

/** The next applicants as the list scrolls, with the same filters as the page. */
export async function moreApplicants(filters: Record<string, unknown>, cursor: string): Promise<Page<ApplicantRow>> {
  const { organizationId } = await requireAdmin();
  return applicantPage(organizationId, cleanFilters(filters), cursor);
}
