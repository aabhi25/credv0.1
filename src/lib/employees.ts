import { db } from "./db";

/** Of these people, the ones who have ever run a check, in the pull log or among applicants. */
export async function hasRunChecks(ids: string[]): Promise<Set<string>> {
  const [pulls, checks] = await Promise.all([
    db.bureauPull.groupBy({ by: ["checkedById"], where: { checkedById: { in: ids } }, _count: true }),
    db.eligibilityCheck.groupBy({ by: ["checkedById"], where: { checkedById: { in: ids } }, _count: true }),
  ]);
  return new Set([...pulls, ...checks].map((r) => r.checkedById).filter((id): id is string => Boolean(id)));
}
