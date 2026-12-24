import assert from "node:assert/strict";
import { test } from "node:test";
import { matchPullLimits } from "./check-insights";

const at = (s: number) => new Date(Date.UTC(2026, 11, 10, 10, 0, s));
const pull = (id: string, s: number, extra: object = {}) => ({ id, programId: "p1", checkedById: "e1", source: "LINK", createdAt: at(s), ...extra });
const check = (s: number, approvedLimit: number, extra: object = {}) => ({ programId: "p1", checkedById: "e1", source: "LINK", createdAt: at(s), approvedLimit, ...extra });

test("each earlier pull takes the limit of the check saved just after it", () => {
  const limits = matchPullLimits([pull("a", 0), pull("b", 10)], [check(11, 200), check(1, 100)]);
  assert.deepEqual([...limits], [["a", 100], ["b", 200]]);
});

test("a pull whose check was deleted gets no limit, and doesn't take a later pull's", () => {
  const limits = matchPullLimits([pull("a", 0), pull("b", 100)], [check(101, 200)]);
  assert.deepEqual([...limits], [["b", 200]]);
});

test("checks are matched only within the same program, person and source", () => {
  const limits = matchPullLimits(
    [pull("a", 0), pull("b", 0, { checkedById: null, source: "BULK" }), pull("c", 0, { programId: "p2" })],
    [check(1, 100, { checkedById: null, source: "BULK" }), check(1, 300, { programId: "p2" })],
  );
  assert.deepEqual(Object.fromEntries(limits), { b: 100, c: 300 });
});

test("many pulls at once in a bulk batch keep the total of the limits", () => {
  const pulls = Array.from({ length: 20 }, (_, i) => pull(`p${i}`, i % 3, { source: "BULK" }));
  const checks = Array.from({ length: 18 }, (_, i) => check((i % 3) + 1, 1000 * (i + 1), { source: "BULK" }));
  const limits = matchPullLimits(pulls, checks);
  assert.equal([...limits.values()].reduce((a, b) => a + b, 0), checks.reduce((a, c) => a + c.approvedLimit, 0));
});
