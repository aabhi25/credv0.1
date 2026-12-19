"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { db, withSecureDelete } from "@/lib/db";
import { enabledBureaus } from "@/lib/org-bureaus";
import { programSchema } from "@/lib/validation";

export type ProgramFormState = { errors?: Record<string, string>; saved?: boolean };

export async function saveProgram(
  id: string | null,
  _prev: ProgramFormState,
  formData: FormData,
): Promise<ProgramFormState> {
  const { organizationId } = await requireAdmin();
  const parsed = programSchema.safeParse({
    ...Object.fromEntries(formData),
    active: formData.get("active") === "on",
    ignoreGoldLoans: formData.get("ignoreGoldLoans") === "on",
    employeesOnly: formData.get("employeesOnly") === "on",
  });
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0])] ??= issue.message;
    return { errors };
  }

  // A program may keep a bureau that was later disabled, but can't switch to one that isn't enabled.
  const existing = id ? await db.program.findFirst({ where: { id, organizationId }, select: { bureau: true } }) : null;
  if (parsed.data.bureau !== existing?.bureau && !(await enabledBureaus(organizationId)).includes(parsed.data.bureau)) {
    return { errors: { bureau: "This bureau isn't enabled for your organization" } };
  }

  const clash = await db.program.findUnique({ where: { slug: parsed.data.slug } });
  if (clash && clash.id !== id) return { errors: { slug: "Another program already uses this link" } };

  if (id) {
    const { count } = await db.program.updateMany({ where: { id, organizationId }, data: parsed.data });
    if (!count) return { errors: { name: "Program not found" } };
    revalidatePath("/admin", "layout");
    return { saved: true };
  }
  const created = await db.program.create({ data: { ...parsed.data, organizationId } });
  revalidatePath("/admin", "layout");
  redirect(`/admin/programs/${created.id}`);
}

/** Pauses or reopens a program's link. Its rules, link and past checks are kept either way. */
export async function setProgramActive(id: string, active: boolean): Promise<{ error?: string }> {
  const { organizationId } = await requireAdmin();
  const { count } = await db.program.updateMany({ where: { id, organizationId }, data: { active: Boolean(active) } });
  if (!count) return { error: "Program not found" };
  revalidatePath("/admin", "layout");
  return {};
}

export async function deleteProgram(id: string) {
  const { organizationId } = await requireAdmin();
  // Its applicants are deleted with it.
  await withSecureDelete((tx) => tx.program.deleteMany({ where: { id, organizationId } }));
  revalidatePath("/admin", "layout");
  redirect("/admin/programs");
}
