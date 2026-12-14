"use client";

import {
  Suspense,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { reportConfigService } from "@/lib/api/report-config-service";
import { useAuth } from "@/lib/auth/auth-context";
import { useProjectContext } from "@/lib/project-admin/project-context";
import {
  getCachedReportTitle,
  isReportFavoriteForUser,
  setCachedReportTitle,
  subscribeReportTitleChanged,
  subscribeReportsChanged,
} from "@/lib/reports/report-nav-state";
import { ReportsHeader, type ReportsHeaderTabCounts } from "./reports-header";

export interface ReportsShellContextValue {
  baseUrl: string;
  headerActionsEl: HTMLDivElement | null;
  footerEl: HTMLDivElement | null;
  counts: ReportsHeaderTabCounts | null;
  setStatusBadge: (badge: "draft" | "published" | null) => void;
}

const ReportsShellContext = createContext<ReportsShellContextValue | null>(null);

export function useOptionalReportsShell(): ReportsShellContextValue | null {
  return useContext(ReportsShellContext);
}

const BLUEPRINT_GRID_STYLE = {
  backgroundColor: "#f4f7fb",
  backgroundImage:
    "linear-gradient(to right, rgba(200, 216, 235, 0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(200, 216, 235, 0.28) 1px, transparent 1px)",
  backgroundSize: "24px 24px",
} as const;

function ReportsTabObserver({
  onTabChange,
}: {
  onTabChange: (tab: "all" | "favorites") => void;
}) {
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab") === "favorites" ? "favorites" : "all";

  useEffect(() => {
    onTabChange(tab);
  }, [tab, onTabChange]);

  return null;
}

export function ReportsShell({
  accountCode,
  projectCode,
  children,
}: {
  accountCode: string;
  projectCode: string;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "/";
  const { projectId } = useProjectContext();
  const { user } = useAuth();
  const baseUrl = `/project-admin/${accountCode}/${projectCode}/reports`;

  const [headerActionsEl, setHeaderActionsEl] = useState<HTMLDivElement | null>(
    null,
  );
  const [footerEl, setFooterEl] = useState<HTMLDivElement | null>(null);
  const [listingTab, setListingTab] = useState<"all" | "favorites">("all");
  const [counts, setCounts] = useState<ReportsHeaderTabCounts | null>(null);
  const [statusBadge, setStatusBadge] = useState<"draft" | "published" | null>(
    null,
  );
  const [resolvedReport, setResolvedReport] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const reportTail = pathname.startsWith(`${baseUrl}/`)
    ? pathname.slice(`${baseUrl}/`.length).split("/").filter(Boolean)
    : [];
  const isNewRoute = reportTail[0] === "new";
  const activeReportId =
    reportTail[0] && reportTail[0] !== "new" ? reportTail[0] : null;
  const isEditRoute = Boolean(activeReportId && reportTail[1] === "edit");
  const isViewRoute = Boolean(activeReportId && !isEditRoute);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    const fetchCounts = () => {
      reportConfigService
        .listConfigs(projectId)
        .then((configs) => {
          if (cancelled) return;
          const favs = configs.filter((cfg) =>
            isReportFavoriteForUser(cfg, user),
          ).length;
          setCounts({ all: configs.length, favorites: favs });
        })
        .catch(() => {
          // Keep existing counts on transient failure
        });
    };
    fetchCounts();
    const unsubscribe = subscribeReportsChanged(fetchCounts);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [projectId, user]);

  useEffect(() => {
    if (!activeReportId) return;
    let cancelled = false;
    reportConfigService
      .getConfig(activeReportId)
      .then((cfg) => {
        if (cancelled) return;
        if (cfg?.reportName) {
          setCachedReportTitle(activeReportId, cfg.reportName);
          setResolvedReport({ id: activeReportId, title: cfg.reportName });
        }
        if (isEditRoute) {
          setStatusBadge(cfg?.status === "published" ? "published" : "draft");
        }
      })
      .catch(() => {
        // Keep fallback label
      });

    const unsubscribe = subscribeReportTitleChanged((id, title) => {
      if (id === activeReportId && !cancelled) {
        setResolvedReport({ id, title });
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [activeReportId, isEditRoute]);

  const activeReportTitle =
    activeReportId && resolvedReport?.id === activeReportId
      ? resolvedReport.title
      : activeReportId
        ? getCachedReportTitle(activeReportId)
        : undefined;

  const activeTab = isNewRoute
    ? "new"
    : isEditRoute
      ? "edit"
      : isViewRoute
        ? "view"
        : listingTab;

  const eyebrow = isNewRoute || isEditRoute
    ? "Report Builder"
    : isViewRoute
      ? "Report Viewer"
      : "Reports Module";

  const title = isNewRoute
    ? "New Report"
    : isEditRoute
      ? activeReportTitle || "Edit Report"
      : isViewRoute
        ? activeReportTitle || "Report"
        : "Report Configurations";

  const backHref = isNewRoute || isEditRoute || isViewRoute ? baseUrl : null;
  const effectiveStatusBadge = isEditRoute ? statusBadge : null;

  const contextValue = useMemo<ReportsShellContextValue>(
    () => ({
      baseUrl,
      headerActionsEl,
      footerEl,
      counts,
      setStatusBadge,
    }),
    [baseUrl, headerActionsEl, footerEl, counts],
  );

  return (
    <ReportsShellContext.Provider value={contextValue}>
      <div className="pa-reports-shell flex min-h-0 flex-1 flex-col overflow-hidden">
        <Suspense fallback={null}>
          <ReportsTabObserver onTabChange={setListingTab} />
        </Suspense>

        <ReportsHeader
          baseUrl={baseUrl}
          eyebrow={eyebrow}
          title={title}
          statusBadge={effectiveStatusBadge}
          backHref={backHref}
          activeTab={activeTab}
          activeReportLabel={activeReportTitle}
          counts={counts}
          actionsSlotRef={setHeaderActionsEl}
          defaultActions={
            !isNewRoute && !isEditRoute && !isViewRoute ? (
              <Link
                href={`${baseUrl}/new`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e5fa8] px-4 py-2 text-xs font-bold text-white shadow-[0_2px_8px_rgba(30,95,168,0.2)] transition hover:bg-[#174d88]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Report</span>
              </Link>
            ) : null
          }
        />

        <div
          className="min-h-0 flex-1 overflow-y-auto px-6 py-6"
          style={BLUEPRINT_GRID_STYLE}
        >
          {children}
        </div>

        <div ref={setFooterEl} className="flex-shrink-0 empty:hidden" />
      </div>
    </ReportsShellContext.Provider>
  );
}
