"use client";

import { historyAction, historyActor, managerDeadline, movementLabel } from "@/lib/inbox-claim-display";

import { useCallback, useEffect, useState } from "react";
import { Modal } from "@/components/project-admin/shared/modal";
import { If2Toast, type ToastState } from "@/components/accounts/if2-toast";
import { inboxItemsService, type InboxItem, type InboxFilters, type InboxPagination, type InboxAvailableAction, type InboxRoutingReason, type InboxPaRoutingTag } from "@/lib/api/inbox-items-service";
import { inboxService, type ApprovalHistoryEntry } from "@/lib/api/inbox-service";
import { ActionHistoryButton } from "@/components/inbox/action-history-drawer";
import { ActionFileHint } from "@/components/inbox/action-file-hint";
import { inboxFileUrl } from "@/components/inbox/inbox-format";
import {
  ACTION_FILE_ACCEPT,
  ACTION_FILE_HINT,
  ACTION_FILE_TYPE_ERROR,
  isAllowedActionFile,
} from "@/lib/inbox-action-file";
import {
  actionTone,
  capitalize,
  formatDateTime,
  formatFieldValue,
  hexToBadgeStyle,
  resolveFields,
  timeAgo,
  toneColor,
  type ResolvedField,
} from "./inbox-format";
import { AuthedImage } from "./authed-image";
import { ALREADY_HANDLED, bulkOutcome, isAlreadyHandled } from "./action-outcome";
import { useAuth } from "@/lib/auth/auth-context";
import { canUseControl } from "@/lib/auth/sub-admin";
import { useRejectionReasonLookup } from "@/hooks/use-rejection-reason-lookup";
import { resolveRejectRules } from "@/lib/approval/rejection-reasons";

interface InboxItemsPageProps {
  projectId: string;
  projectName: string;
}

const SLA_COLORS: Record<string, { bg: string; color: string }> = {
  OnTime: { bg: "#dcfce7", color: "#16a34a" },
  Warning: { bg: "#fef3c7", color: "#d97706" },
  Breached: { bg: "#fee2e2", color: "#dc2626" },
};

const WHY_STYLES: Record<InboxRoutingReason, { label: string; bg: string; color: string }> = {
  no_manager: { label: "No manager", bg: "#ffedd5", color: "#c2410c" },
  sla_escalated: { label: "Escalated", bg: "#fee2e2", color: "#dc2626" },
  with_pa: { label: "With PAs", bg: "#f1f5f9", color: "#475569" },
  manager: { label: "Manager", bg: "#f1f5f9", color: "#475569" },
};

const WHY_TAG_STYLES: Record<InboxPaRoutingTag, { label: string; bg: string; color: string }> = {
  no_manager: WHY_STYLES.no_manager,
  sla_escalated: WHY_STYLES.sla_escalated,
  manager_inactive: { label: "Manager Inactive", bg: "#f3e8ff", color: "#7e22ce" },
};

const PA_REASON_FILTERS: InboxPaRoutingTag[] = ["no_manager", "sla_escalated", "manager_inactive"];

/** One badge per reason the row is with the PAs; the single routing reason otherwise. */
function whyBadges(item: InboxItem): Array<{ label: string; bg: string; color: string }> {
  const badges = item.routingReasons?.length
    ? item.routingReasons.map((tag) => WHY_TAG_STYLES[tag])
    : [WHY_STYLES[item.routingReason] ?? WHY_STYLES.with_pa];
  const movedChip =
    typeof item.moduleData?.movedChipLabel === "string"
      ? item.moduleData.movedChipLabel.trim()
      : "";
  if (movedChip) {
    return [...badges, { label: movedChip, bg: "#ffedd5", color: "#c2410c" }];
  }
  return badges;
}

const GRID_COLUMNS = "32px 1.4fr 0.85fr 1.2fr 1fr 1.1fr 1.1fr 1fr";

type InboxSortKey = "submittedDate" | "updatedAt" | "slaDeadline";

function SortHeader({
  label,
  sortKey,
  activeKey,
  direction,
  onSort,
}: {
  label: string;
  sortKey: InboxSortKey;
  activeKey: InboxSortKey;
  direction: "asc" | "desc";
  onSort: (key: InboxSortKey) => void;
}) {
  const active = activeKey === sortKey;
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      style={{
        all: "unset",
        cursor: "pointer",
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        color: active ? "#334155" : "inherit",
      }}
      title={`Sort by ${label}`}
    >
      {label}
      <span style={{ fontSize: 9, opacity: active ? 1 : 0.35 }}>
        {active ? (direction === "asc" ? "▲" : "▼") : "↕"}
      </span>
    </button>
  );
}

