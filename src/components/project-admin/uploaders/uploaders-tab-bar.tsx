"use client";

import { useOptionalAuth } from "@/lib/auth/auth-context";
import { canManageApprovers } from "@/lib/api/approver-mapping-service";
import { MappingCard } from "./approver-mapping/mapping-card";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLeaveModuleEnabled } from "@/hooks/use-leave-module-enabled";
import { uploadersTabs } from "@/lib/nav/nav";
import { useProjectContext } from "@/lib/project-admin/project-context";

export function UploadersTabBar({
  accountCode,
  projectCode,
}: {
  accountCode: string;
  projectCode: string;
}) {
  const pathname = usePathname() ?? "/";
  const { projectId } = useProjectContext();
  const allowed = canManageApprovers(useOptionalAuth()?.user);
  const leaveEnabled = useLeaveModuleEnabled(projectId);
  const tabs = uploadersTabs(accountCode, projectCode, {
    leaveEnabled: leaveEnabled === true,
  });

  const mapping = tabs.find(tab => tab.href.endsWith("/approver-mapping"));
  const showCard = allowed && projectId && mapping && /\/uploaders\/(designations|reportee-map)\/?$/.test(pathname);

  return (
    <>
    <nav className="tab-bar" aria-label="Uploaders sections">
      {tabs.filter(tab => allowed || tab !== mapping).map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={`tab-btn${pathname.startsWith(tab.href) ? " active" : ""}`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
    {showCard && <MappingCard key={projectId} projectId={projectId} href={mapping.href} />}
    </>
  );
}
