import { istDay, RANGE_PRESETS, type DateRange } from "@/lib/date-range";

const dateInput =
  "w-36 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-navy-700 focus:outline-none focus:ring-2 focus:ring-navy-100";

/**
 * Preset chips plus a From–To picker. Plain links and a GET form, so it works without JavaScript.
 * `keep` holds other query parameters to carry along; `anchor` scrolls back to the section.
 */
export function DateRangeFilter({
  range,
  keep = {},
  anchor = "",
}: {
  range: DateRange;
  keep?: Record<string, string | undefined>;
  anchor?: string;
}) {
  const kept = Object.entries(keep).filter((entry): entry is [string, string] => Boolean(entry[1]));
  const href = (key: string) => `?${new URLSearchParams([...kept, ["range", key]])}${anchor && `#${anchor}`}`;
  const today = istDay(new Date());

  return (
    <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
      <div className="flex flex-wrap gap-1.5">
        {RANGE_PRESETS.map((p) => (
          <a
            key={p.key}
            href={href(p.key)}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              range.key === p.key ? "bg-navy-900 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {p.label}
          </a>
        ))}
      </div>
      <form action={anchor ? `#${anchor}` : undefined} className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        {kept.map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <input
          type="date"
          name="from"
          aria-label="From"
          max={today}
          defaultValue={range.fromDay}
          className={dateInput}
        />
        <span>to</span>
        <input type="date" name="to" aria-label="To" max={today} defaultValue={range.toDay} className={dateInput} />
        <button className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-800 hover:bg-slate-50">Apply</button>
      </form>
    </div>
  );
}
