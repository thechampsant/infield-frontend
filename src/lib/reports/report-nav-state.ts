import type { ReportConfigDocument } from "@/lib/api/report-config-service";
import type { BackendUser } from "@/lib/api/types";
import { canManageReports } from "@/lib/auth/permissions";

const REPORTS_CHANGED_EVENT = "infield:reports-changed";
const REPORT_TITLE_CHANGED_EVENT = "infield:report-title-changed";

const reportTitleCache = new Map<string, string>();

export function isReportVisibleToUser(
  report: Pick<ReportConfigDocument, "status" | "accessRoles">,
  user?: BackendUser | null,
): boolean {
  if (canManageReports(user)) return true;
  if (report.status && report.status !== "published") return false;
  const roles = report.accessRoles || [];
  if (roles.length === 0) return true;
  const candidates = [
    user?.designation?.id,
    user?.designation?.name,
    user?.designation?.roleName,
  ].filter((v): v is string => typeof v === "string" && v.trim().length > 0);
  if (candidates.length === 0) return true;
  return roles.some((role) => candidates.includes(role));
}

export function isReportFavoriteForUser(
  report: Pick<ReportConfigDocument, "favorites">,
  user?: { id?: string | null; _id?: string | null } | null,
): boolean {
  const favorites = report.favorites || [];
  if (favorites.length === 0) return false;
  const userIds = [user?.id, user?._id]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map((value) => value.trim());
  if (userIds.length === 0) return false;
  return favorites.some((favId) => userIds.includes(String(favId)));
}

export function notifyReportsChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(REPORTS_CHANGED_EVENT));
}

export function subscribeReportsChanged(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(REPORTS_CHANGED_EVENT, listener);
  return () => {
    window.removeEventListener(REPORTS_CHANGED_EVENT, listener);
  };
}

export function setCachedReportTitle(reportId: string, title: string): void {
  const cleanId = reportId.trim();
  const cleanTitle = title.trim();
  if (!cleanId || !cleanTitle) return;
  reportTitleCache.set(cleanId, cleanTitle);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(REPORT_TITLE_CHANGED_EVENT, {
        detail: { reportId: cleanId, title: cleanTitle },
      }),
    );
  }
}

export function getCachedReportTitle(reportId: string): string | undefined {
  return reportTitleCache.get(reportId.trim());
}

export function subscribeReportTitleChanged(
  listener: (reportId: string, title: string) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<{ reportId?: string; title?: string }>;
    if (custom.detail?.reportId && custom.detail?.title) {
      listener(custom.detail.reportId, custom.detail.title);
    }
  };
  window.addEventListener(REPORT_TITLE_CHANGED_EVENT, handler);
  return () => {
    window.removeEventListener(REPORT_TITLE_CHANGED_EVENT, handler);
  };
}
