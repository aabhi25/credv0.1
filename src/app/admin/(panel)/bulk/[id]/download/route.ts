import Papa from "papaparse";
import { getAdminContext } from "@/lib/auth";
import type { UploadRow } from "@/lib/bulk/constants";
import { db } from "@/lib/db";
import { parseReasons } from "@/lib/eligibility";
import { decryptJson } from "@/lib/secrets";

const PAGE = 2_000;

// Spreadsheet apps execute cells starting with these characters as formulas.
const safe = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

const RESULT_LABELS: Record<string, string> = { APPROVED: "Eligible", DECLINED: "Not eligible", ERROR: "Failed" };
const STATE_LABELS: Record<string, string> = {
  INVALID: "Couldn't read",
  DUPLICATE: "Duplicate",
  CANCELLED: "Not checked (stopped)",
  PENDING: "Waiting",
  SENDING: "Waiting",
};

function uploaded(input: string | null): Partial<UploadRow> {
  if (!input) return {};
  try {
    return decryptJson<Partial<UploadRow>>(input);
  } catch {
    return {};
  }
}

/** The batch's results (every row), or its rows to fix (unreadable rows with the reason), as CSV. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { admin } = await getAdminContext();
  if (!admin) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  const batch = await db.bulkBatch.findFirst({ where: { id, organizationId: admin.organizationId }, select: { id: true, fileName: true } });
  if (!batch) return new Response("Not found", { status: 404 });
  const fix = new URL(req.url).searchParams.get("kind") === "fix";
  console.info(`User ${admin.id} downloaded the ${fix ? "rows to fix" : "results"} of bulk batch ${batch.id}`);

  const encoder = new TextEncoder();
  let after = 0;
  let header = true;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const rows = await db.bulkRow.findMany({
        where: { batchId: batch.id, rowNo: { gt: after }, ...(fix && { status: "INVALID", input: { not: null } }) },
        orderBy: { rowNo: "asc" },
        take: PAGE,
        include: {
          check: { select: { name: true, mobile: true, panMasked: true, age: true, score: true, dtiPct: true, existingEmi: true, approvedLimit: true, reasons: true, createdAt: true, bureauRef: true } },
        },
      });
      if (rows.length === 0) {
        if (header) controller.enqueue(encoder.encode(fix ? "row,name,mobile,pan,dob,address,pincode,state,income,error\n" : "row\n"));
        controller.close();
        return;
      }
      after = rows[rows.length - 1].rowNo;
      const records = rows.map((r) => {
        if (fix) {
          const u = uploaded(r.input);
          return {
            row: r.rowNo,
            name: safe(u.name),
            mobile: safe(u.mobile),
            pan: safe(u.pan),
            dob: safe(u.dob),
            address: safe(u.address),
            pincode: safe(u.pincode),
            state: safe(u.state),
            income: safe(u.monthlyIncome),
            error: safe(r.note),
          };
        }
        const c = r.check;
        const checked = r.status === "DONE" || r.status === "RECENT";
        const u = c ? {} : uploaded(r.input);
        const reasons = c ? parseReasons(c.reasons).join("; ") : "";
        return {
          row: r.rowNo,
          name: safe(c?.name ?? u.name),
          mobile: safe(c?.mobile ?? u.mobile),
          pan: c?.panMasked ?? "",
          age: c?.age ?? "",
          result: checked ? (RESULT_LABELS[r.result ?? "ERROR"] ?? r.result) : (STATE_LABELS[r.status] ?? r.status),
          earlier_result: r.status === "RECENT" ? "yes" : "",
          score: c?.score ?? "",
          approved_limit: c?.approvedLimit ?? "",
          foir_pct: c?.dtiPct ?? "",
          existing_emi: c?.existingEmi ?? "",
          reasons: safe(reasons),
          note: safe(r.note && r.note !== reasons ? r.note : checked && !c ? "Details deleted under the data retention limit" : ""),
          checked_at: c?.createdAt.toISOString() ?? "",
          bureau_ref: safe(c?.bureauRef),
        };
      });
      controller.enqueue(encoder.encode(Papa.unparse(records, { header }) + "\r\n"));
      header = false;
    },
  });

  const base = batch.fileName.replace(/\.csv$/i, "").replace(/[^\w.-]+/g, "-").slice(0, 80) || "bulk";
  return new Response(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${base}-${fix ? "rows-to-fix" : "results"}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
