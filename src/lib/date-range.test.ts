import assert from "node:assert/strict";
import { test } from "node:test";
import { describeRange, istDay, parseDateRange } from "./date-range";

// 5 Dec 2026, 01:30 in India, but still 4 Dec in UTC.
const now = new Date("2026-12-04T20:00:00Z");
const iso = (d: Date | null) => d?.toISOString() ?? null;

test("days follow Indian time, not the server's", () => {
  assert.equal(istDay(now), "2026-12-05");
  const today = parseDateRange({ range: "today" }, now);
  assert.equal(iso(today.from), "2026-12-04T18:30:00.000Z");
  assert.equal(iso(today.to), "2026-12-05T18:30:00.000Z");
});

test("presets cover whole days up to the end of today", () => {
  const week = parseDateRange({ range: "7d" }, now);
  assert.deepEqual([week.fromDay, week.toDay], ["2026-11-29", "2026-12-05"]);
  const month = parseDateRange({}, now);
  assert.equal(month.key, "month");
  assert.deepEqual([month.fromDay, month.toDay], ["2026-12-01", "2026-12-05"]);
  assert.equal(describeRange(month), "This month: 1 Dec 2026 – 5 Dec 2026");
  const last = parseDateRange({ range: "lastmonth" }, now);
  assert.deepEqual([last.fromDay, last.toDay], ["2026-11-01", "2026-11-30"]);
  assert.equal(iso(last.to), "2026-11-30T18:30:00.000Z");
  const january = parseDateRange({ range: "lastmonth" }, new Date("2027-01-10T06:00:00Z"));
  assert.deepEqual([january.fromDay, january.toDay], ["2026-12-01", "2026-12-31"]);
  const all = parseDateRange({ range: "all" }, now);
  assert.equal(all.from, null);
  assert.equal(all.to, null);
});

test("custom dates include both days, in either order, and ignore bad input", () => {
  const custom = parseDateRange({ from: "2026-12-03", to: "2026-11-20", range: "today" }, now);
  assert.equal(custom.key, "custom");
  assert.deepEqual([custom.fromDay, custom.toDay], ["2026-11-20", "2026-12-03"]);
  assert.equal(iso(custom.to), "2026-12-03T18:30:00.000Z");
  assert.equal(custom.label, "20 Nov 2026 – 3 Dec 2026");
  assert.equal(parseDateRange({ from: "2026-12-03" }, now).to, null);
  assert.equal(parseDateRange({ from: "2026-02-30" }, now).key, "month");
  assert.equal(parseDateRange({ from: "yesterday", range: "nonsense" }, now).key, "month");
});
