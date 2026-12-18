"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrors, loginIdSchema, loginIdTaken, nameSchema, passwordSchema } from "@/lib/accounts";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasRunChecks } from "@/lib/employees";
import { forgetLoginFailures } from "@/lib/login-limit";
import { hashPassword } from "@/lib/password";

export type EmployeeFormState = { errors?: Record<string, string>; ok?: string };

const NOT_ON = { errors: { form: "Employee logins aren't turned on for your organization" } };

/** The signed-in admin's organization, if it has employee logins turned on. */
async function organizationWithEmployees() {
  const admin = await requireAdmin();
  const org = await db.organization.findUnique({ where: { id: admin.organizationId }, select: { id: true, employeeLogins: true } });
  return org?.employeeLogins ? org.id : null;
}

async function ownEmployee(organizationId: string, id: string) {
  return db.adminUser.findFirst({ where: { id, organizationId, role: "EMPLOYEE" } });
}

/** The programs ticked in the form, if there's at least one and they all belong to this organization. */
async function chosenPrograms(organizationId: string, formData: FormData): Promise<string[] | null> {
  const ids = [...new Set(formData.getAll("programIds").map(String).filter(Boolean))];
  if (ids.length === 0) return null;
  const found = await db.program.count({ where: { id: { in: ids }, organizationId } });
  return found === ids.length ? ids : null;
}

const CHOOSE = "Choose at least one program";

function refresh() {
  revalidatePath("/admin", "layout");
}

export async function createEmployee(_prev: EmployeeFormState, formData: FormData): Promise<EmployeeFormState> {
  const organizationId = await organizationWithEmployees();
  if (!organizationId) return NOT_ON;
  const parsed = z.object({ name: nameSchema, email: loginIdSchema, password: passwordSchema }).safeParse(Object.fromEntries(formData));
  const programIds = await chosenPrograms(organizationId, formData);
  if (!parsed.success || !programIds) {
    return { errors: { ...(parsed.success ? {} : fieldErrors(parsed.error)), ...(!programIds && { programIds: CHOOSE }) } };
  }
  const d = parsed.data;
  if (await loginIdTaken(d.email)) return { errors: { email: "This email or username is already in use" } };

  await db.adminUser.create({
    data: {
      name: d.name,
      email: d.email,
      passwordHash: await hashPassword(d.password),
      role: "EMPLOYEE",
      organizationId,
      programs: { connect: programIds.map((id) => ({ id })) },
      mustChangePassword: true,
    },
  });
  refresh();
  return { ok: `Account created for ${d.email}` };
}

/** Name, sign-in ID and programs. Changes apply from their next check. */
export async function updateEmployee(id: string, _prev: EmployeeFormState, formData: FormData): Promise<EmployeeFormState> {
  const organizationId = await organizationWithEmployees();
  if (!organizationId) return NOT_ON;
  if (!(await ownEmployee(organizationId, id))) return { errors: { form: "Employee not found" } };
  const parsed = z.object({ name: nameSchema, email: loginIdSchema }).safeParse(Object.fromEntries(formData));
  const programIds = await chosenPrograms(organizationId, formData);
  if (!parsed.success || !programIds) {
    return { errors: { ...(parsed.success ? {} : fieldErrors(parsed.error)), ...(!programIds && { programIds: CHOOSE }) } };
  }
  const d = parsed.data;
  if (await loginIdTaken(d.email, id)) return { errors: { email: "This email or username is already in use" } };

  await db.adminUser.update({
    where: { id },
    data: { name: d.name, email: d.email, programs: { set: programIds.map((programId) => ({ id: programId })) }, programId: null },
  });
  refresh();
  return { ok: "Saved" };
}

/** Gives a new temporary password and signs them out everywhere; they choose their own at next sign-in. */
export async function resetEmployeePassword(id: string, _prev: EmployeeFormState, formData: FormData): Promise<EmployeeFormState> {
  const organizationId = await organizationWithEmployees();
  if (!organizationId) return NOT_ON;
  if (!(await ownEmployee(organizationId, id))) return { errors: { form: "Employee not found" } };
  const parsed = passwordSchema.safeParse(formData.get("password"));
  if (!parsed.success) return { errors: { password: parsed.error.issues[0].message } };

  const { email } = await db.adminUser.update({
    where: { id },
    data: { passwordHash: await hashPassword(parsed.data), mustChangePassword: true, sessionVersion: { increment: 1 } },
  });
  forgetLoginFailures(email);
  refresh();
  return { ok: "Password reset" };
}

/** Disabling signs them out at once. Their past checks stay counted. */
export async function setEmployeeActive(id: string, active: boolean): Promise<{ error?: string }> {
  const organizationId = await organizationWithEmployees();
  if (!organizationId) return { error: NOT_ON.errors.form };
  if (!(await ownEmployee(organizationId, id))) return { error: "Employee not found" };
  await db.adminUser.update({ where: { id }, data: { active, ...(!active && { sessionVersion: { increment: 1 } }) } });
  refresh();
  return {};
}

/**
 * Deletes an employee who has never run a check. Anyone who has stays, so their checks keep
 * their name; disable them instead.
 */
export async function deleteEmployee(id: string): Promise<{ error?: string }> {
  const organizationId = await organizationWithEmployees();
  if (!organizationId) return { error: NOT_ON.errors.form };
  if (!(await ownEmployee(organizationId, id))) return { error: "Employee not found" };
  if ((await hasRunChecks([id])).size) return { error: "They've run checks, so they can't be deleted. Disable them instead." };
  await db.adminUser.delete({ where: { id } });
  refresh();
  return {};
}
