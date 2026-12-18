// Simple in-memory fixed-window limiter. Fine for a single server; use Redis or similar when scaling out.
// Restarting the app (every deploy does) forgets all counts.
const hits = new Map<string, { count: number; resetAt: number }>();

/** The key's count while its window is still open; a closed window is dropped. */
function current(key: string, now = Date.now()) {
  const entry = hits.get(key);
  if (entry && entry.resetAt <= now) {
    hits.delete(key);
    return undefined;
  }
  return entry;
}

/** Counts one attempt against `key`, opening a new window if there's none. */
export function addHit(key: string, windowMs: number): void {
  const now = Date.now();
  const entry = current(key, now);
  if (entry) entry.count += 1;
  else hits.set(key, { count: 1, resetAt: now + windowMs });
  if (hits.size > 10_000) for (const k of hits.keys()) current(k, now);
}

/** Takes back one attempt, e.g. one that turned out to be a correct sign-in. */
export function removeHit(key: string): void {
  const entry = current(key);
  if (entry && --entry.count <= 0) hits.delete(key);
}

/** Milliseconds until `key` may try again: 0 while it has made fewer than `limit` attempts. */
export function blockedFor(key: string, limit: number): number {
  const now = Date.now();
  const entry = current(key, now);
  return entry && entry.count >= limit ? entry.resetAt - now : 0;
}

/** Forgets the count of exactly `key`. */
export function resetHits(key: string): void {
  hits.delete(key);
}

/** Forgets every count whose key starts with `prefix`. */
export function clearHits(prefix: string): void {
  for (const key of hits.keys()) if (key.startsWith(prefix)) hits.delete(key);
}

/** Counts an attempt and says whether it's within `limit` for the window. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  addHit(key, windowMs);
  return current(key)!.count <= limit;
}
