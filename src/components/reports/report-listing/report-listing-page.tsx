"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useClaimTrackingAccess } from "@/lib/reports/use-claim-tracking-access";
import { CLAIM_REPORT_KINDS, ORIENT_CLAIM_REPORTS, publishedClaimReportKind } from "@/lib/api/orient-claim-tracking-service";
import { useRouter, useSearchParams } from "next/navigation";
import {
  BarChart3,
  Copy,
  Eye,
  FileText,
  MoreVertical,
  Pencil,
  Plus,
  Star,
  Trash2,
} from "lucide-react";
import { reportConfigService } from "@/lib/api/report-config-service";
import type { ReportConfigDocument } from "@/lib/api/report-config-service";
import { useOptionalProjectContext } from "@/lib/project-admin/project-context";
import { useOptionalAuth } from "@/lib/auth/auth-context";
import { canManageReports } from "@/lib/auth/permissions";
import {
  isReportFavoriteForUser,
  isReportVisibleToUser,
  notifyReportsChanged,
} from "@/lib/reports/report-nav-state";
import { useOptionalReportsShell } from "../reports-shell";

interface ReportListingPageProps {
  accountCode?: string;
  projectCode?: string;
  baseUrl?: string;
  projectId?: string;
}

type Tab = "all" | "favorites";

function ListingTabObserver({
  onTabChange,
  onClaimsOnlyChange,
}: {
  onTabChange: (tab: Tab) => void;
  onClaimsOnlyChange: (claimsOnly: boolean) => void;
}) {
  const searchParams = useSearchParams();
  const tab: Tab = searchParams.get("tab") === "favorites" ? "favorites" : "all";
  const claimsOnly = searchParams.get("source") === "claims";

  useEffect(() => {
    onTabChange(tab);
    onClaimsOnlyChange(claimsOnly);
  }, [tab, claimsOnly, onTabChange, onClaimsOnlyChange]);

  return null;
}

