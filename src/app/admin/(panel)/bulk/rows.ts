import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { parseReasons } from "@/lib/eligibility";
import { decryptJson } from "@/lib/secrets";
import { PAGE_SIZE, type Page } from "@/lib/paging";
import type { UploadRow } from "@/lib/bulk/constants";

/** Filters of a batch's rows, as in its address. */
export const ROW_FILTERS = {
  all: "All",
  eligible: "Eligible",
  declined: "Not eligible",
  failed: "Failed",
  invalid: "Couldn't read",
  skipped: "Skipped",
} as const;
export type RowFilter = keyof typeof ROW_FILTERS;

export function rowFilter(value: unknown): RowFilter {
  return typeof value === "string" && value in ROW_FILTERS ? (value as RowFilter) : "all";
}

/** Rows a filter shows. Rows still waiting are left out: the progress bar counts them. */
export function rowWhere(batchId: string, filter: RowFilter): Prisma.BulkRowWhereInput {
  const finished = { batchId, status: { notIn: ["PENDING", "SENDING"] } };
  switch (filter) {
    case "eligible":
      return { ...finished, result: "APPROVED" };
    case "declined":
      return { ...finished, result: "DECLINED" };
    case "failed":
      return { ...finished, result: "ERROR" };
    case "invalid":
      return { batchId, status: "INVALID" };
    case "skipped":
      return { batchId, status: { in: ["DUPLICATE", "CANCELLED"] } };
    default:
      return finished;
  }
}

/** One row of a batch as its page shows it. */
export type BatchRowView = {
  id: string;
  rowNo: number;
  name: string;
  mobile: string;
  /** APPROVED, DECLINED or ERROR, or the row's own state when it wasn't checked. */
  state: string;
  reused: boolean;
  score: number | null;
  approvedLimit: number;
  detail: string;
  /** Opens the applicant's report. */
  checkId: string | null;
};

/** The name in a row's uploaded details, while they're kept. */
export function uploadedName(input: string | null): string {
  if (!input) return "";
  try {
    return String(decryptJson<Partial<UploadRow>>(input).name ?? "").slice(0, 100);
  } catch {
    return "";
  }
}

/** A page of a batch's rows after line `cursor`. */
export async function batchRowPage(batchId: string, filter: RowFilter, cursor: string | null): Promise<Page<BatchRowView>> {
  const after = cursor ? Number(cursor) : 0;
  if (!Number.isInteger(after) || after < 0) throw new Error("Invalid page cursor");
  const rows = await db.bulkRow.findMany({
    where: { ...rowWhere(batchId, filter), rowNo: { gt: after } },
    orderBy: { rowNo: "asc" },
    take: PAGE_SIZE + 1,
    select: {
      id: true,
      rowNo: true,
      status: true,
      result: true,
      note: true,
      input: true,
      check: { select: { id: true, name: true, mobile: true, score: true, approvedLimit: true, reasons: true } },
    },
  });
  const more = rows.length > PAGE_SIZE;
  const shown = more ? rows.slice(0, PAGE_SIZE) : rows;
  return {
    next: more ? String(shown[shown.length - 1].rowNo) : null,
    rows: shown.map((r) => {
      const reasons = r.check ? parseReasons(r.check.reasons) : [];
      const checked = r.status === "DONE" || r.status === "RECENT";
      return {
        id: r.id,
        rowNo: r.rowNo,
        name: r.check?.name ?? (r.status === "INVALID" ? uploadedName(r.input) : ""),
        mobile: r.check?.mobile ?? "",
        state: checked ? (r.result ?? "ERROR") : r.status,
        reused: r.status === "RECENT",
        score: r.check?.score ?? null,
        approvedLimit: r.check?.approvedLimit ?? 0,
        detail: [r.note, ...(r.result === "DECLINED" ? reasons : [])].filter(Boolean).join(" · ") || (checked && !r.check ? "Details deleted under the data retention limit" : ""),
        checkId: r.check?.id ?? null,
      };
    }),
  };
}
