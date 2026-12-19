"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { LoadMore, useInfiniteRows } from "@/components/InfiniteRows";
import { StatusBadge } from "@/components/ui";
import { formatInr } from "@/lib/format";
import type { Page } from "@/lib/paging";
import { moreMyChecks } from "./actions";
import type { MyCheckRow } from "./rows";

export function CheckList({ first }: { first: Page<MyCheckRow> }) {
  const { rows, hasMore, state, more } = useInfiniteRows(first, moreMyChecks);
  return (
    <>
      <ul className="divide-y divide-slate-100">
        {rows.map((c) => (
          <li key={c.id}>
            <Link href={`/staff/checks/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-medium text-navy-900">{c.name}</span>
                  <StatusBadge status={c.status} />
                </div>
                <div className="mt-0.5 text-xs text-slate-500">{c.detail}</div>
              </div>
              {c.approvedLimit > 0 && <span className="shrink-0 text-sm font-medium tabular-nums text-slate-900">{formatInr(c.approvedLimit)}</span>}
              <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
            </Link>
          </li>
        ))}
      </ul>
      <LoadMore hasMore={hasMore} state={state} onMore={more} label="checks" />
    </>
  );
}
