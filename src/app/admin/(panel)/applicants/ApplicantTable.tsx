"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, type MouseEvent } from "react";
import { ChevronRight } from "lucide-react";
import { LoadMore, useInfiniteRows } from "@/components/InfiniteRows";
import { StatusBadge } from "@/components/ui";
import { formatInr } from "@/lib/format";
import type { Page } from "@/lib/paging";
import { moreApplicants } from "./actions";
import { SelectAllBox, SelectBox, useOptionalSelection } from "./ApplicantSelection";
import type { ApplicantRow } from "./rows";

const INTERACTIVE = "a, button, input, label, select, textarea";

/** Opens a row's report on a click anywhere in it, except on its own links and boxes or while selecting text. */
function useRowLink() {
  const router = useRouter();
  return (e: MouseEvent, href: string) => {
    if ((e.target as HTMLElement).closest(INTERACTIVE)) return;
    if (window.getSelection()?.toString()) return;
    if (e.metaKey || e.ctrlKey || e.button === 1) window.open(href, "_blank", "noopener");
    else router.push(href);
  };
}

function Reasons({ reasons }: { reasons: string[] }) {
  if (reasons.length === 0) return null;
  return (
    <div className="mt-1 flex max-w-64 items-center gap-1.5 text-xs text-slate-500" title={reasons.join("\n")}>
      <span className="truncate">{reasons[0]}</span>
      {reasons.length > 1 && (
        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-px text-[11px] font-medium text-slate-600">+{reasons.length - 1} more</span>
      )}
    </div>
  );
}

export function ApplicantTable({ first, filters }: { first: Page<ApplicantRow>; filters: Record<string, string | undefined> }) {
  const selection = useOptionalSelection();
  const canDelete = selection !== null;
  const open = useRowLink();
  const load = useCallback((cursor: string) => moreApplicants(filters, cursor), [filters]);
  const { rows, hasMore, state, more } = useInfiniteRows(first, load);

  const deleted = selection?.deleted;
  const shown = useMemo(() => (deleted?.size ? rows.filter((r) => !deleted.has(r.id)) : rows), [rows, deleted]);
  const setShownIds = selection?.setShownIds;
  useEffect(() => setShownIds?.(shown.map((r) => r.id)), [shown, setShownIds]);

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full whitespace-nowrap text-sm">
          <thead className="border-b border-slate-100 text-left text-xs text-slate-500">
            <tr>
              {canDelete && (
                <th className="w-8 py-2.5 pl-4">
                  <SelectAllBox />
                </th>
              )}
              <th className="px-4 py-2.5 font-medium">Applicant</th>
              <th className="px-4 py-2.5 font-medium">Mobile</th>
              <th className="px-4 py-2.5 font-medium">Program</th>
              <th className="px-4 py-2.5 text-right font-medium">Score</th>
              <th className="px-4 py-2.5 text-right font-medium">FOIR</th>
              <th className="px-4 py-2.5 font-medium">Result</th>
              <th className="px-4 py-2.5 text-right font-medium">Limit</th>
              <th className="px-4 py-2.5 font-medium">Checked</th>
              <th className="w-8" aria-hidden />
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((r) => {
              const href = `/admin/applicants/${r.id}`;
              return (
                <tr
                  key={r.id}
                  onClick={(e) => open(e, href)}
                  onAuxClick={(e) => open(e, href)}
                  className="group cursor-pointer align-top hover:bg-navy-50/50"
                >
                  {canDelete && (
                    <td className="p-0">
                      <label className="flex cursor-pointer py-3 pl-4 pr-1">
                        <SelectBox id={r.id} name={r.name} />
                      </label>
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <Link href={href} className="font-medium text-navy-900 underline-offset-2 group-hover:underline">
                      {r.name}
                    </Link>
                    <div className="font-mono text-xs text-slate-500">
                      {r.panMasked} · age {r.age}
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums text-slate-700">{r.mobile}</td>
                  <td className="px-4 py-3">
                    <div className="text-slate-800">{r.program}</div>
                    <div className="text-xs text-slate-500">{r.via}</div>
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.score ?? "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.dtiPct != null ? `${r.dtiPct}%` : "—"}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={r.status} />
                    <Reasons reasons={r.reasons} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.approvedLimit ? formatInr(r.approvedLimit) : "—"}</td>
                  <td className="px-4 py-3 text-xs text-slate-500">
                    <div className="text-slate-700">{r.date}</div>
                    <div>{r.time}</div>
                  </td>
                  <td className="py-3 pr-3 text-slate-300 group-hover:text-navy-700">
                    <ChevronRight className="h-4 w-4" />
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr>
                <td colSpan={canDelete ? 10 : 9} className="px-4 py-12 text-center text-slate-500">
                  No applicants match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <LoadMore hasMore={hasMore} state={state} onMore={more} label="applicants" />
    </>
  );
}
