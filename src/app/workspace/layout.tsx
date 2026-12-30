"use client";

import { useEffect, useMemo, useState } from "react";
import { MasterShell } from "@/components/shell/master-shell";
import type { ClientBrandDisplay } from "@/components/shell/master-shell";
import { ProtectedShell } from "@/components/shell/protected-shell";
import { managerNav } from "@/lib/nav/nav";
import { useAuth } from "@/lib/auth/auth-context";
import { fetchClientBrand } from "@/lib/api/shell-service";
import { inboxService } from "@/lib/api/inbox-service";
import { financeInboxService } from "@/lib/api/finance-inbox-service";
import { FinanceInboxAccess } from "@/components/inbox/workspace-inbox";
import { canAccessOverview } from "@/lib/overview/access";

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const [financeAccess, setFinanceAccess] = useState<{ user: typeof user; allowed: boolean }>();
  const finance = financeAccess?.user === user ? financeAccess?.allowed : undefined;
  const [notificationCount, setNotificationCount] = useState(0);
  const [clientBrand, setClientBrand] = useState<ClientBrandDisplay | null>(
    null,
  );

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      const [access, brand] = await Promise.allSettled([
        financeInboxService.access(),
        fetchClientBrand(),
      ]);
      if (cancelled) return;
      const allowed = access.status === "fulfilled" && access.value.allowed;
      if (allowed) setNotificationCount(access.value.pending);
      setFinanceAccess({ user, allowed });
      if (!allowed) {
        void inboxService.getAssignedToMe({}).then(inbox => {
          if (!cancelled) setNotificationCount(inbox.summary.total);
        }).catch(() => {});
      }
      if (brand.status === "fulfilled" && brand.value?.logoUrl) {
        setClientBrand({
          logoUrl: brand.value.logoUrl,
          name: brand.value.name,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  // The inbox page broadcasts the live pending count after each approve/reject
  // so the sidebar badge stays in sync without a full refetch here.
  useEffect(() => {
    function onPendingChanged(e: Event) {
      const detail = (e as CustomEvent<{ count: number }>).detail;
      if (detail && typeof detail.count === "number") {
        setNotificationCount(detail.count);
      }
    }
    window.addEventListener("inbox:pending-changed", onPendingChanged);
    return () =>
      window.removeEventListener("inbox:pending-changed", onPendingChanged);
  }, []);

  const sections = useMemo(
    () => managerNav(notificationCount, !finance && canAccessOverview(user)),
    [notificationCount, user, finance],
  );

  const displayName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
    user?.email?.split("@")[0] ||
    "Manager";

  return (
    <ProtectedShell>
      <MasterShell
        sections={sections}
        brandTag="V5 Global"
        homeHref={finance ? "/workspace/inbox" : "/workspace"}
        notificationsHref="/workspace/notifications"
        profileHref="/workspace/profile"
        notificationCount={notificationCount}
        clientBrand={clientBrand}
        user={{
          name: displayName,
          role: finance ? "V5 Finance" : user?.role ?? "Manager",
        }}
      >
        <FinanceInboxAccess.Provider value={finance}>{children}</FinanceInboxAccess.Provider>
      </MasterShell>
    </ProtectedShell>
  );
}
