import { Prisma } from "@prisma/client";
import { db } from "./db";
import { DEFAULT_POLICY, DEFAULT_PROGRAMS, slugify, uniqueSlug } from "./default-programs";

/** Templates of the default programs this organization doesn't have. */
export async function missingDefaultPrograms(organizationId: string) {
  const have = await db.program.findMany({ where: { organizationId, template: { not: null } }, select: { template: true } });
  return DEFAULT_PROGRAMS.filter((t) => !have.some((p) => p.template === t.template));
}

/**
 * Adds the default programs an organization doesn't have yet (one of each template; the button that calls this
 * is disabled while it runs). Their links start with the organization's name,
 * e.g. /check/acme-finance-edtech, since links are shared by every organization. Returns how many were added.
 */
export async function addDefaultPrograms(org: { id: string; name: string }): Promise<number> {
  const missing = await missingDefaultPrograms(org.id);
  if (missing.length === 0) return 0;
  const prefix = slugify(org.name) || "program";
  const taken = new Set((await db.program.findMany({ where: { slug: { startsWith: prefix } }, select: { slug: true } })).map((p) => p.slug));

  let added = 0;
  for (const { template, ...program } of missing) {
    const slug = uniqueSlug(`${prefix}-${template}`, taken);
    taken.add(slug);
    try {
      await db.program.create({ data: { ...DEFAULT_POLICY, ...program, template, slug, organizationId: org.id } });
      added++;
    } catch (err) {
      // The link was taken by another program at the same moment; the next run adds this one.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
    }
  }
  return added;
}
