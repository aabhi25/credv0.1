"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/accounts";
import { homeFor } from "@/lib/auth";
import { db } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { loginBlockedMessage, loginSucceeded, startLogin } from "@/lib/login-limit";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

export async function login(_prev: { error?: string }, formData: FormData): Promise<{ error?: string }> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const next = safeNext(formData.get("next"));

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const blocked = startLogin(email, ip);
  if (blocked) return { error: loginBlockedMessage(blocked) };

  const user = await db.adminUser.findUnique({ where: { email }, include: { organization: true } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return { error: "Incorrect email/username or password" };
  }
  loginSucceeded(email, ip);
  const orgClosed = user.role !== "SUPERADMIN" && !user.organization?.active;
  const employeesOff = user.role === "EMPLOYEE" && !user.organization?.employeeLogins;
  if (!user.active || orgClosed || employeesOff) {
    return { error: "This account is disabled. Contact your administrator." };
  }

  await db.adminUser.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  (await cookies()).set(SESSION_COOKIE, await createSessionToken(user.id, user.sessionVersion), sessionCookieOptions);
  if (user.mustChangePassword) redirect(`/staff/password${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  redirect(next ?? homeFor(user.role));
}

export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/admin/login");
}
