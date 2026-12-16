"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";

/** The organization's on/off switch for a bureau, for its admins and a superadmin viewing it. */
export async function setBureauOn(bureau: string, on: boolean): Promise<{ error?: string }> {
  const admin = await requireAdmin();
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
