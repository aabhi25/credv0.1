import assert from "node:assert/strict";
import { test } from "node:test";
import { placeRows } from "./classify";
import { pullsFor, summarizeCounts, timeLeft } from "./constants";

test("a PAN repeated in the file is checked once, even across upload chunks", () => {
  const seen = new Map<string, number>();
  const first = placeRows(
    [
      { rowNo: 2, panHash: "a" },
      { rowNo: 3, panHash: "b" },
      { rowNo: 4, panHash: "a" },
    ],
    seen,
    new Map(),
  );
  assert.deepEqual(first.map((p) => p.status), ["PENDING", "PENDING", "DUPLICATE"]);
  assert.deepEqual(first[2], { status: "DUPLICATE", firstRow: 2 });
  const second = placeRows([{ rowNo: 502, panHash: "b" }], seen, new Map());
  assert.deepEqual(second[0], { status: "DUPLICATE", firstRow: 3 });
});

test("a chunk sent again isn't counted as a duplicate of itself", () => {
  const seen = new Map([["a", 2]]);
  assert.equal(placeRows([{ rowNo: 2, panHash: "a" }], seen, new Map())[0].status, "PENDING");
});

test("someone checked lately for the program is marked to reuse that result", () => {
  const checkedAt = new Date("2026-12-10T10:00:00Z");
  const recent = new Map([["a", { id: "chk1", status: "APPROVED", createdAt: checkedAt }]]);
  const [p, q] = placeRows(
    [
      { rowNo: 2, panHash: "a" },
      { rowNo: 3, panHash: "a" },
    ],
    new Map(),
    recent,
  );
  assert.deepEqual(p, { status: "RECENT", checkId: "chk1", result: "APPROVED", checkedAt });
  assert.equal(q.status, "DUPLICATE");
});

test("counts add up rows by state and result, and pulls depend on reusing", () => {
  const c = summarizeCounts([
    { status: "INVALID", result: null, count: 3 },
    { status: "DUPLICATE", result: null, count: 2 },
    { status: "RECENT", result: "APPROVED", count: 4 },
    { status: "PENDING", result: null, count: 90 },
    { status: "SENDING", result: null, count: 5 },
    { status: "DONE", result: "APPROVED", count: 6 },
    { status: "DONE", result: "DECLINED", count: 7 },
    { status: "DONE", result: "ERROR", count: 1 },
    { status: "CANCELLED", result: null, count: 8 },
  ]);
  assert.deepEqual(c, { invalid: 3, duplicate: 2, recent: 4, pending: 95, done: 14, cancelled: 8, approved: 10, declined: 7, failed: 1 });
  assert.equal(pullsFor(c, true), 109);
  assert.equal(pullsFor(c, false), 113);
});

test("time left reads naturally", () => {
  assert.equal(timeLeft(0, 10), null);
  assert.equal(timeLeft(10, 0), null);
  assert.equal(timeLeft(5, 10), "about a minute");
  assert.equal(timeLeft(600, 10), "about 60 minutes");
  assert.equal(timeLeft(100_000, 100), "about 17 hours");
  assert.equal(timeLeft(100_000, 20), "about 3 days");
});
