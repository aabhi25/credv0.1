/** Date filters for reports. Days follow Indian time, whatever the server's time zone. */

const IST_OFFSET_MS = (5 * 60 + 30) * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const RANGE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "month", label: "This month" },
  { key: "lastmonth", label: "Last month" },
  { key: "all", label: "All time" },
] as const;

export type RangeKey = (typeof RANGE_PRESETS)[number]["key"] | "custom";

export type DateRange = {
  key: RangeKey;
  label: string;
  /** Inclusive start; null for no limit. */
  from: Date | null;
  /** Exclusive end; null for no limit. */
  to: Date | null;
  /** The first and last day covered, as YYYY-MM-DD in Indian time ("" for no limit). */
  fromDay: string;
  toDay: string;
};

/** The Indian date of a moment, as YYYY-MM-DD. */
export function istDay(date: Date): string {
  return new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** Midnight at the start of an Indian date. */
function istStart(day: string): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - IST_OFFSET_MS);
}

function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function validDay(value: string | undefined): string | null {
  return value && DAY_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && istDay(istStart(value)) === value
    ? value
    : null;
}

const dayLabel = (day: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${day}T00:00:00Z`),
  );

function between(key: RangeKey, label: string, fromDay: string, toDay: string): DateRange {
  return {
    key,
    label,
    from: fromDay ? istStart(fromDay) : null,
    to: toDay ? istStart(addDays(toDay, 1)) : null,
    fromDay,
    toDay,
  };
}

/** Reads ?range= (a preset) or ?from=&to= (YYYY-MM-DD, both days included). */
export function parseDateRange(
  params: { range?: string; from?: string; to?: string },
  now = new Date(),
  fallback: RangeKey = "month",
): DateRange {
  const today = istDay(now);
  let from = validDay(params.from);
  let to = validDay(params.to);
  if (from || to) {
    if (from && to && from > to) [from, to] = [to, from];
    const label = from && to ? (from === to ? dayLabel(from) : `${dayLabel(from)} – ${dayLabel(to)}`) : from ? `From ${dayLabel(from)}` : `Until ${dayLabel(to!)}`;
    return between("custom", label, from ?? "", to ?? "");
  }

  const key = RANGE_PRESETS.some((p) => p.key === params.range) ? (params.range as RangeKey) : fallback;
  const label = RANGE_PRESETS.find((p) => p.key === key)?.label ?? "";
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (key) {
    case "today":
      return between(key, label, today, today);
    case "7d":
      return between(key, label, addDays(today, -6), today);
    case "lastmonth": {
      const lastMonthEnd = addDays(monthStart, -1);
      return between(key, label, `${lastMonthEnd.slice(0, 7)}-01`, lastMonthEnd);
    }
    case "all":
      return between(key, label, "", "");
    default:
      return between("month", "This month", monthStart, today);
  }
}

/** "This month: 1 Dec 2026 – 5 Dec 2026", or just the label when it already says the dates. */
export function describeRange(range: DateRange): string {
  if (range.key === "custom" || range.key === "all") return range.label;
  const days = range.fromDay === range.toDay ? dayLabel(range.fromDay) : `${dayLabel(range.fromDay)} – ${dayLabel(range.toDay)}`;
  return `${range.label}: ${days}`;
}

/** Query string for a range, to keep it in links. */
export function rangeQuery(range: DateRange): Record<string, string> {
  return range.key === "custom" ? { from: range.fromDay, to: range.toDay } : { range: range.key };
}

/** Prisma filter on createdAt for a range. */
export function createdIn(range: DateRange) {
  return range.from || range.to ? { createdAt: { ...(range.from && { gte: range.from }), ...(range.to && { lt: range.to }) } } : {};
}
