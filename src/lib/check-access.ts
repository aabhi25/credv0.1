import type { Program } from "@prisma/client";
import type { getSessionUser } from "./auth";

type SessionUser = NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;

/** The employee or admin credited with a check. */
export type Checker = { id: string; name: string };

export type CheckAccess =
  | { ok: true; checker: Checker | null }
  | { ok: false; reason: "SIGN_IN" | "CHANGE_PASSWORD" | "NOT_YOURS" };

/**
 * Who may run checks on a program's link. Links are open to anyone unless the program is limited to
 * employees; then only employees who have been given the program (and the organization's own admins)
 * can use it. Checks by an employee on one of their programs are credited to them.
 */
export function checkAccess(
  program: Pick<Program, "id" | "organizationId" | "employeesOnly">,
  user: SessionUser | null,
): CheckAccess {
  const inOrg = Boolean(
    user && (user.organizationId === program.organizationId || user.viewingOrganizationId === program.organizationId),
  );
  const employee = inOrg && user?.role === "EMPLOYEE" ? user : null;
  if (employee?.mustChangePassword) return { ok: false, reason: "CHANGE_PASSWORD" };
  const mine = employee && employee.programIds.includes(program.id) ? employee : null;

  if (!program.employeesOnly) return { ok: true, checker: mine && { id: mine.id, name: mine.name } };
  const allowed = mine ?? (inOrg && user?.role !== "EMPLOYEE" ? user : null);
  if (allowed) return { ok: true, checker: { id: allowed.id, name: allowed.name } };
  return { ok: false, reason: user ? "NOT_YOURS" : "SIGN_IN" };
}

/**
 * Where the person who just ran a check can read its full report: the employee it's credited to,
 * or an admin of the organization (a superadmin viewing it as its admin too). Null for anyone else,
 * including applicants on the link. Matches who the report pages let in.
 */
export function reportPath(user: SessionUser | null, checkerId: string | null, organizationId: string, checkId: string): string | null {
  if (!user) return null;
  if (user.role === "EMPLOYEE") return checkerId === user.id && user.organizationId === organizationId ? `/staff/checks/${checkId}` : null;
  const orgAdmin = user.role === "ADMIN" && user.organizationId === organizationId;
  const viewingAsAdmin = user.role === "SUPERADMIN" && user.viewingOrganizationId === organizationId;
  return orgAdmin || viewingAsAdmin ? `/admin/applicants/${checkId}` : null;
}
