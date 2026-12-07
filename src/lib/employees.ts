import { db } from "./db";

/** Of these people, the ones who have ever run a check, in the pull log or among applicants. */
export async function hasRunChecks(ids: string[]): Promise<Set<string>> {
  const [pulls, checks] = await Promise.all([
    db.bureauPull.groupBy({ by: ["checkedById"], where: { checkedById: { in: ids } }, _count: true }),
    db.eligibilityCheck.groupBy({ by: ["checkedById"], where: { checkedById: { in: ids } }, _count: true }),
  ]);
  return new Set([...pulls, ...checks].map((r) => r.checkedById).filter((id): id is string => Boolean(id)));
}

/**
 * Moves each employee's single program, from before they could have several, into their programs.
 * Runs when the server starts; does nothing once every employee has been moved.
 */
export async function moveLegacyPrograms(): Promise<number> {
  const legacy = await db.adminUser.findMany({ where: { programId: { not: null } }, select: { id: true, programId: true } });
  for (const user of legacy) {
    await db.adminUser.update({
      where: { id: user.id },
      data: { programs: { connect: { id: user.programId! } }, programId: null },
    });
  }
  if (legacy.length) console.log(`[employees] Moved ${legacy.length} employee(s) to having a list of programs`);
  return legacy.length;
}
