"use server";

import { requireEmployee } from "@/lib/auth";
import type { Page } from "@/lib/paging";
import { myCheckPage, type MyCheckRow } from "./rows";

/** The employee's next checks as My checks scrolls. */
export async function moreMyChecks(cursor: string): Promise<Page<MyCheckRow>> {
  const user = await requireEmployee();
  if (user.mustChangePassword) return { rows: [], next: null };
  return myCheckPage(user, cursor);
}
