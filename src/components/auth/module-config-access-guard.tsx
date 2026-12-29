"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { InfieldSplash } from "@/components/brand/infield-splash";
import { useAuth } from "@/lib/auth/auth-context";
import {
  adminAccessAreaForPath,
  firstAllowedAdminPath,
  hasAdminAccess,
} from "@/lib/auth/permissions";
import { subAdminPageAccess } from "@/lib/auth/sub-admin";
import { NoAccess } from "./no-access";

/**
 * Web-only: redirects away from setup/module routes the user is not granted.
 * Super Admin / Account Admin keep all areas; Project Admin uses adminAccess.
 */
export function ModuleConfigAccessGuard({
  accountCode,
  projectCode,
  children,
}: {
  accountCode: string;
  projectCode: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const { user, isLoading, refreshUser } = useAuth();
  const area = adminAccessAreaForPath(pathname);
  const subAdminPage = subAdminPageAccess(user, pathname);
  const blocked = subAdminPage === null && Boolean(area && !hasAdminAccess(user, area));

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    if (isLoading || !blocked) return;
    router.replace(firstAllowedAdminPath(accountCode, projectCode, user));
  }, [isLoading, blocked, accountCode, projectCode, router, user]);

  if (isLoading) {
    return <InfieldSplash message="Loading" />;
  }

  if (blocked) {
    return <InfieldSplash message="Redirecting" />;
  }

  if (subAdminPage === "NONE") {
    const home = firstAllowedAdminPath(accountCode, projectCode, user);
    return (
      <NoAccess
        backHref={subAdminPageAccess(user, home) === "NONE" ? undefined : home}
      />
    );
  }

  if (subAdminPage === "VIEW" && !/\/(reports|dashboards)(\/|$)/.test(pathname)) {
    return (
      <>
        <div className="rbac-view-only" role="note">
          <strong>View only.</strong> You can look at this page, but changes can&rsquo;t be saved.
        </div>
        {children}
      </>
    );
  }

  return <>{children}</>;
}
