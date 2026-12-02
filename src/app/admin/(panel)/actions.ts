"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

/** The organization's own on/off switch for a bureau, when the platform team has given it one. */
export async function setBureauOn(bureau: string, on: boolean): Promise<{ error?: string }> {
  const admin = await requireAdmin();
  const org = await db.organization.findUnique({ where: { id: admin.organizationId }, select: { adminBureauSwitch: true } });
  if (!org?.adminBureauSwitch) return { error: "This switch isn't available for your organization" };
  const setting = await db.bureauSetting.findUnique({
    where: { organizationId_bureau: { organizationId: admin.organizationId, bureau } },
  });
  if (!setting?.enabled) return { error: "This bureau isn't enabled for your organization" };
  if (setting.switchedOff === !on) return {};
  await db.bureauSetting.update({
    where: { id: setting.id },
    data: { switchedOff: !on, switchedAt: new Date(), switchedBy: admin.email },
  });
  revalidatePath("/admin", "layout");
  revalidatePath("/superadmin", "layout");
  return {};
}
