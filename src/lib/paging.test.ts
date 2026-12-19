import assert from "node:assert/strict";
import { test } from "node:test";
import { afterCursor, PAGE_SIZE, PAGE_TAKE, toPage } from "./paging";

const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `c${String(100 - i).padStart(3, "0")}`, createdAt: new Date(Date.UTC(2026, 11, 19, 12, 0, 100 - i)) }));

test("a page holds 20 rows and says where the next starts", () => {
  assert.equal(PAGE_TAKE, PAGE_SIZE + 1);
  const page = toPage(rows(PAGE_TAKE), (r) => r.id);
  assert.equal(page.rows.length, PAGE_SIZE);
  const last = rows(PAGE_SIZE).at(-1)!;
  assert.equal(page.next, `${last.createdAt.getTime()}.${last.id}`);
});

test("the last page has no next", () => {
  assert.deepEqual(toPage(rows(3), (r) => r.id), { rows: ["c100", "c099", "c098"], next: null });
  assert.deepEqual(toPage([], (r: { id: string; createdAt: Date }) => r.id), { rows: [], next: null });
});

test("the next page continues after the last row, rows with the same time ordered by ID", () => {
  assert.deepEqual(afterCursor(null), {});
  assert.deepEqual(afterCursor("1797600000000.cmx123"), {
    OR: [
      { createdAt: { lt: new Date(1797600000000) } },
      { createdAt: new Date(1797600000000), id: { lt: "cmx123" } },
    ],
  });
});

test("a cursor that wasn't made by CredCap is refused", () => {
  for (const bad of ["abc", "1797600000000", "x.cmx123", "1797600000000.cm x", "1.".padEnd(60, "a")]) {
    assert.throws(() => afterCursor(bad), /Invalid page cursor/);
  }
});
