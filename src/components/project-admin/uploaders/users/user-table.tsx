"use client";

import { Allow } from "@/components/auth/allow";
import { isSubAdmin } from "@/lib/auth/sub-admin";
import { useState } from "react";
import { Users, CheckCircle, XCircle } from "lucide-react";
import {
  DataTable,
  type ServerPagination,
} from "@/components/project-admin/shared/data-table";
import { StatCard } from "@/components/project-admin/shared/stat-card";
import { StatusPill } from "@/components/project-admin/shared/status-pill";
import { ActionButtons } from "@/components/project-admin/shared/action-buttons";
import { EditUserModal } from "./edit-user-modal";
import { AuditHistoryModal } from "@/components/project-admin/shared/audit-history-modal";
import { If2Toast, type ToastState } from "@/components/accounts/if2-toast";
import {
  projectUsersService,
  type DeactivationResult,
  type UserDeactivationImpact,
  type UserListStatus,
} from "@/lib/api/project-users-service";
import { reactivateProjectUser } from "@/lib/project-admin/user-reactivation";
import { deactivateProjectUser } from "@/lib/project-admin/user-deactivation";
import { DeactivateUserModal } from "./deactivate-user-modal";
import { Modal } from "@/components/project-admin/shared/modal";
import { useAuth } from "@/lib/auth/auth-context";
import { hasPermission } from "@/lib/auth/permissions";
import { formatApiError } from "@/lib/api";
import type {
  ProjectUser,
  UDFField,
  UserStaticField,
} from "@/types/project-admin";

interface UserTableProps {
  users: ProjectUser[];
  udfFields: UDFField[];
  updateStaticFields: UserStaticField[];
  loading: boolean;
  projectId: string;
  /** `users` holds only the current page; counts come from here. */
  pagination: ServerPagination;
  searchValue: string;
  onSearchChange: (value: string) => void;
  statusFilter: UserListStatus;
  onStatusFilterChange: (value: UserListStatus) => void;
  activeCount: number;
  inactiveCount: number;
  onOpenUDFConfig: () => void;
  onRefresh: () => void;
  onExport: () => void;
  exportPreparing?: boolean;
  claimsHref?: string;
}

const GRID = "1.5fr 140px 140px 120px 80px 100px";

