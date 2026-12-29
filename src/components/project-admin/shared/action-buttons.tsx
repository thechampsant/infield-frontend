"use client";

import { Pencil, XCircle, CheckCircle, Clock } from "lucide-react";
import type { Status } from "@/types/project-admin";
import { Allow } from "@/components/auth/allow";
import type { ControlNeed } from "@/lib/auth/sub-admin";

interface ActionButtonsProps {
  status: Status;
  entityType: string;
  entityId: string;
  projectId: string;
  onEdit?: () => void;
  editLabel?: string;
  canDeactivate?: boolean;
  onAudit: () => void;
  onRefresh: () => void;
  /** Return false when a failed deactivation has already been handled. */
  onDeactivate?: () => Promise<void | boolean>;
  /**
   * Replaces the browser confirm: resolve true to go ahead. Lets a table show its own
   * confirmation (e.g. what happens to pending requests).
   */
  onBeforeDeactivate?: () => Promise<boolean>;
  /** Return false when a failed reactivation has already been handled. */
  onReactivate?: () => Promise<void | boolean>;
}

export function ActionButtons({
  status,
  entityType,
  onEdit,
  editLabel = "Edit",
  canDeactivate = true,
  onAudit,
  onRefresh,
  onDeactivate,
  onBeforeDeactivate,
  onReactivate,
}: ActionButtonsProps) {
  const statusNeed: ControlNeed = {
    edit: "uploaders",
    ...(entityType === "users" ? { action: "DEACTIVATE_USERS" as const } : {}),
  };

  const handleDeactivate = async () => {
    if (onBeforeDeactivate) {
      if (!(await onBeforeDeactivate())) return;
    } else if (!confirm("Deactivate this record?")) {
      return;
    }
    if (onDeactivate && (await onDeactivate()) === false) return;
    onRefresh();
  };

  const handleReactivate = async () => {
    if (onReactivate && (await onReactivate()) === false) return;
    onRefresh();
  };

  return (
    <div style={{ display: "flex", gap: 4, justifyContent: "flex-end" }}>
      {onEdit && <ActionBtn title={editLabel} onClick={onEdit} need={{ edit: "uploaders" }}>
        <Pencil size={14} />
      </ActionBtn>}

      {status === "active" ? (
        canDeactivate && <ActionBtn title="Deactivate" variant="danger" onClick={handleDeactivate} need={statusNeed}>
          <XCircle size={14} />
        </ActionBtn>
      ) : (
        <ActionBtn title="Re-activate" variant="teal" onClick={handleReactivate} need={statusNeed}>
          <CheckCircle size={14} />
        </ActionBtn>
      )}

      <ActionBtn title="Audit History" onClick={onAudit}>
        <Clock size={14} />
      </ActionBtn>
    </div>
  );
}

function ActionBtn({
  need,
  ...button
}: Parameters<typeof PlainActionBtn>[0] & { need?: ControlNeed }) {
  return (
    <Allow {...need}>
      <PlainActionBtn {...button} />
    </Allow>
  );
}

function PlainActionBtn({
  children,
  title,
  onClick,
  variant,
}: {
  children: React.ReactNode;
  title: string;
  onClick: () => void;
  variant?: "danger" | "teal";
}) {
  const hoverStyle =
    variant === "danger"
      ? {
          background: "var(--red-light)",
          borderColor: "var(--red)",
          color: "var(--red)",
        }
      : variant === "teal"
        ? {
            background: "var(--teal-light)",
            borderColor: "var(--teal)",
            color: "var(--teal)",
          }
        : {
            background: "var(--blue-pale)",
            borderColor: "var(--blue)",
            color: "var(--blue)",
          };

  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      style={{
        width: 32,
        height: 32,
        borderRadius: 8,
        border: "1px solid var(--border)",
        background: "var(--surface)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
        color: "var(--text-mid)",
        transition: "all .15s",
      }}
      onMouseEnter={(e) =>
        Object.assign((e.currentTarget as HTMLElement).style, hoverStyle)
      }
      onMouseLeave={(e) =>
        Object.assign((e.currentTarget as HTMLElement).style, {
          background: "var(--surface)",
          borderColor: "var(--border)",
          color: "var(--text-mid)",
        })
      }
    >
      {children}
    </button>
  );
}
