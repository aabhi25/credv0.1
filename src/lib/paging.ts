// Lists load 20 rows at a time, newest first, and fetch the next 20 as the user scrolls.
// A page continues after the last row shown (its time and ID), not from a row number, so rows
// added or deleted meanwhile never repeat or skip rows.

export const PAGE_SIZE = 20;

/** Rows of one page, and where the next one starts (null when there are no more). */
export type Page<T> = { rows: T[]; next: string | null };

type Timed = { id: string; createdAt: Date };

const cursorOf = (row: Timed) => `${row.createdAt.getTime()}.${row.id}`;

/** Prisma ordering every paged list uses: newest first, ID breaking ties. */
export const PAGE_ORDER = [{ createdAt: "desc" as const }, { id: "desc" as const }];

/** Where clause for rows after `cursor`; empty for the first page. Throws on a cursor that wasn't ours. */
export function afterCursor(cursor: string | null | undefined) {
  if (!cursor) return {};
  const match = cursor.match(/^(\d{1,15})\.([\w-]{1,40})$/);
  if (!match) throw new Error("Invalid page cursor");
  const at = new Date(Number(match[1]));
  return { OR: [{ createdAt: { lt: at } }, { createdAt: at, id: { lt: match[2] } }] };
}

/** Query one more row than a page holds, to know whether another page follows. */
export const PAGE_TAKE = PAGE_SIZE + 1;

/** Turns the rows fetched with PAGE_TAKE into a page, shaping each with `toRow`. */
export function toPage<R extends Timed, T>(rows: R[], toRow: (row: R) => T): Page<T> {
  const more = rows.length > PAGE_SIZE;
  const shown = more ? rows.slice(0, PAGE_SIZE) : rows;
  return { rows: shown.map(toRow), next: more ? cursorOf(shown[shown.length - 1]) : null };
}
