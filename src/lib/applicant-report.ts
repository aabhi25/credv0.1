import type { Prisma } from "@prisma/client";
import type { CreditReportDetails } from "./bureaus/credit-report";
import { db } from "./db";
import { decryptJson } from "./secrets";

/** A check with what its report page shows. `where` decides who may open it. */
export async function findApplicantCheck(where: Prisma.EligibilityCheckWhereInput, viewerId: string) {
  const check = await db.eligibilityCheck.findFirst({
    where,
    omit: { report: false },
    include: {
      program: { select: { id: true, slug: true, name: true, ignoreGoldLoans: true, dpdMinAmount: true } },
      checkedBy: { select: { name: true } },
    },
  });
  if (!check) return null;
  const { report: sealed, ...rest } = check;
  let report: CreditReportDetails | null = null;
  let unreadable = false;
  if (sealed) {
    try {
      report = decryptJson<CreditReportDetails>(sealed);
      // Who read whose credit report, without the applicant's details.
      console.info(`User ${viewerId} opened the credit report of check ${check.id}`);
    } catch (err) {
      unreadable = true;
      console.error(`Couldn't open a saved credit report: ${err instanceof Error ? err.message : "unknown error"}`);
    }
  }
  return { check: rest, report, unreadable };
}

export type ApplicantCheck = NonNullable<Awaited<ReturnType<typeof findApplicantCheck>>>;
