"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { ChevronRight } from "lucide-react";
import { LoadMore, useInfiniteRows } from "@/components/InfiniteRows";
import { StatusBadge } from "@/components/ui";
import { formatInr } from "@/lib/format";
import type { Page } from "@/lib/paging";
import { moreBatchRows } from "../actions";
import type { BatchRowView } from "../rows";

const STATE_LABELS: Record<string, { label: string; className: string }> = {
  INVALID: { label: "Couldn't read", className: "bg-amber-50 text-amber-800" },
  DUPLICATE: { label: "Duplicate", className: "bg-slate-100 text-slate-700" },
  CANCELLED: { label: "Not checked", className: "bg-slate-100 text-slate-700" },
};

export function BatchRows({ batchId, filter, first }: { batchId: string; filter: string; first: Page<BatchRowView> }) {
  const router = useRouter();
  const load = useCallback((cursor: string) => moreBatchRows(batchId, filter, cursor), [batchId, filter]);
  const { rows, hasMore, state, more } = useInfiniteRows(first, load);

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
            <tr>
              <th className="w-16 px-4 py-2.5 font-medium">Row</th>
              <th className="px-4 py-2.5 font-medium">Applicant</th>
              <th className="px-4 py-2.5 font-medium">Result</th>
              <th className="px-4 py-2.5 text-right font-medium">Score</th>
              <th className="px-4 py-2.5 text-right font-medium">Limit</th>
              <th className="px-4 py-2.5 font-medium">Details</th>
              <th className="w-8" aria-hidden />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => {
              const href = r.checkId ? `/admin/applicants/${r.checkId}` : null;
              const other = STATE_LABELS[r.state];
              return (
                <tr
                  key={r.id}
                  onClick={(e) => {
                    if (!href || window.getSelection()?.toString()) return;
                    if (e.metaKey || e.ctrlKey) window.open(href, "_blank", "noopener");
                    else router.push(href);
                  }}
                  className={`group ${href ? "cursor-pointer hover:bg-navy-50/50" : ""}`}
                >
                  <td className="px-4 py-2.5 text-xs tabular-nums text-slate-400">{r.rowNo}</td>
                  <td className="px-4 py-2.5">
                    <div className={`font-medium ${href ? "text-navy-900 group-hover:underline" : "text-slate-700"}`}>{r.name || "—"}</div>
                    {r.mobile && <div className="text-xs tabular-nums text-slate-500">{r.mobile}</div>}
                  </td>
                  <td className="px-4 py-2.5">
                    {other ? (
                      <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${other.className}`}>{other.label}</span>
                    ) : (
                      <StatusBadge status={r.state} />
                    )}
                    {r.reused && <span className="ml-1.5 rounded bg-slate-100 px-1.5 py-px text-[11px] font-medium text-slate-600">Earlier result</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.score ?? "—"}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{r.approvedLimit ? formatInr(r.approvedLimit) : "—"}</td>
                  <td className="max-w-md truncate px-4 py-2.5 text-xs text-slate-500" title={r.detail}>
                    {r.detail}
                  </td>
                  <td className="py-2.5 pr-3 text-slate-300 group-hover:text-navy-700">{href && <ChevronRight className="h-4 w-4" />}</td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                  No rows here yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <LoadMore hasMore={hasMore} state={state} onMore={more} label="rows" />
    </>
  );
}
