"use server";

import { requireAdmin } from "@/lib/auth";
import type { Page } from "@/lib/paging";
import { cleanPullFilters, pullPage, type PullRow } from "./rows";

/** The next pulls as the log scrolls, with the same filters as the page. */
export async function morePulls(filters: Record<string, unknown>, cursor: string): Promise<Page<PullRow>> {
  const { organizationId } = await requireAdmin();
  return pullPage(organizationId, cleanPullFilters(filters), cursor);
}
