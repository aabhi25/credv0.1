// Sets a new password for a superadmin. Run through deploy/reset-superadmin.sh, which reads the password
// without showing it and passes it here on standard input:
//   npx tsx --env-file=.env scripts/reset-superadmin.ts --list
//   printf '%s' "$PASSWORD" | npx tsx --env-file=.env scripts/reset-superadmin.ts <superadmin ID>
import { db } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";

async function readStdin() {
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  return text;
}

async function main() {
  const superadmins = await db.adminUser.findMany({ where: { role: "SUPERADMIN" }, orderBy: { createdAt: "asc" } });
  if (process.argv[2] === "--list" || !process.argv[2]) {
    console.log(superadmins.map((u) => `  ${u.email}${u.active ? "" : " (disabled)"}`).join("\n") || "  none");
    return;
  }

  const id = process.argv[2].trim().toLowerCase();
  const user = superadmins.find((u) => u.email === id);
  if (!user) throw new Error(`No superadmin with ID "${id}". Superadmins: ${superadmins.map((u) => u.email).join(", ") || "none"}`);
  const password = await readStdin();
  if (password.length < 12 || password.length > 128) throw new Error("Use a password of 12 to 128 characters.");

  await db.adminUser.update({
    where: { id: user.id },
    // A new session version signs this account out everywhere; resetting also re-enables it.
    data: { passwordHash: await hashPassword(password), sessionVersion: { increment: 1 }, active: true },
  });
  console.log(`Password reset for ${user.email}. Sign in at ${process.env.APP_URL ?? ""}/admin/login`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
