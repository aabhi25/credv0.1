import { PrismaClient, type Prisma } from "@prisma/client";

function createClient() {
  // Credit reports are large and sensitive: only the report page asks for them (omit: { report: false }).
  return new PrismaClient({ omit: { eligibilityCheck: { report: true } } });
}

const globalForPrisma = globalThis as unknown as { prisma?: ReturnType<typeof createClient> };

export const db = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;

/**
 * Runs deletes with SQLite's secure_delete on, so deleted rows are overwritten in the database file
 * instead of lingering in its free space. Use it wherever applicant details are deleted.
 */
export function withSecureDelete<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$queryRawUnsafe("PRAGMA secure_delete = ON");
    return fn(tx);
  });
}
