"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fieldErrors, loginIdSchema, loginIdTaken, nameSchema, passwordSchema } from "@/lib/accounts";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasRunChecks } from "@/lib/employees";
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

const programId = z.string({ error: "Choose a program" }).min(1, "Choose a program");

async function programError(organizationId: string, id: string) {
  const program = await db.program.findFirst({ where: { id, organizationId }, select: { id: true } });
  return program ? null : "Choose a program";
}

function refresh() {
  revalidatePath("/admin", "layout");
}

export async function createEmployee(_prev: EmployeeFormState, formData: FormData): Promise<EmployeeFormState> {
  const organizationId = await organizationWithEmployees();
  if (!organizationId) return NOT_ON;
  const parsed = z
    .object({ name: nameSchema, email: loginIdSchema, password: passwordSchema, programId })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const badProgram = await programError(organizationId, d.programId);
  if (badProgram) return { errors: { programId: badProgram } };
  if (await loginIdTaken(d.email)) return { errors: { email: "This email or username is already in use" } };

  await db.adminUser.create({
    data: {
      name: d.name,
      email: d.email,
      passwordHash: await hashPassword(d.password),
      role: "EMPLOYEE",
      organizationId,
      programId: d.programId,
      mustChangePassword: true,
    },
  });
  refresh();
  return { ok: `Account created for ${d.email}` };
}

/** Name, sign-in ID and program. A new program applies from their next check. */
export async function updateEmployee(id: string, _prev: EmployeeFormState, formData: FormData): Promise<EmployeeFormState> {
  const organizationId = await organizationWithEmployees();
  if (!organizationId) return NOT_ON;
  if (!(await ownEmployee(organizationId, id))) return { errors: { form: "Employee not found" } };
  const parsed = z.object({ name: nameSchema, email: loginIdSchema, programId }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const d = parsed.data;
  const badProgram = await programError(organizationId, d.programId);
  if (badProgram) return { errors: { programId: badProgram } };
  if (await loginIdTaken(d.email, id)) return { errors: { email: "This email or username is already in use" } };

  await db.adminUser.update({ where: { id }, data: { name: d.name, email: d.email, programId: d.programId } });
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

  await db.adminUser.update({
    where: { id },
    data: { passwordHash: await hashPassword(parsed.data), mustChangePassword: true, sessionVersion: { increment: 1 } },
  });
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