export function UserTable({
  users,
  udfFields,
  updateStaticFields,
  loading,
  projectId,
  pagination,
  searchValue,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  activeCount,
  inactiveCount,
  onOpenUDFConfig,
  onRefresh,
  onExport,
  exportPreparing,
  claimsHref,
}: UserTableProps) {
  const [editId, setEditId] = useState<string | null>(null);
  const [auditId, setAuditId] = useState<string | null>(null);
  const [reactivationError, setReactivationError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const { user: viewer } = useAuth();
  const canCorrectExit = hasPermission(viewer, "user:update");
  // For a sub-admin, the button itself checks the access profile.
  const canDeactivate = hasPermission(viewer, "user:delete") || isSubAdmin(viewer);
  const [exitCorrection, setExitCorrection] = useState<{
    userId: string;
    date: string;
    error?: string;
    saving?: boolean;
  } | null>(null);
  const [deactivateDialog, setDeactivateDialog] = useState<{
    userId: string;
    userName: string;
    date: string;
    loading: boolean;
    impact: UserDeactivationImpact | null;
    saving?: boolean;
    error?: string;
  } | null>(null);

  const openDeactivation = (userId: string, userName: string, date: string) => {
    setReactivationError(null);
    setDeactivateDialog({ userId, userName, date, loading: true, impact: null });
    projectUsersService
      .getDeactivationImpact(userId)
      .then((impact) => setDeactivateDialog((prev) => prev?.userId === userId ? { ...prev, loading: false, impact } : prev))
      // The server still refuses a blocked deactivation; fall back to the plain confirm.
      .catch(() => setDeactivateDialog((prev) => prev?.userId === userId ? { ...prev, loading: false } : prev));
  };

  const submitDeactivation = async () => {
    if (!deactivateDialog || deactivateDialog.saving) return;
    const { userId, userName, date } = deactivateDialog;
    setDeactivateDialog({ ...deactivateDialog, saving: true, error: undefined });
    const showError = (error: string, impact?: UserDeactivationImpact) => setDeactivateDialog((prev) => {
      if (prev?.userId !== userId) return prev;
      return impact
        ? { ...prev, saving: false, impact, error: undefined }
        : { ...prev, saving: false, error };
    });
    let result: DeactivationResult = { movedClaimsCount: 0, movedRequestsCount: 0 };
    try {
      const ok = await deactivateProjectUser(
        userId,
        showError,
        date || undefined,
        (next) => {
          result = next;
        },
      );
      if (ok) {
        setDeactivateDialog(null);
        const moved = result.movedClaimsCount;
        setToast({
          type: "success",
          message: moved > 0
            ? `${userName} deactivated · ${moved} ${moved === 1 ? "claim" : "claims"} moved on`
            : `${userName} deactivated`,
        });
        onRefresh();
      }
    } catch (error) {
      showError(formatApiError(error, "Could not deactivate user."));
    }
  };

  const saveExitCorrection = async () => {
    if (!exitCorrection?.date || exitCorrection.saving) return;
    setExitCorrection({ ...exitCorrection, saving: true, error: undefined });
    try {
      await projectUsersService.correctDateOfLeaving(exitCorrection.userId, exitCorrection.date);
      setExitCorrection(null);
      onRefresh();
    } catch (error) {
      setExitCorrection({ ...exitCorrection, error: formatApiError(error, "Could not update Date of Leaving.") });
    }
  };

  const total = activeCount + inactiveCount;

  const cellTruncate: React.CSSProperties = {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  };

  const rows = users.map((u, index) => {
    const rowKey = `${u.backendId || u.id}-${index}`;
    const initials = u.name
      .split(" ")
      .map((w) => w[0])
      .join("")
      .slice(0, 2);
    return (
      <div
        key={rowKey}
        style={{
          display: "grid",
          gridTemplateColumns: GRID,
          gap: 12,
          padding: "16px 20px",
          borderBottom: "1px solid var(--border)",
          alignItems: "center",
          minHeight: 60,
          minWidth: 720,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0, overflow: "hidden" }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: "var(--blue)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#fff",
              fontSize: 11,
              fontWeight: 800,
              flexShrink: 0,
            }}
          >
            {initials || "?"}
          </div>
          <div style={{ minWidth: 0, overflow: "hidden" }}>
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: "var(--navy)",
                ...cellTruncate,
              }}
            >
              {u.name}
            </div>
            <div style={{ fontSize: 10, color: "var(--text-muted)", ...cellTruncate }}>
              {u.email}
            </div>
          </div>
        </div>

        <div style={{ minWidth: 0, overflow: "hidden" }}>
          <span
            style={{
              fontFamily: "monospace",
              fontSize: 11,
              fontWeight: 600,
              color: "var(--text-muted)",
              background: "var(--surface2)",
              border: "1px solid var(--border)",
              padding: "4px 8px",
              borderRadius: 6,
              display: "inline-block",
              maxWidth: "100%",
              ...cellTruncate,
            }}
          >
            {u.id}
          </span>
        </div>

        <div style={{ minWidth: 0, overflow: "hidden" }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text)", ...cellTruncate }}>
            {u.designation}
          </div>
          <div style={{ fontSize: 10, color: "var(--text-muted)", ...cellTruncate }}>{u.role}</div>
        </div>

        <div style={{ fontSize: 12, color: "var(--text-mid)", minWidth: 0, ...cellTruncate }}>
          {u.mobile}
        </div>

        <div>
          <StatusPill status={u.status} />
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <ActionButtons
            status={u.status}
            entityType="users"
            entityId={u.backendId || u.id}
            projectId={projectId}
            onEdit={u.status === "active" ? () => setEditId(u.backendId || u.id)
              : canCorrectExit ? () => setExitCorrection({ userId: u.backendId || u.id, date: u.doe }) : undefined}
            editLabel={u.status === "active" ? "Edit" : "Correct Date of Leaving"}
            canDeactivate={canDeactivate}
            onAudit={() => setAuditId(u.backendId || u.id)}
            onRefresh={onRefresh}
            onBeforeDeactivate={async () => {
              openDeactivation(u.backendId || u.id, u.name, u.doe);
              return false;
            }}
            onReactivate={async () => {
              setReactivationError(null);
              return reactivateProjectUser(u.backendId || u.id, setReactivationError);
            }}
          />
        </div>
      </div>
    );
  });

  const editingUser = editId
    ? users.find((u) => (u.backendId || u.id) === editId)
    : undefined;

  return (
    <>
      <div className="stat-grid">
        <StatCard
          value={total}
          label="Total Users"
          color="blue"
          icon={<Users size={20} />}
          selected={statusFilter === "all"}
          onClick={() => onStatusFilterChange("all")}
        />
        <StatCard
          value={activeCount}
          label="Active Users"
          color="teal"
          icon={<CheckCircle size={20} />}
          selected={statusFilter === "active"}
          onClick={() => onStatusFilterChange("active")}
        />
        <StatCard
          value={inactiveCount}
          label="Inactive Users"
          color="red"
          icon={<XCircle size={20} />}
          selected={statusFilter === "inactive"}
          onClick={() => onStatusFilterChange("inactive")}
        />
      </div>

      <DeactivateUserModal
        key={deactivateDialog?.userId ?? "deactivate-user-modal"}
        open={deactivateDialog !== null}
        loading={deactivateDialog?.loading ?? false}
        userName={deactivateDialog?.userName}
        impact={deactivateDialog?.impact ?? null}
        dateOfExit={deactivateDialog?.date ?? ""}
        onDateOfExitChange={(date) => setDeactivateDialog((prev) => prev && { ...prev, date })}
        claimsHref={claimsHref}
        submitting={deactivateDialog?.saving}
        error={deactivateDialog?.error}
        onCancel={() => { if (!deactivateDialog?.saving) setDeactivateDialog(null); }}
        onConfirm={() => void submitDeactivation()}
      />

      {exitCorrection && (
        <Modal open title="Correct Date of Leaving" width={460}
          onClose={() => { if (!exitCorrection.saving) setExitCorrection(null); }}
          footer={<button type="button" className="btn btn-primary"
            disabled={!exitCorrection.date || exitCorrection.saving} onClick={() => void saveExitCorrection()}>
            {exitCorrection.saving ? "Saving…" : "Save"}
          </button>}
        >
          <label style={{ display: "grid", gap: 6 }}>
            Date of Leaving
            <input type="date" className="form-input" value={exitCorrection.date} disabled={exitCorrection.saving}
              onChange={(event) => setExitCorrection({ ...exitCorrection, date: event.target.value })} />
          </label>
          {exitCorrection.error && <p role="alert" style={{ color: "var(--red)" }}>{exitCorrection.error}</p>}
        </Modal>
      )}

      {reactivationError && (
        <div
          role="alert"
          className="pa-info-banner"
          style={{
            color: "var(--red)",
            background: "var(--red-light)",
            borderColor: "var(--red-mid)",
            marginBottom: 16,
          }}
        >
          {reactivationError}
        </div>
      )}

      <DataTable
        columns={[
          { key: "user", label: "User", width: "1.5fr" },
          { key: "loginId", label: "Login ID", width: 140 },
          { key: "designation", label: "Designation", width: 140 },
          { key: "mobile", label: "Mobile", width: 120 },
          { key: "status", label: "Status", width: 80 },
          { key: "actions", label: "Actions", align: "right", width: 100 },
        ]}
        rows={rows}
        total={total}
        filtered={users.length}
        entityLabel="users"
        searchValue={searchValue}
        onSearchChange={onSearchChange}
        loading={loading}
        serverPagination={pagination}
        toolbarRight={
          <>
            <Allow adminOnly>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onOpenUDFConfig}
              >
                ⚙ UDF Config
              </button>
            </Allow>
            <Allow action="EXPORT" everyone>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onExport}
                disabled={exportPreparing}
              >
                {exportPreparing ? "Preparing Excel…" : "↓ Export"}
              </button>
            </Allow>
          </>
        }
      />

      {editingUser && (
        <EditUserModal
          key={editingUser.backendId || editingUser.id}
          user={editingUser}
          backendUserId={editingUser.backendId || editingUser.id}
          open={!!editId}
          onClose={() => setEditId(null)}
          udfFields={udfFields}
          staticFields={updateStaticFields}
          projectId={projectId}
          onSuccess={() => {
            setEditId(null);
            onRefresh();
          }}
        />
      )}

      {auditId && (
        <AuditHistoryModal
          open={!!auditId}
          onClose={() => setAuditId(null)}
          entityType="User"
          entityId={auditId}
          entries={[]}
        />
      )}

      {toast && <If2Toast toast={toast} onDismiss={() => setToast(null)} />}
    </>
  );
}
