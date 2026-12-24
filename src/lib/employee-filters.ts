import type { Prisma } from "@prisma/client";

export const EMPLOYEE_STATUSES = [
  { value: "active", label: "Active" },
  { value: "disabled", label: "Disabled" },
  { value: "temporary", label: "Temporary password" },
  { value: "never", label: "Never signed in" },
  { value: "no-programs", label: "No programs" },
] as const;

export type EmployeeFilters = { q?: string; program?: string; status?: string };

/** The filters the page understands, from whatever the address held. */
export function cleanEmployeeFilters(sp: Record<string, string | string[] | undefined>): EmployeeFilters {
  const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim().slice(0, 100) : "");
  const status = one(sp.status);
  return {
    q: one(sp.q) || undefined,
    program: one(sp.program) || undefined,
    status: EMPLOYEE_STATUSES.some((s) => s.value === status) ? status : undefined,
  };
}

/** Always scoped to one organization's employees. Search matches name or email, ignoring case. */
export function employeeWhere(organizationId: string, f: EmployeeFilters): Prisma.AdminUserWhereInput {
  const and: Prisma.AdminUserWhereInput[] = [{ organizationId, role: "EMPLOYEE" }];
  if (f.q) and.push({ OR: [{ name: { contains: f.q } }, { email: { contains: f.q } }] });
  if (f.program) and.push({ programs: { some: { id: f.program } } });
  if (f.status === "active") and.push({ active: true });
  if (f.status === "disabled") and.push({ active: false });
  if (f.status === "temporary") and.push({ active: true, mustChangePassword: true });
  if (f.status === "never") and.push({ lastLoginAt: null });
  if (f.status === "no-programs") and.push({ programs: { none: {} } });
  return { AND: and };
}
