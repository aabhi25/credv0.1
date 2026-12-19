import { cookies } from "next/headers";
import { AppShell, type NavSection } from "@/components/AppShell";
import { requireAdmin } from "@/lib/auth";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";
import { exitOrganizationView } from "../../superadmin/view-as";
import { logout } from "../login/actions";

/** The Employees page appears only for organizations with employee logins turned on. */
function sectionsFor(employeeLogins: boolean): NavSection[] {
  return [
    { title: "Overview", items: [{ href: "/admin", label: "Dashboard", icon: "dashboard", color: "navy" }] },
    {
      title: "Eligibility",
      items: [
        { href: "/admin/programs", label: "Programs", icon: "programs", color: "violet" },
        { href: "/admin/applicants", label: "Applicants", icon: "applicants", color: "emerald" },
        { href: "/admin/bulk", label: "Bulk checks", icon: "bulk", color: "sky" },
        { href: "/admin/pulls", label: "Credit pulls", icon: "pulls", color: "amber" },
      ],
    },
    {
      title: "Settings",
      items: [
        ...(employeeLogins ? [{ href: "/admin/employees", label: "Employees", icon: "employees", color: "rose" } as const] : []),
        { href: "/admin/bureaus", label: "Bureaus", icon: "bureaus", color: "sky" },
        { href: "/admin/data-retention", label: "Data retention", icon: "retention", color: "navy" },
      ],
    },
  ];
}

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const sections = sectionsFor(admin.organization.employeeLogins);
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === "1";
  return (
    <AppShell
      sections={sections}
      home="/admin"
      subtitle={admin.organization.name}
      userLabel={admin.email}
      logout={logout}
      defaultCollapsed={collapsed}
      viewingAs={admin.viewingAsSuperadmin ? { organization: admin.organization.name, exit: exitOrganizationView } : undefined}
    >
      {children}
    </AppShell>
  );
}
