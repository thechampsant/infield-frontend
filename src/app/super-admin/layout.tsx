"use client";

import { MasterShell } from "@/components/shell/master-shell";
import { ProtectedShell } from "@/components/shell/protected-shell";
import { superAdminNav } from "@/lib/nav/nav";
import { useAuth } from "@/lib/auth/auth-context";

export default function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();

  return (
    <ProtectedShell>
      <MasterShell
        sections={superAdminNav}
        homeHref="/super-admin/accounts"
        notificationsHref="/super-admin/notifications"
        user={{
          name: user?.email?.split("@")[0] || "Super Admin",
          role: "V5 Global · Admin",
        }}
      >
        {children}
      </MasterShell>
    </ProtectedShell>
  );
}
