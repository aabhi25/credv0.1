"use client";

import { useCallback } from "react";
import { LoadMore, useInfiniteRows } from "@/components/InfiniteRows";
import type { Page } from "@/lib/paging";
import { morePulls } from "./actions";
import type { PullFilters, PullRow } from "./rows";

const OUTCOME_STYLES: Record<string, string> = {
  REPORT: "bg-emerald-50 text-emerald-700",
  NO_RECORD: "bg-slate-100 text-slate-700",
  ERROR: "bg-rose-50 text-rose-700",
};

export function PullTable({ first, filters }: { first: Page<PullRow>; filters: PullFilters }) {
  const load = useCallback((cursor: string) => morePulls(filters, cursor), [filters]);
  const { rows, hasMore, state, more } = useInfiniteRows(first, load);
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Time</th>
              <th className="px-4 py-2.5 font-medium">Program</th>
              <th className="px-4 py-2.5 font-medium">Bureau</th>
              <th className="px-4 py-2.5 font-medium">Result</th>
              <th className="px-4 py-2.5 text-right font-medium">Response</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-2.5 text-xs text-slate-600">{p.time}</td>
                <td className="px-4 py-2.5">
                  <div className="text-slate-800">{p.program}</div>
                  <div className="text-xs text-slate-500">{p.via}</div>
                </td>
                <td className="px-4 py-2.5">
                  <div className="text-slate-800">{p.bureau}</div>
                  <div className="text-xs text-slate-500">{p.environment}</div>
                </td>
                <td className="px-4 py-2.5">
                  <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ${OUTCOME_STYLES[p.outcome] ?? "bg-slate-100 text-slate-700"}`}>
                    {p.outcomeLabel}
                  </span>
                  {p.error && <div className="mt-0.5 text-xs text-slate-500">{p.error}</div>}
                </td>
                <td className="px-4 py-2.5 text-right text-xs tabular-nums text-slate-500">{p.seconds}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                  No pulls in this period.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <LoadMore hasMore={hasMore} state={state} onMore={more} label="pulls" />
    </>
  );
}
