import { applicantWhere, type ApplicantFilters } from "@/lib/applicant-filters";
import { BUREAU_LABELS, type BureauCode } from "@/lib/bureaus/types";
import { db } from "@/lib/db";
import { parseReasons } from "@/lib/eligibility";
import { formatDate, formatTime } from "@/lib/format";
import { afterCursor, PAGE_ORDER, PAGE_TAKE, toPage, type Page } from "@/lib/paging";

/** One applicant as the Applicants list shows it. */
export type ApplicantRow = {
  id: string;
  name: string;
  panMasked: string;
  age: number;
  mobile: string;
  program: string;
  /** Bureau, and who ran it: "Equifax · by Kushal". */
  via: string;
  score: number | null;
  dtiPct: number | null;
  status: string;
  reasons: string[];
  approvedLimit: number;
  date: string;
  time: string;
};

/** The filters the list understands, taken from anything the browser sent. */
export function cleanFilters(f: Record<string, unknown>): ApplicantFilters {
  const pick = (v: unknown) => (typeof v === "string" && v.length <= 100 ? v : undefined);
  return { program: pick(f.program), status: pick(f.status), q: pick(f.q), by: pick(f.by) };
}

/** A page of the organization's applicants after `cursor` (the first page without one). */
export async function applicantPage(organizationId: string, filters: ApplicantFilters, cursor: string | null): Promise<Page<ApplicantRow>> {
  const checks = await db.eligibilityCheck.findMany({
    where: { AND: [applicantWhere(organizationId, filters), afterCursor(cursor)] },
    orderBy: PAGE_ORDER,
    take: PAGE_TAKE,
    include: { program: { select: { name: true } }, checkedBy: { select: { name: true } } },
  });
  return toPage(checks, (c) => ({
    id: c.id,
    name: c.name,
    panMasked: c.panMasked,
    age: c.age,
    mobile: c.mobile,
    program: c.program.name,
    via: `${BUREAU_LABELS[c.bureau as BureauCode] ?? c.bureau} · ${c.source === "BULK" ? `Bulk${c.checkedBy ? ` by ${c.checkedBy.name}` : ""}` : c.checkedBy ? `by ${c.checkedBy.name}` : "Link"}`,
    score: c.score,
    dtiPct: c.dtiPct,
    status: c.status,
    reasons: parseReasons(c.reasons),
    approvedLimit: c.approvedLimit,
    date: formatDate(c.createdAt),
    time: formatTime(c.createdAt),
  }));
}
