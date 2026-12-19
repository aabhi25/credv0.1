/** What to do with one valid row, given PANs seen earlier and checks made lately. */
export type Placement =
  | { status: "DUPLICATE"; firstRow: number }
  | { status: "RECENT"; checkId: string; result: string; checkedAt: Date }
  | { status: "PENDING" };

type Recent = { id: string; status: string; createdAt: Date };

/**
 * Places the valid rows of one upload chunk. `seen` holds PANs (hashed) already in the batch with
 * their first row, and is updated, so a PAN repeated later in the file is caught too.
 */
export function placeRows(rows: { rowNo: number; panHash: string }[], seen: Map<string, number>, recent: Map<string, Recent>): Placement[] {
  return rows.map(({ rowNo, panHash }) => {
    const first = seen.get(panHash);
    if (first !== undefined && first < rowNo) return { status: "DUPLICATE", firstRow: first };
    seen.set(panHash, rowNo);
    const check = recent.get(panHash);
    if (check) return { status: "RECENT", checkId: check.id, result: check.status, checkedAt: check.createdAt };
    return { status: "PENDING" };
  });
}