function ReportCard({
  report,
  isFavorite,
  canManage,
  onFavoriteToggle,
  onClick,
  onEdit,
  onDelete,
  onClone,
  cloning,
  isMenuOpen,
  onMenuOpen,
  onMenuClose,
}: {
  report: ReportConfigDocument;
  isFavorite: boolean;
  canManage: boolean;
  onFavoriteToggle: (reportId: string) => void;
  onClick: (reportId: string) => void;
  onEdit: (reportId: string) => void;
  onDelete: (reportId: string) => void;
  onClone?: (reportId: string) => void;
  cloning?: boolean;
  isMenuOpen: boolean;
  onMenuOpen: (reportId: string) => void;
  onMenuClose: () => void;
}) {
  const reportId = report._id || report.id || "";
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menu when clicking outside
  useEffect(() => {
    if (!isMenuOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onMenuClose();
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isMenuOpen, onMenuClose]);

  return (
    <article
      className="group flex cursor-pointer items-center gap-4 rounded-xl border border-[#dde6f0] bg-white p-4 shadow-[0_2px_8px_rgba(30,95,168,0.06)] transition hover:border-[#c8d8eb] hover:shadow-[0_4px_20px_rgba(30,95,168,0.12)]"
      onClick={() => onClick(reportId)}
    >
      <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg bg-[#f0f6ff] text-[#1e5fa8]">
        <FileText className="h-5 w-5" />
      </div>
      <div className="flex min-w-0 flex-1 items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-1 flex items-center gap-2">
            <h3 className="truncate text-sm font-bold text-[#0c1929]">
              {report.reportName}
            </h3>
            {report.status === "draft" && (
              <span className="rounded-full border border-[#f59e0b]/25 bg-[#fef3c7] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[#92400e]">
                Draft
              </span>
            )}
          </div>
          {report.description && (
            <p className="mb-2 line-clamp-2 text-xs leading-5 text-[#3a5272]">
              {report.description.length > 200
                ? `${report.description.slice(0, 200)}...`
                : report.description}
            </p>
          )}
          <div className="flex items-center gap-4 text-[11px] font-medium text-[#7a95b5]">
            {report.createdAt && (
              <span>
                {new Date(report.createdAt).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </span>
            )}
          </div>
        </div>

        {/* Action buttons */}
        <div className="ml-2 flex flex-shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onFavoriteToggle(reportId);
            }}
            className="rounded-md p-2 text-[#7a95b5] hover:bg-[#f7fafd]"
            aria-label={isFavorite ? "Remove favorite" : "Mark favorite"}
          >
            <Star
              className={`h-5 w-5 ${
                isFavorite
                  ? "fill-yellow-400 text-yellow-400"
                  : "text-gray-300 hover:text-yellow-400"
              }`}
            />
          </button>

          {/* Kebab menu */}
          {canManage && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isMenuOpen) {
                    onMenuClose();
                  } else {
                    onMenuOpen(reportId);
                  }
                }}
                className="rounded-md p-2 text-[#7a95b5] hover:bg-[#f7fafd]"
                aria-label="More actions"
              >
                <MoreVertical className="h-5 w-5 text-gray-400" />
              </button>

              {isMenuOpen && (
                <div className="absolute right-0 top-full z-10 mt-1 w-40 rounded-lg border border-[#dde6f0] bg-white shadow-[0_8px_40px_rgba(30,95,168,0.18)]">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMenuClose();
                      onClick(reportId);
                    }}
                    className="flex w-full items-center gap-2 rounded-t-lg px-3 py-2 text-sm text-[#3a5272] hover:bg-[#f7fafd]"
                  >
                    <Eye className="h-4 w-4 text-gray-400" />
                    View
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMenuClose();
                      onEdit(reportId);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-[#3a5272] hover:bg-[#f7fafd]"
                  >
                    <Pencil className="h-4 w-4 text-gray-400" />
                    Edit
                  </button>
                  {onClone && (
                    <button
                      type="button"
                      disabled={cloning}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMenuClose();
                        onClone(reportId);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-sm text-[#3a5272] hover:bg-[#f7fafd] disabled:opacity-50"
                    >
                      <Copy className="h-4 w-4 text-gray-400" />
                      {cloning ? "Cloning…" : "Clone"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onMenuClose();
                      onDelete(reportId);
                    }}
                    className="flex w-full items-center gap-2 rounded-b-lg px-3 py-2 text-sm text-[#e8382d] hover:bg-[#fff0ef]"
                  >
                    <Trash2 className="h-4 w-4 text-red-400" />
                    Delete
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

export function ReportListingPage({
  accountCode,
  projectCode,
  baseUrl: baseUrlProp,
  projectId: projectIdProp,
}: ReportListingPageProps) {
  const router = useRouter();
  const projectContext = useOptionalProjectContext();
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const reportsShell = useOptionalReportsShell();
  const projectId = projectIdProp || reportsShell?.projectId || projectContext?.projectId || user?.projectId || "";
  const canManage = reportsShell ? reportsShell.canManage : canManageReports(user);
  const baseUrl =
    baseUrlProp ||
    reportsShell?.baseUrl ||
    (accountCode && projectCode
      ? `/project-admin/${accountCode}/${projectCode}/reports`
      : "/workspace/reports");

  const [reports, setReports] = useState<ReportConfigDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("all");
  const [claimsOnly, setClaimsOnly] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const pendingClones = useRef(new Set<string>());
  const [cloningIds, setCloningIds] = useState<string[]>([]);
  const [cloneFeedback, setCloneFeedback] = useState<{ message: string; error: boolean } | null>(null);
  const canClone = ["SUPER_ADMIN", "ACCOUNT_ADMIN", "PROJECT_ADMIN"].includes(user?.role || "");

  // Load reports
  useEffect(() => {
    let mounted = true;
    async function loadReports() {
      try {
        setLoading(true);
        const configs = await reportConfigService.listConfigs(projectId || "");
        if (!mounted) return;
        // Sort by creation date descending
        const sorted = [...configs].sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() -
            new Date(a.createdAt || 0).getTime(),
        );
        setReports(sorted);
      } catch (err) {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "Failed to load reports");
      } finally {
        if (mounted) setLoading(false);
      }
    }
    loadReports();
    return () => {
      mounted = false;
    };
  }, [projectId]);

  const showClaimReports = useClaimTrackingAccess(projectId, user);
  const visibleReports = reports.filter((report) => isReportVisibleToUser(report, user)
    && (!claimsOnly || report.primarySource?.collectionName === "claims"));
  const additionalClaimReports = showClaimReports && activeTab === "all"
    ? CLAIM_REPORT_KINDS.filter((kind) => (!claimsOnly || kind === "claims") && !visibleReports.some(
        (report) => publishedClaimReportKind(report._id || report.id) === kind,
      ))
    : [];

  const favoriteReports = visibleReports.filter((r) =>
    isReportFavoriteForUser(r, user),
  );

  const filteredReports =
    activeTab === "favorites" ? favoriteReports : visibleReports;

  const onlyReport = claimsOnly && !loading && !error && activeTab === "all" && filteredReports.length === 1
    ? filteredReports[0]
    : undefined;
  const onlyReportId = onlyReport?._id || onlyReport?.id;
  useEffect(() => {
    if (!onlyReportId) return;
    const kind = publishedClaimReportKind(onlyReportId);
    if (kind && showClaimReports === undefined) return;
    router.replace(`${baseUrl}/${showClaimReports && kind ? kind : onlyReportId}`);
  }, [baseUrl, onlyReportId, router, showClaimReports]);

  const handleTabSelect = useCallback(
    (tab: Tab) => {
      setActiveTab(tab);
      const query = new URLSearchParams();
      if (tab === "favorites") query.set("tab", "favorites");
      if (claimsOnly) query.set("source", "claims");
      router.replace(query.size ? `${baseUrl}?${query}` : baseUrl);
    },
    [router, baseUrl, claimsOnly],
  );

  const handleFavoriteToggle = useCallback(
    async (reportId: string) => {
      try {
        await reportConfigService.toggleFavorite(reportId);
        // Refresh list
        const configs = await reportConfigService.listConfigs(projectId || "");
        const sorted = [...configs].sort(
          (a, b) =>
            new Date(b.createdAt || 0).getTime() -
            new Date(a.createdAt || 0).getTime(),
        );
        setReports(sorted);
        notifyReportsChanged();
      } catch {
        // Silently handle
      }
    },
    [projectId],
  );

  const handleReportClick = useCallback(
    (reportId: string) => {
      router.push(`${baseUrl}/${reportId}`);
    },
    [router, baseUrl],
  );

  const handleEdit = useCallback(
    (reportId: string) => {
      router.push(`${baseUrl}/${reportId}/edit`);
    },
    [router, baseUrl],
  );

  const handleClone = useCallback(async (sourceId: string) => {
    if (pendingClones.current.has(sourceId)) return;
    pendingClones.current.add(sourceId);
    setCloningIds(Array.from(pendingClones.current));
    setCloneFeedback(null);
    try {
      const clone = await reportConfigService.cloneConfig(sourceId);
      setReports(previous => [clone, ...previous.filter(report => (report._id || report.id) !== (clone._id || clone.id))]);
      handleTabSelect("all");
      notifyReportsChanged();
      setCloneFeedback({ message: `Created draft "${clone.reportName}".`, error: false });
    } catch (err) {
      setCloneFeedback({ message: err instanceof Error ? err.message : "Failed to clone report.", error: true });
    } finally {
      pendingClones.current.delete(sourceId);
      setCloningIds(Array.from(pendingClones.current));
    }
  }, [handleTabSelect]);

  const handleDelete = useCallback(async (reportId: string) => {
    const confirmed = window.confirm(
      "Delete this report? This cannot be undone.",
    );
    if (!confirmed) return;
    try {
      await reportConfigService.deleteConfig(reportId);
      setReports((prev) =>
        prev.filter((r) => (r._id || r.id) !== reportId),
      );
      notifyReportsChanged();
    } catch {
      // Silently handle
    }
  }, []);

  const handleNewReport = useCallback(() => {
    router.push(`${baseUrl}/new`);
  }, [router, baseUrl]);

  return (
    <div className="mx-auto max-w-6xl">
      <Suspense fallback={null}>
        <ListingTabObserver onTabChange={setActiveTab} onClaimsOnlyChange={setClaimsOnly} />
      </Suspense>

      {!reportsShell && (
        <>
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#1e5fa8]">
                Reports Module
              </p>
              <h1 className="mt-1 text-2xl font-bold text-[#0c1929]">
                Report Configurations
              </h1>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-[#3a5272]">
                Build, publish, and export project reports from configured data
                sources.
              </p>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={handleNewReport}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1e5fa8] px-4 py-2 text-sm font-bold text-white shadow-[0_2px_8px_rgba(30,95,168,0.18)] hover:bg-[#174d88]"
              >
                <Plus className="h-4 w-4" />
                New Report
              </button>
            )}
          </div>

          {/* Tabs */}
          <div className="mb-6 flex items-center gap-1 rounded-xl border border-[#dde6f0] bg-white p-1 shadow-[0_2px_8px_rgba(30,95,168,0.06)]">
            <button
              type="button"
              onClick={() => handleTabSelect("all")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                activeTab === "all"
                  ? "bg-[#f0f6ff] text-[#1e5fa8]"
                  : "text-[#7a95b5] hover:bg-[#f7fafd] hover:text-[#3a5272]"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>All Reports</span>
              {!loading && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    activeTab === "all"
                      ? "bg-[#dbeafe] text-[#1e5fa8]"
                      : "bg-[#f0f4f8] text-[#3a5272]"
                  }`}
                >
                  {visibleReports.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleTabSelect("favorites")}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition-colors ${
                activeTab === "favorites"
                  ? "bg-[#f0f6ff] text-[#1e5fa8]"
                  : "text-[#7a95b5] hover:bg-[#f7fafd] hover:text-[#3a5272]"
              }`}
            >
              <Star className="h-3.5 w-3.5" />
              <span>Favorites</span>
              {!loading && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    activeTab === "favorites"
                      ? "bg-[#dbeafe] text-[#1e5fa8]"
                      : "bg-[#f0f4f8] text-[#3a5272]"
                  }`}
                >
                  {favoriteReports.length}
                </span>
              )}
            </button>
          </div>
        </>
      )}

      {cloneFeedback && (
        <p role={cloneFeedback.error ? "alert" : "status"} className={`mb-4 rounded-lg border px-4 py-3 text-sm ${cloneFeedback.error ? "border-red-200 bg-red-50 text-red-700" : "border-green-200 bg-green-50 text-green-700"}`}>
          {cloneFeedback.message}
        </p>
      )}

      {claimsOnly && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#0c1929]">Claims reports</h2>
          <Link href={baseUrl} className="text-sm font-semibold text-[#1e5fa8] underline">
            Show all reports
          </Link>
        </div>
      )}

      {/* Content */}
      {additionalClaimReports.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {additionalClaimReports.map((kind) => (
            <Link
              key={kind}
              href={`${baseUrl}/${kind}`}
              className="inline-flex items-center gap-2 rounded-lg border border-[#dde6f0] bg-white px-3 py-2 text-sm font-semibold text-[#1e5fa8] hover:border-[#1e5fa8] hover:bg-[#f0f6ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e5fa8]"
            >
              <FileText aria-hidden="true" className="h-4 w-4" />
              {ORIENT_CLAIM_REPORTS[kind].title}
            </Link>
          ))}
        </div>
      )}
      {loading ? (
        <div className="flex items-center justify-center rounded-xl border border-[#dde6f0] bg-white py-12">
          <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#1e5fa8]" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-[#ffd5d3] bg-[#fff0ef] py-12 text-center">
          <p className="text-red-600">{error}</p>
        </div>
      ) : filteredReports.length === 0 && !additionalClaimReports.length ? (
        <div className="rounded-xl border border-dashed border-[#c8d8eb] bg-white py-12 text-center">
          <BarChart3 className="mx-auto mb-3 h-8 w-8 text-[#7a95b5]" />
          <p className="text-sm text-[#3a5272]">
            {activeTab === "favorites"
              ? "No favorite reports yet."
              : claimsOnly
                ? "No claims reports are available."
                : canManage
                ? "No reports found. Create your first report to get started."
                : "No reports are currently assigned to your role."}
          </p>
        </div>
      ) : (
        <div className="grid gap-3.5">
          {filteredReports.map((report) => {
            const reportId = report._id || report.id || "";
            const kind = showClaimReports ? publishedClaimReportKind(reportId) : undefined;
            const entry = kind ? {
              ...report,
              reportName: ORIENT_CLAIM_REPORTS[kind].title,
              description: ORIENT_CLAIM_REPORTS[kind].description,
            } : report;
            return (
              <ReportCard
                key={reportId}
                report={entry}
                isFavorite={isReportFavoriteForUser(report, user)}
                canManage={canManage}
                onFavoriteToggle={handleFavoriteToggle}
                onClick={kind ? () => router.push(`${baseUrl}/${kind}`) : handleReportClick}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onClone={canClone ? handleClone : undefined}
                cloning={cloningIds.includes(reportId)}
                isMenuOpen={openMenuId === reportId}
                onMenuOpen={setOpenMenuId}
                onMenuClose={() => setOpenMenuId(null)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
