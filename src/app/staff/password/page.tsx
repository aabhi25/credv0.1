import { redirect } from "next/navigation";
import { KeyRound } from "lucide-react";
import { safeNext } from "@/lib/accounts";
import { getSessionUser } from "@/lib/auth";
import { StaffCard } from "../StaffCard";
import { PasswordForm } from "./PasswordForm";

export const dynamic = "force-dynamic";

export default async function ChangePasswordPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const user = await getSessionUser();
  if (!user) redirect("/admin/login");
  const next = safeNext((await searchParams).next);
  return (
    <StaffCard>
      <div className="mb-5 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-navy-50 text-navy-700">
          <KeyRound className="h-5 w-5" />
        </div>
        <h1 className="mt-3 text-lg font-semibold text-navy-900">
          {user.mustChangePassword ? "Choose your own password" : "Change your password"}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {user.mustChangePassword
            ? `Hi ${user.name.split(" ")[0]}, you signed in with a temporary password. Set your own to continue.`
            : `Signed in as ${user.email}`}
        </p>
      </div>
      <PasswordForm temporary={user.mustChangePassword} next={next} />
    </StaffCard>
  );
}
