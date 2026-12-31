"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, Eye, FileText, Pencil, Plus, Star } from "lucide-react";

export interface ReportsHeaderTabCounts {
  all: number;
  favorites: number;
}

export interface ReportsHeaderProps {
  baseUrl: string;
  eyebrow: string;
  title: string;
  statusBadge?: "draft" | "published" | null;
  backHref?: string | null;
  activeTab: "all" | "favorites" | "new" | "view" | "edit" | "custom";
  customEnabled?: boolean;
  activeReportLabel?: string;
  counts?: ReportsHeaderTabCounts | null;
  canManage?: boolean;
  actionsSlotRef?: (el: HTMLDivElement | null) => void;
  defaultActions?: ReactNode;
}

export function ReportsHeader({
  baseUrl,
  eyebrow,
  title,
  statusBadge,
  backHref,
  activeTab,
  customEnabled,
  activeReportLabel,
  counts,
  canManage = true,
  actionsSlotRef,
  defaultActions,
}: ReportsHeaderProps) {
  return (
    <>
      {/* Fixed Top Header */}
      <header className="flex-shrink-0 border-b border-[#dde6f0] bg-white px-6 py-4">
        <div className="mx-auto flex container flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            {backHref && (
              <Link
                href={backHref}
                aria-label="Back to Reports"
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg border border-[#dde6f0] bg-white text-[#3a5272] transition hover:border-[#c8d8eb] hover:bg-[#f7fafd] hover:text-[#1e5fa8]"
              >
                <ChevronLeft className="h-4 w-4" />
              </Link>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#7a95b5]">
                  {eyebrow}
                </span>
                {statusBadge && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                      statusBadge === "published"
                        ? "bg-[#e6f8f3] text-[#006a4e]"
                        : "bg-[#fef3c7] text-[#92400e]"
                    }`}
                  >
                    {statusBadge}
                  </span>
                )}
              </div>
              <h1 className="truncate text-xl font-bold tracking-tight text-[#0c1929]">
                {title}
              </h1>
            </div>
          </div>

          <div className="flex flex-shrink-0 items-center gap-2.5">
            {actionsSlotRef ? (
              <div
                ref={actionsSlotRef}
                className="flex flex-shrink-0 items-center gap-2.5 empty:hidden"
              />
            ) : null}
            {defaultActions}
          </div>
        </div>
      </header>

      {/* Fixed Sub-navigation Tabs */}
      <nav
        aria-label="Reports sections"
        className="flex-shrink-0 border-b border-[#dde6f0] bg-white px-6"
      >
        <div className="mx-auto flex container items-center gap-1 overflow-x-auto">
          <Link
            href={baseUrl}
            className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs transition whitespace-nowrap ${
              activeTab === "all"
                ? "border-[#1e5fa8] font-bold text-[#1e5fa8]"
                : "border-transparent font-semibold text-[#3a5272] hover:text-[#1e5fa8]"
            }`}
          >
            <FileText
              className={`h-3.5 w-3.5 ${
                activeTab === "all" ? "text-[#1e5fa8]" : "text-[#7a95b5]"
              }`}
            />
            <span>All Reports</span>
            {counts && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  activeTab === "all"
                    ? "bg-[#dbeafe] text-[#1e5fa8]"
                    : "bg-[#f0f4f8] text-[#3a5272]"
                }`}
              >
                {counts.all}
              </span>
            )}
          </Link>

          <Link
            href={`${baseUrl}?tab=favorites`}
            className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs transition whitespace-nowrap ${
              activeTab === "favorites"
                ? "border-[#1e5fa8] font-bold text-[#1e5fa8]"
                : "border-transparent font-semibold text-[#3a5272] hover:text-[#1e5fa8]"
            }`}
          >
            <Star
              className={`h-3.5 w-3.5 ${
                activeTab === "favorites" ? "text-[#1e5fa8]" : "text-[#7a95b5]"
              }`}
            />
            <span>Favorites</span>
            {counts && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  activeTab === "favorites"
                    ? "bg-[#dbeafe] text-[#1e5fa8]"
                    : "bg-[#f0f4f8] text-[#3a5272]"
                }`}
              >
                {counts.favorites}
              </span>
            )}
          </Link>

          {canManage && (
            <Link
              href={`${baseUrl}/new`}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs transition whitespace-nowrap ${
                activeTab === "new"
                  ? "border-[#1e5fa8] font-bold text-[#1e5fa8]"
                  : "border-transparent font-semibold text-[#3a5272] hover:text-[#1e5fa8]"
              }`}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Report</span>
            </Link>
          )}

          {customEnabled && (
            <Link href={`${baseUrl}/custom`} className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs transition whitespace-nowrap ${activeTab === "custom" ? "border-[#1e5fa8] font-bold text-[#1e5fa8]" : "border-transparent font-semibold text-[#3a5272] hover:text-[#1e5fa8]"}`}>
              <FileText className="h-3.5 w-3.5" />
              <span>Custom Reports</span>
              <span className={"rounded-full px-2 py-0.5 text-[10px] font-bold " + (activeTab === "custom" ? "bg-[#dbeafe] text-[#1e5fa8]" : "bg-[#f0f4f8] text-[#3a5272]")}>1</span>
            </Link>
          )}

          {customEnabled && (
            <Link href={`${baseUrl}/custom`} className={`inline-flex items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs transition whitespace-nowrap ${activeTab === "custom" ? "border-[#1e5fa8] font-bold text-[#1e5fa8]" : "border-transparent font-semibold text-[#3a5272] hover:text-[#1e5fa8]"}`}>
              <FileText className="h-3.5 w-3.5" />
              <span>Custom Reports</span>
              <span className={"rounded-full px-2 py-0.5 text-[10px] font-bold " + (activeTab === "custom" ? "bg-[#dbeafe] text-[#1e5fa8]" : "bg-[#f0f4f8] text-[#3a5272]")}>1</span>
            </Link>
          )}

          {(activeTab === "view" || activeTab === "edit") && activeReportLabel && (
            <span className="inline-flex items-center gap-1.5 border-b-2 border-[#1e5fa8] px-3.5 py-2.5 text-xs font-bold text-[#1e5fa8] whitespace-nowrap">
              {activeTab === "edit" ? (
                <Pencil className="h-3 w-3" />
              ) : (
                <Eye className="h-3.5 w-3.5" />
              )}
              <span className="max-w-[200px] truncate">{activeReportLabel}</span>
            </span>
          )}
        </div>
      </nav>
    </>
  );
}
