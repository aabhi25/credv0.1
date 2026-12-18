// Bureau replies are loosely typed: fields are optional and numbers arrive as strings.

export type Json = Record<string, unknown>;

export const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
export const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : v && typeof v === "object" ? [obj(v)] : []);
export const str = (v: unknown) => (v === undefined || v === null ? "" : String(v).trim());
export const num = (v: unknown) => {
  const s = str(v).replace(/,/g, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** Parses YYYY-MM-DD or DD-MM-YYYY. */
export function parseDate(value: unknown): Date | null {
  const v = str(value);
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const dmy = v.match(/^(\d{2})-(\d{2})-(\d{4})/);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : dmy ? [dmy[3], dmy[2], dmy[1]] : [];
  if (!y) return null;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return Number.isNaN(date.getTime()) ? null : date;
}