function paSlaCell(item: InboxItem): { label: string; bg: string; color: string } {
  if (item.routingReason === "manager") {
    const deadline = managerDeadline(item);
    return { label: deadline ? item.slaStatus + " · Due " + deadline : item.slaStatus, ...(SLA_COLORS[item.slaStatus] ?? SLA_COLORS.OnTime) };
  }
  if (item.routingReason === "sla_escalated") {
    return {
      label: item.paDueAt ? formatDateTime(item.paDueAt) : "Escalated",
      ...SLA_COLORS.Breached,
    };
  }
  if (item.paDueAt) {
    const overdue = new Date(item.paDueAt).getTime() < Date.now();
    return {
      label: formatDateTime(item.paDueAt),
      ...(overdue ? SLA_COLORS.Breached : { bg: "#ffedd5", color: "#c2410c" }),
    };
  }
  if (item.routingReasons?.includes("manager_inactive")) {
    return WHY_TAG_STYLES.manager_inactive;
  }
  if (item.routingReason === "no_manager") {
    return { label: "No manager", bg: "#ffedd5", color: "#c2410c" };
  }
  return { label: "With PAs", bg: "#f1f5f9", color: "#475569" };
}

export function InboxItemsPage({ projectId, projectName }: InboxItemsPageProps) {
  const { user } = useAuth();
  const canExport = canUseControl(user, { adminOnly: true });

  // List state
  const [items, setItems] = useState<InboxItem[]>([]);
  const [pagination, setPagination] = useState<InboxPagination>({
    page: 1,
    pageSize: 20,
    totalItems: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Dynamic filters from API. Module options are captured from the
  // unfiltered response and kept stable so the dropdown always shows every
  // module even after a filter is applied (a filtered response only reports
  // the filtered module).
  const [moduleOptions, setModuleOptions] = useState<{ value: string; label: string }[]>([]);

  // Filters — default newest submitted first; date columns are sortable
  const [filterModule, setFilterModule] = useState("");
  const [filterPaReason, setFilterPaReason] = useState("");
  const [exporting, setExporting] = useState(false);
  const [sortBy, setSortBy] = useState<InboxSortKey>("submittedDate");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);

  // Selection for bulk actions
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Detail dialog state
  const [detailItem, setDetailItem] = useState<InboxItem | null>(null);

  // Remark dialog state
  const [remarkDialogOpen, setRemarkDialogOpen] = useState(false);
  const [remarkAction, setRemarkAction] = useState<"reject" | "send-back" | "approve">("reject");
  const [remarkTargetIds, setRemarkTargetIds] = useState<string[]>([]);
  const [remarkRequired, setRemarkRequired] = useState(true);
  const [remarkText, setRemarkText] = useState("");
  const [remarkFile, setRemarkFile] = useState<File | null>(null);
  const [remarkFileTypeError, setRemarkFileTypeError] = useState(false);
  const [remarkSubmitting, setRemarkSubmitting] = useState(false);
  const [rejectReasonKey, setRejectReasonKey] = useState("");

  // Reject: the selected flows decide whether a reason is shown and what is required.
  const isRejectDialog = remarkDialogOpen && remarkAction === "reject";
  const rejectLookup = useRejectionReasonLookup(isRejectDialog ? remarkTargetIds : null);
  const rejectRules = resolveRejectRules(rejectLookup.lookup, rejectReasonKey, remarkTargetIds);
  const effectiveRemarkRequired = remarkAction === "reject" ? rejectRules.remarksRequired : remarkRequired;
  const rejectNotReady =
    remarkAction === "reject" &&
    (rejectLookup.status !== "ready" ||
      Boolean(rejectRules.blockedMessage) ||
      (rejectRules.showDropdown && rejectRules.reasonRequired && !rejectReasonKey));

  // Fetch items
  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters: InboxFilters = {
        projectId,
        status: "Pending_Approval",
        page,
        pageSize: 20,
        sortBy,
        sortDirection,
      };
      if (filterModule) filters.module = filterModule;
      if ((PA_REASON_FILTERS as string[]).includes(filterPaReason)) {
        filters.paReason = filterPaReason as InboxPaRoutingTag;
      }

      const res = await inboxItemsService.getAssignedToMe(filters);
      setItems(res.items);
      setPagination(res.pagination);

      // Capture module options only from the UNFILTERED response so the
      // full list stays available. Prefer availableFilters; fall back to
      // summary.byModule, then to the modules present in the returned items.
      const isUnfiltered = !filterModule && !filterPaReason;
      if (isUnfiltered) {
        const moduleFilter = res.availableFilters.find((f) => f.filterKey === "module");
        let modOpts = moduleFilter?.options ?? [];
        if (modOpts.length === 0 && res.summary.byModule) {
          modOpts = Object.keys(res.summary.byModule).map((key) => ({
            value: key,
            label: capitalize(key),
          }));
        }
        if (modOpts.length === 0) {
          const uniqueModules = Array.from(new Set(res.items.map((i) => i.module))).filter(Boolean);
          modOpts = uniqueModules.map((m) => ({ value: m, label: capitalize(m) }));
        }
        if (modOpts.length > 0) setModuleOptions(modOpts);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load inbox items");
    } finally {
      setLoading(false);
      setInitialLoaded(true);
    }
  }, [projectId, page, filterModule, filterPaReason, sortBy, sortDirection]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  useEffect(() => {
    setPage(1);
  }, [filterModule, filterPaReason]);

  const handleSort = (key: InboxSortKey) => {
    if (sortBy === key) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(key);
      setSortDirection(key === "slaDeadline" ? "asc" : "desc");
    }
    setPage(1);
  };

  // Selection helpers
  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.inboxItemId)));
    }
  };

  const moduleFilterOptions = moduleOptions;

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await inboxItemsService.exportPaSlaReport(
        projectId,
        filterModule || undefined,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "PA_Inbox_Export.xlsx";
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setToast({
        type: "error",
        message: err instanceof Error ? err.message : "Export failed",
      });
    } finally {
      setExporting(false);
    }
  };

  // ─── Actions ────────────────────────────────────────────────────────────

  // Handle a per-item action button from the detail dialog
  const handleItemAction = (item: InboxItem, action: InboxAvailableAction) => {
    const key = action.actionKey;
    setRemarkAction(key as "reject" | "send-back" | "approve");
    setRemarkTargetIds([item.inboxItemId]);
    setRemarkRequired(key === "send-back" ? action.remarksRequired : key === "reject" || action.remarksRequired);
    setRemarkText("");
    setRemarkFile(null);
    setRemarkFileTypeError(false);
    setRejectReasonKey("");
    setRemarkDialogOpen(true);
  };

  // Bulk action openers
  const openBulkRemark = (action: "reject" | "send-back" | "approve") => {
    setRemarkAction(action);
    setRemarkTargetIds(Array.from(selectedIds));
    setRemarkRequired(action !== "approve");
    setRemarkText("");
    setRemarkFile(null);
    setRemarkFileTypeError(false);
    setRejectReasonKey("");
    setRemarkDialogOpen(true);
  };

  const handleRemarkSubmit = async () => {
    if (effectiveRemarkRequired && !remarkText.trim()) return;
    if (rejectNotReady) return;
    const needsFile = remarkAction === "approve" || remarkAction === "reject";
    if (needsFile && !remarkFile) return;
    const remarks = remarkText.trim() || (remarkAction === "approve" ? "Approved" : "");
    setRemarkSubmitting(true);
    try {
      const ids = remarkTargetIds;
      const single = ids.length === 1;
      const attachment = needsFile && remarkFile
        ? await inboxService.uploadActionFile(remarkFile)
        : null;

      let problem: string | null = null;
      if (remarkAction === "approve") {
        if (!attachment) return;
        if (single) await inboxItemsService.approve(ids[0], remarks, attachment);
        else problem = bulkOutcome(await inboxItemsService.bulkApprove(ids, remarks, attachment), "approved");
      } else if (remarkAction === "reject") {
        if (!attachment) return;
        const reasonKey = rejectRules.showDropdown && rejectReasonKey ? rejectReasonKey : undefined;
        const rejectIds = rejectRules.rejectIds;
        if (single) {
          await inboxItemsService.reject(rejectIds[0], remarks, attachment, reasonKey);
        } else {
          const result = await inboxItemsService.bulkReject(rejectIds, remarks, attachment, reasonKey);
          problem = bulkOutcome(result, "rejected", rejectRules.skippedIds.length);
        }
      } else {
        if (single) await inboxItemsService.sendBack(ids[0], remarks);
        else await inboxItemsService.bulkSendBack(ids, remarks);
      }

      setRemarkDialogOpen(false);
      setDetailItem(null);
      const label =
        remarkAction === "approve" ? "approved" : remarkAction === "reject" ? "rejected" : "sent back";
      setToast(
        problem
          ? { type: "error", message: problem }
          : { type: "success", message: single ? `Request ${label}.` : `${ids.length} requests ${label}.` },
      );
      setSelectedIds(new Set());
      await loadItems();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Action failed";
      if (isAlreadyHandled(message)) {
        setRemarkDialogOpen(false);
        setDetailItem(null);
        setSelectedIds(new Set());
        setToast({ type: "error", message: ALREADY_HANDLED });
        await loadItems();
      } else {
        setToast({ type: "error", message });
      }
    } finally {
      setRemarkSubmitting(false);
    }
  };

  const isBulkRemark = remarkTargetIds.length > 1;
  const remarkTitle =
    remarkAction === "approve"
      ? isBulkRemark ? "Approve Requests" : "Approve Request"
      : remarkAction === "reject"
        ? isBulkRemark ? "Reject Requests" : "Reject Request"
        : isBulkRemark ? "Send Back Requests" : "Send Back Request";

  // ─── Render ─────────────────────────────────────────────────────────────

  return (
    <div className="att-config-page">
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      {/* Header */}
      <div className="pa-page-header">
        <div>
          <div className="pa-eyebrow">Inbox</div>
          <div className="pa-page-title">Pending Approvals</div>
          <div className="pa-page-desc">
            Review and action pending requests for {projectName}.
          </div>
        </div>
        <ActionHistoryButton projectId={projectId} />
      </div>

      {/* Filters */}
      <div
        style={{
          display: "flex",
          gap: 12,
          marginBottom: 16,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <select
          className="form-input"
          value={filterModule}
          onChange={(e) => setFilterModule(e.target.value)}
          style={{ width: "auto", minWidth: 140 }}
        >
          <option value="">All Modules</option>
          {moduleFilterOptions.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>

        <select
          className="form-input"
          value={filterPaReason}
          onChange={(e) => setFilterPaReason(e.target.value)}
          style={{ width: "auto", minWidth: 150 }}
        >
          <option value="">All Why</option>
          <option value="no_manager">No manager</option>
          <option value="sla_escalated">Escalated</option>
          <option value="manager_inactive">Manager Inactive</option>
        </select>

        {canExport ? (
          <button
            type="button"
            className="btn btn-secondary"
            style={{ fontSize: 12, padding: "6px 14px", marginLeft: "auto" }}
            onClick={handleExport}
            disabled={exporting}
          >
            {exporting ? "Exporting…" : "Export"}
          </button>
        ) : null}

        {/* Inline updating indicator (shown during refetch after first load) */}
        {initialLoaded && loading && (
          <span
            style={{
              fontSize: 12,
              color: "var(--text-muted, #94a3b8)",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span
              style={{
                width: 12,
                height: 12,
                border: "2px solid var(--border, #cbd5e1)",
                borderTopColor: "var(--primary, #4f46e5)",
                borderRadius: "50%",
                display: "inline-block",
                animation: "spin 0.7s linear infinite",
              }}
              aria-hidden
            />
            Updating…
          </span>
        )}
      </div>

      {/* Bulk actions bar */}
      {selectedIds.size > 0 && (
        <div
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
            marginBottom: 16,
            padding: "10px 16px",
            background: "var(--primary-light, #e0e7ff)",
            borderRadius: 8,
          }}
        >
          <span style={{ fontSize: 13, fontWeight: 500 }}>
            {selectedIds.size} selected
          </span>
          <button
            type="button"
            className="btn btn-primary"
            style={{ fontSize: 12, padding: "5px 12px" }}
            onClick={() => openBulkRemark("approve")}
          >
            Approve All
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ fontSize: 12, padding: "5px 12px" }}
            onClick={() => openBulkRemark("reject")}
          >
            Reject All
          </button>
        </div>
      )}

      {/* Error */}
      {error && (
        <div
          className="pa-info-banner"
          style={{
            color: "var(--red)",
            background: "var(--red-light)",
            borderColor: "var(--red-mid)",
            marginBottom: 16,
          }}
        >
          {error}
        </div>
      )}

      {/* Initial loading (first load only) */}
      {!initialLoaded && loading && (
        <div className="pa-loading">Loading inbox items…</div>
      )}

      {/* Empty */}
      {initialLoaded && !loading && !error && items.length === 0 && (
        <div className="pa-info-banner" style={{ marginBottom: 16 }}>
          No pending approvals found.
        </div>
      )}

      {/* Items list */}
      {items.length > 0 && (
        <>
          {/* Select all */}
          <div style={{ marginBottom: 12 }}>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={selectedIds.size === items.length && items.length > 0}
                onChange={toggleSelectAll}
                style={{ accentColor: "var(--primary, #4f46e5)" }}
              />
              Select all
            </label>
          </div>

          {/* Table-style list */}
          <div
            style={{
              border: "1px solid var(--border, #e2e8f0)",
              borderRadius: 8,
              overflowX: "auto",
              opacity: loading ? 0.6 : 1,
              transition: "opacity 0.15s",
              pointerEvents: loading ? "none" : "auto",
            }}
          >
            {/* Header row */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: GRID_COLUMNS,
                minWidth: 1100,
                padding: "10px 16px",
                background: "var(--bg-muted, #f8fafc)",
                borderBottom: "1px solid var(--border, #e2e8f0)",
                fontSize: 11,
                fontWeight: 600,
                color: "var(--text-muted, #64748b)",
                textTransform: "uppercase",
                letterSpacing: "0.03em",
              }}
            >
              <span />
              <span>Submitted By</span>
              <span>Why</span>
              <span>Pending manager</span>
              <span>Request Type</span>
              <SortHeader
                label="Submitted"
                sortKey="submittedDate"
                activeKey={sortBy}
                direction={sortDirection}
                onSort={handleSort}
              />
              <SortHeader
                label="With you since"
                sortKey="updatedAt"
                activeKey={sortBy}
                direction={sortDirection}
                onSort={handleSort}
              />
              <SortHeader
                label="SLA"
                sortKey="slaDeadline"
                activeKey={sortBy}
                direction={sortDirection}
                onSort={handleSort}
              />
            </div>

            {/* Item rows */}
            {items.map((item) => {
              const slaCell = paSlaCell(item);
              const whyStyles = whyBadges(item);
              const isSelected = selectedIds.has(item.inboxItemId);

              return (
                <div
                  key={item.inboxItemId}
                  style={{
                    display: "grid",
                    gridTemplateColumns: GRID_COLUMNS,
                    minWidth: 1100,
                    padding: "12px 16px",
                    borderBottom: "1px solid var(--border, #f1f5f9)",
                    background: isSelected ? "var(--primary-light, #e0e7ff)" : "#fff",
                    cursor: "pointer",
                    alignItems: "center",
                  }}
                  onClick={() => setDetailItem(item)}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={(e) => {
                      e.stopPropagation();
                      toggleSelect(item.inboxItemId);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    style={{ accentColor: "var(--primary, #4f46e5)" }}
                  />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500, color: "#0f172a" }}>
                      {item.submittedBy.displayName || "Unknown"}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted, #94a3b8)" }}>
                      {item.submittedBy.employeeId
                        ? `${item.submittedBy.employeeId} · ${capitalize(item.module)}`
                        : capitalize(item.module)}
                    </div>
                  </div>
                  <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {whyStyles.map((whyStyle) => (
                      <span
                        key={whyStyle.label}
                        style={{
                          fontSize: 11,
                          padding: "2px 8px",
                          borderRadius: 10,
                          background: whyStyle.bg,
                          color: whyStyle.color,
                          fontWeight: 600,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {whyStyle.label}
                      </span>
                    ))}
                  </span>
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 500, color: "#0f172a" }}>
                      {item.pendingManager?.displayName || "—"}
                    </div>
                    {item.pendingManager?.employeeId ? (
                      <div style={{ fontSize: 11, color: "var(--text-muted, #94a3b8)" }}>
                        {item.pendingManager.employeeId}
                      </div>
                    ) : null}
                  </div>
                  <span style={{ fontSize: 13, color: "#334155", textTransform: "capitalize" }}>
                    {item.requestType}
                    {movementLabel(item) && <small style={{ display: "block", textTransform: "none" }}>{movementLabel(item)}</small>}
                  </span>
                  <span style={{ fontSize: 12, color: "#475569" }}>
                    {item.submittedDate ? formatDateTime(item.submittedDate) : "—"}
                  </span>
                  <span style={{ fontSize: 12, color: "#475569" }}>
                    {item.updatedAt ? formatDateTime(item.updatedAt) : "—"}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      padding: "2px 8px",
                      borderRadius: 10,
                      background: slaCell.bg,
                      color: slaCell.color,
                      fontWeight: 500,
                      textAlign: "center",
                    }}
                  >
                    {slaCell.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: 12,
                marginTop: 20,
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                style={{ fontSize: 12, padding: "5px 12px" }}
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span style={{ fontSize: 13, color: "#475569" }}>
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ fontSize: 12, padding: "5px 12px" }}
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}

      {/* Detail Dialog */}
      <Modal
        open={!!detailItem}
        onClose={() => setDetailItem(null)}
        title="Request Details"
        width={560}
        footer={
          detailItem ? (
            <div style={{ display: "flex", gap: 8, width: "100%", justifyContent: "flex-end" }}>
              {detailItem.availableActions
                .filter((a) => a.enabled && a.actionKey !== "send-back")
                .map((action) => {
                  const tone = actionTone(action.color);
                  const hex = toneColor(tone);
                  const solid = action.actionKey === "approve";
                  return (
                    <button
                      key={action.actionKey}
                      type="button"
                      className={solid ? "btn btn-primary" : "btn btn-secondary"}
                      style={
                        solid
                          ? { background: hex, borderColor: hex }
                          : { color: hex, borderColor: hex }
                      }
                      onClick={() => handleItemAction(detailItem, action)}
                      disabled={remarkSubmitting}
                    >
                      {remarkSubmitting && solid ? "Processing…" : action.label}
                    </button>
                  );
                })}
            </div>
          ) : undefined
        }
      >
        {detailItem && <DetailContent item={detailItem} />}
      </Modal>

      {/* Remark / Confirmation Dialog */}
      <Modal
        open={remarkDialogOpen}
        onClose={() => setRemarkDialogOpen(false)}
        title={remarkTitle}
        width={440}
        footer={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setRemarkDialogOpen(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleRemarkSubmit}
              disabled={
                (effectiveRemarkRequired && !remarkText.trim()) ||
                ((remarkAction === "approve" || remarkAction === "reject") && !remarkFile) ||
                rejectNotReady ||
                remarkSubmitting
              }
            >
              {remarkSubmitting ? "Submitting…" : "Confirm"}
            </button>
          </>
        }
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {isRejectDialog && rejectLookup.status === "loading" ? (
            <span style={{ fontSize: 12, color: "#64748b" }}>Loading rejection reasons…</span>
          ) : null}
          {isRejectDialog && rejectLookup.status === "error" ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12, color: "#dc2626" }}>{rejectLookup.error}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={rejectLookup.retry}>
                Retry
              </button>
            </div>
          ) : null}
          {isRejectDialog && rejectLookup.status === "ready" && rejectRules.blockedMessage ? (
            <span style={{ fontSize: 12, color: "#dc2626" }}>{rejectRules.blockedMessage}</span>
          ) : null}
          {isRejectDialog && rejectLookup.status === "ready" && !rejectRules.blockedMessage && rejectRules.blockedNote ? (
            <span style={{ fontSize: 12, color: "#92400e", background: "#fef3c7", padding: "8px 10px", borderRadius: 6 }}>
              {rejectRules.blockedNote}
            </span>
          ) : null}
          {isRejectDialog && rejectLookup.status === "ready" && !rejectRules.blockedMessage && rejectRules.showDropdown ? (
            <>
              <label className="form-label" htmlFor="paRejectReason">
                Reason {rejectRules.reasonRequired ? <span className="req">*</span> : <span style={{ textTransform: "none", letterSpacing: 0, color: "#1e5fa8" }}>Optional</span>}
              </label>
              <select
                id="paRejectReason"
                className="form-input"
                value={rejectReasonKey}
                onChange={(e) => setRejectReasonKey(e.target.value)}
              >
                <option value="">Select a reason</option>
                {rejectRules.options.map((option) => (
                  <option key={option.key} value={option.key}>
                    {option.requiresRemarks ? `${option.label} (Needs remarks)` : option.label}
                  </option>
                ))}
              </select>
            </>
          ) : null}
          <label className="form-label">
            Remarks{" "}
            {effectiveRemarkRequired ? (
              <span className="req">*</span>
            ) : isRejectDialog && rejectRules.showDropdown ? (
              <span style={{ textTransform: "none", letterSpacing: 0, color: "#1e5fa8" }}>Optional</span>
            ) : null}
          </label>
          <textarea
            className="form-input"
            value={remarkText}
            onChange={(e) => setRemarkText(e.target.value)}
            placeholder={
              isRejectDialog && rejectRules.showDropdown
                ? "Add a note for the employee…"
                : effectiveRemarkRequired
                  ? "Enter remarks…"
                  : "Optional remarks…"
            }
            rows={4}
            style={{ resize: "vertical" }}
          />
          {isBulkRemark && (
            <span style={{ fontSize: 12, color: "#64748b" }}>
              This will apply to {remarkTargetIds.length} selected items.
              {(remarkAction === "approve" || remarkAction === "reject")
                ? ` The same attachment is added to every request. ${ACTION_FILE_HINT}.`
                : ""}
            </span>
          )}
          {(remarkAction === "approve" || remarkAction === "reject") && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label className="form-label">
                Attachment <span className="req">*</span>
              </label>
              <ActionFileHint />
              <input
                key={remarkDialogOpen ? "open" : "closed"}
                type="file"
                accept={ACTION_FILE_ACCEPT}
                className="form-input"
                onChange={(e) => {
                  const next = e.target.files?.[0] ?? null;
                  if (next && !isAllowedActionFile(next)) {
                    setRemarkFile(null);
                    setRemarkFileTypeError(true);
                    e.target.value = "";
                    return;
                  }
                  setRemarkFile(next);
                  setRemarkFileTypeError(false);
                }}
              />
              {remarkFile ? (
                <span style={{ fontSize: 12, color: "#334155" }}>{remarkFile.name}</span>
              ) : null}
              {remarkFileTypeError ? (
                <span style={{ fontSize: 12, color: "#dc2626" }}>{ACTION_FILE_TYPE_ERROR}</span>
              ) : null}
            </div>
          )}
        </div>
      </Modal>

      <If2Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

