import { PrismaClient, type Prisma } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const db = globalForPrisma.prisma ?? new PrismaClient();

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
