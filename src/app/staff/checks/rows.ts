import { db } from "@/lib/db";
import { formatDateTime } from "@/lib/format";
import { afterCursor, PAGE_ORDER, PAGE_TAKE, toPage, type Page } from "@/lib/paging";

/** One check as an employee's My checks shows it. */
export type MyCheckRow = { id: string; name: string; status: string; detail: string; approvedLimit: number };

/** A page of the checks an employee ran after `cursor` (the first page without one). */
export async function myCheckPage(user: { id: string; organizationId: string | null }, cursor: string | null): Promise<Page<MyCheckRow>> {
  const checks = await db.eligibilityCheck.findMany({
    where: { AND: [{ checkedById: user.id, program: { organizationId: user.organizationId ?? "" } }, afterCursor(cursor)] },
    orderBy: PAGE_ORDER,
    take: PAGE_TAKE,
    select: { id: true, name: true, status: true, score: true, approvedLimit: true, createdAt: true, program: { select: { name: true } } },
  });
  return toPage(checks, (c) => ({
    id: c.id,
    name: c.name,
    status: c.status,
    detail: `${c.program.name}${c.score !== null ? ` · score ${c.score}` : ""} · ${formatDateTime(c.createdAt)}`,
    approvedLimit: c.approvedLimit,
  }));
}
