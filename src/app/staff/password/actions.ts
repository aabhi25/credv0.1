"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { passwordSchema, safeNext } from "@/lib/accounts";
import { getSessionUser, homeFor } from "@/lib/auth";
import { db } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { forgetLoginFailures } from "@/lib/login-limit";
import { rateLimit } from "@/lib/rate-limit";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

export type PasswordState = { errors?: Record<string, string> };

/**
 * Sets a new password. After a temporary one the current password isn't asked for again (they've
 * just signed in with it). Other sessions are signed out; this one gets a fresh session.
 */
export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const user = await getSessionUser();
  if (!user) redirect("/admin/login");
  if (!rateLimit(`password:${user.id}`, 10, 15 * 60_000)) return { errors: { form: "Too many attempts. Try again later." } };

  const current = String(formData.get("current") ?? "");
  const password = String(formData.get("password") ?? "");
  const again = String(formData.get("again") ?? "");
  const errors: Record<string, string> = {};
  const account = await db.adminUser.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (!user.mustChangePassword && !(await verifyPassword(current, account.passwordHash))) {
    errors.current = "That isn't your current password";
  }
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) errors.password = parsed.error.issues[0].message;
  else if (await verifyPassword(password, account.passwordHash)) errors.password = "Choose a password different from the current one";
  if (password !== again) errors.again = "The passwords don't match";
  if (Object.keys(errors).length) return { errors };

  const updated = await db.adminUser.update({
    where: { id: user.id },
    data: { passwordHash: await hashPassword(password), mustChangePassword: false, sessionVersion: { increment: 1 } },
  });
  forgetLoginFailures(updated.email);
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(updated.id, updated.sessionVersion), sessionCookieOptions);
  redirect(safeNext(formData.get("next")) ?? homeFor(user.role));
}
