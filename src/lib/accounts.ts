import { z } from "zod";
import { db } from "./db";

export const nameSchema = z.string().trim().min(2, "Enter a name").max(80);
/** Sign-in ID: an email address, or a plain username such as "superadmin". */
export const loginIdSchema = z
  .string()
  .trim()
  .toLowerCase()
  .refine((v) => z.email().safeParse(v).success || /^[a-z0-9][a-z0-9._-]{2,39}$/.test(v), "Enter an email or a username (3+ letters/numbers)");
export const passwordSchema = z.string().min(8, "Use at least 8 characters").max(128);

export function fieldErrors(error: z.ZodError) {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0])] ??= issue.message;
  return errors;
}

/** Sign-in IDs are unique across the whole platform. */
export async function loginIdTaken(value: string, exceptUserId?: string) {
  const user = await db.adminUser.findUnique({ where: { email: value } });
  return Boolean(user && user.id !== exceptUserId);
}

/** Where to go after signing in: only an eligibility link, so the parameter can't send people elsewhere. */
export function safeNext(value: unknown): string | null {
  const next = typeof value === "string" ? value : "";
  return /^\/check\/[a-z0-9-]+$/.test(next) ? next : null;
}