// ─── Detail Content (header + metadata-driven fields) ─────────────────────

function DetailContent({ item }: { item: InboxItem }) {
  const statusCfg = item.displayMetadata.statusConfig[item.currentStatus];
  const statusBadge = hexToBadgeStyle(statusCfg?.colorCode);
  const slaStyle = paSlaCell(item);
  const whyStyles = whyBadges(item);

  const fields = resolveFields(item.displayMetadata.sections, item.moduleData);
  const textFields = fields.filter((f) => !f.isImage);
  const imageFields = fields.filter((f) => f.isImage);
  const [history, setHistory] = useState<ApprovalHistoryEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    inboxService
      .getDetails(item.inboxItemId)
      .then((details) => {
        if (!cancelled) setHistory(details.approvalHistory ?? []);
      })
      .catch(() => {
        if (!cancelled) setHistory([]);
      });
    return () => {
      cancelled = true;
    };
  }, [item.inboxItemId]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 12,
          padding: 12,
          background: "var(--bg-muted, #f8fafc)",
          borderRadius: 6,
        }}
      >
        <div>
          <div style={{ fontSize: 15, fontWeight: 600, color: "#0f172a" }}>
            {item.submittedBy.displayName || "Unknown"}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted, #94a3b8)", marginTop: 2 }}>
            {item.submittedBy.employeeId ? `${item.submittedBy.employeeId} · ` : ""}
            {capitalize(item.module)} · {item.requestType}
          </div>
          {typeof item.moduleData?.movedBanner === "string" && item.moduleData.movedBanner.trim() && (
            <div
              role="note"
              style={{
                marginTop: 8,
                padding: "8px 10px",
                borderRadius: 6,
                background: "#fff7ed",
                border: "1px solid #fed7aa",
                color: "#9a3412",
                fontSize: 12,
                fontWeight: 500,
              }}
            >
              {item.moduleData.movedBanner}
            </div>
          )}
          <div style={{ fontSize: 12, color: "#334155", marginTop: 6 }}>
            Pending manager:{" "}
            <span style={{ fontWeight: 500, color: "#0f172a" }}>
              {item.pendingManager?.displayName || "—"}
            </span>
            {item.pendingManager?.employeeId
              ? ` (${item.pendingManager.employeeId})`
              : ""}
          </div>
          <div style={{ fontSize: 11, color: "var(--text-muted, #94a3b8)", marginTop: 4 }}>
            {item.submittedDate ? formatDateTime(item.submittedDate) : timeAgo(item.submittedDate)}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
          <span
            style={{
              fontSize: 11,
              padding: "2px 10px",
              borderRadius: 10,
              background: statusBadge.bg,
              border: `1px solid ${statusBadge.border}`,
              color: statusBadge.color,
              fontWeight: 500,
            }}
          >
            {movementLabel(item, history) ?? statusCfg?.displayLabel ?? item.currentStatus.replace(/_/g, " ")}
          </span>
          {whyStyles.map((whyStyle) => (
            <span
              key={whyStyle.label}
              style={{
                fontSize: 10,
                padding: "1px 8px",
                borderRadius: 8,
                background: whyStyle.bg,
                color: whyStyle.color,
                fontWeight: 600,
              }}
            >
              {whyStyle.label}
            </span>
          ))}
          <span
            style={{
              fontSize: 10,
              padding: "1px 8px",
              borderRadius: 8,
              background: slaStyle.bg,
              color: slaStyle.color,
              fontWeight: 600,
            }}
          >
            SLA: {slaStyle.label}
          </span>
          {item.totalLevels > 1 && (
            <span style={{ fontSize: 11, color: "var(--text-muted, #94a3b8)" }}>
              Level {item.currentLevel} of {item.totalLevels}
            </span>
          )}
        </div>
      </div>

      {/* Text fields — 2-column grid */}
      {textFields.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: 12,
            padding: 12,
            border: "1px solid var(--border, #e2e8f0)",
            borderRadius: 6,
          }}
        >
          {textFields.map((f) => (
            <div key={f.fieldKey}>
              <div
                style={{
                  fontSize: 10,
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                  color: "var(--text-muted, #94a3b8)",
                  marginBottom: 3,
                }}
              >
                {f.label}
              </div>
              <div style={{ fontSize: 13, fontWeight: 500, color: "#0f172a" }}>
                {formatFieldValue(f.value, f.dataType)}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Image fields — full width */}
      {imageFields.map((f) => (
        <ImageField key={f.fieldKey} field={f} />
      ))}

      {history.length > 0 && (
        <div>
          <div
            style={{
              fontSize: 10,
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              color: "var(--text-muted, #94a3b8)",
              marginBottom: 8,
            }}
          >
            Request history
          </div>
          <ol style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {history.map((entry, idx) => (
              <li
                key={`${entry.action}-${entry.actionDate}-${idx}`}
                style={{
                  padding: "8px 0",
                  borderTop: "1px solid var(--border, #e2e8f0)",
                  fontSize: 13,
                }}
              >
                <div>
                  <strong>{historyAction(entry.action)}</strong>
                  {" · "}
                  {historyActor(entry.action, entry.performedBy?.displayName)}
                  {entry.actionDate ? ` · ${formatDateTime(entry.actionDate)}` : ""}
                </div>
                {entry.remarks ? (
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                    {entry.remarks}
                  </div>
                ) : null}
                {entry.attachment?.gcsPath ? (
                  <a
                    href={inboxFileUrl(entry.attachment.gcsPath)}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{ fontSize: 12, display: "inline-block", marginTop: 4 }}
                  >
                    {entry.attachment.fileName}
                  </a>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function ImageField({ field }: { field: ResolvedField }) {
  // Normalize to a list: string → [value], array → as-is, null/empty → []
  const paths = Array.isArray(field.value)
    ? (field.value as unknown[]).filter(
        (v): v is string => typeof v === "string" && v.length > 0
      )
    : typeof field.value === "string" && field.value
      ? [field.value]
      : [];

  return (
    <div>
      <div
        style={{
          fontSize: 10,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          color: "var(--text-muted, #94a3b8)",
          marginBottom: 6,
        }}
      >
        {field.label}
      </div>
      {paths.length === 0 ? (
        <span style={{ fontSize: 13, color: "#0f172a" }}>—</span>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {paths.map((p, idx) => (
            <AuthedImage key={idx} path={p} alt={field.label} size={64} />
          ))}
        </div>
      )}
    </div>
  );
}
