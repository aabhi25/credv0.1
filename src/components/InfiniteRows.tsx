"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import type { Page } from "@/lib/paging";

type LoadState = "idle" | "loading" | "error";

/** Rows shown so far, and loading the next page after the last one. */
export function useInfiniteRows<T extends { id: string }>(first: Page<T>, load: (cursor: string) => Promise<Page<T>>) {
  const [rows, setRows] = useState(first.rows);
  const [next, setNext] = useState(first.next);
  const [state, setState] = useState<LoadState>("idle");
  const busy = useRef(false);

  const more = useCallback(async () => {
    if (!next || busy.current) return;
    busy.current = true;
    setState("loading");
    try {
      const page = await load(next);
      setRows((shown) => {
        const seen = new Set(shown.map((r) => r.id));
        return [...shown, ...page.rows.filter((r) => !seen.has(r.id))];
      });
      setNext(page.next);
      setState("idle");
    } catch {
      setState("error");
    } finally {
      busy.current = false;
    }
  }, [next, load]);

  return { rows, setRows, hasMore: next !== null, state, more };
}

/**
 * Sits under a list and loads the next page as it comes into view (a little before, so scrolling
 * rarely waits). A button does the same for keyboards, and to retry after a failure.
 */
export function LoadMore({ hasMore, state, onMore, label = "rows" }: { hasMore: boolean; state: LoadState; onMore: () => void; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !hasMore || state !== "idle") return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onMore(), { rootMargin: "400px 0px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, state, onMore]);

  if (!hasMore) return null;
  return (
    <div ref={ref} className="flex justify-center border-t border-slate-100 px-4 py-3 text-sm">
      {state === "loading" ? (
        <span className="inline-flex items-center gap-2 text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading more {label}…
        </span>
      ) : state === "error" ? (
        <button type="button" onClick={onMore} className="font-medium text-rose-700 hover:text-rose-800">
          Couldn&apos;t load more {label}. Try again
        </button>
      ) : (
        <button type="button" onClick={onMore} className="font-medium text-navy-700 hover:text-navy-900">
          Load more {label}
        </button>
      )}
    </div>
  );
}
