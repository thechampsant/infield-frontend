"use client";

import type { Designation } from "@/lib/api/designation-service";
import styles from "./approval-window-editor.module.css";

export function MonthlyApprovalHierarchy({
  approvers,
  designations,
  onChange,
  maxLevels,
  error,
  variant,
}: {
  approvers: string[];
  designations: Designation[];
  onChange: (approvers: string[]) => void;
  maxLevels?: number;
  error?: string;
  variant: "attendance" | "leave";
}) {
  const attendance = variant === "attendance";
  return (
    <div className={styles.hierarchy}>
      <div>
        <p className={styles.hierarchyTitle}>Monthly approval hierarchy</p>
        <p className={styles.help}>
          Approvers act in order. Pending monthly requests are automatically rejected after the cutoff.
        </p>
      </div>
      {approvers.map((id, index) => (
        <div key={index} className={attendance ? "approval-step" : "leave-approval-row leave-approval-row-monthly"}>
          <div className={attendance ? "approval-num" : "leave-approval-num"}>{index + 1}</div>
          <div className={attendance ? "approval-info" : "leave-approval-field"}>
            <select
              aria-label={`Monthly approver level ${index + 1}`}
              className={attendance ? "form-input form-input-inline" : undefined}
              value={id}
              onChange={(event) => onChange(approvers.map((value, level) => level === index ? event.target.value : value))}
            >
              <option value="">Select designation</option>
              {designations.map((designation) => (
                <option value={designation.id} key={designation.id}>{designation.name}</option>
              ))}
              {id && !designations.some((designation) => designation.id === id) && <option value={id}>{id}</option>}
            </select>
          </div>
          <button
            type="button"
            className={attendance ? "btn btn-sm btn-danger-ghost" : "leave-secondary-btn small"}
            aria-label={`Remove monthly approval level ${index + 1}`}
            onClick={() => onChange(approvers.filter((_, level) => level !== index))}
          >
            Remove
          </button>
        </div>
      ))}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <button
        type="button"
        className={attendance ? "btn btn-secondary btn-sm" : "leave-secondary-btn small"}
        disabled={!designations.length || (maxLevels !== undefined && approvers.length >= maxLevels)}
        onClick={() => onChange([...approvers, designations[0]?.id ?? ""])}
      >
        + Add monthly level
      </button>
    </div>
  );
}
