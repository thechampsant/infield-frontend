"use client";

import { useId, useRef, useState } from "react";
import { CalendarDays, Download, FileUp, X } from "lucide-react";
import type { LeavePolicy, LeavePolicyAutoApprovalInput } from "@/lib/api/leave-config-service";
import { SectionHeader, ToggleRow } from "./leave-config-controls";

export function LeavePolicyAutoApprovalEditor({
  policy,
  busy,
  onSave,
  onBypassAction,
}: {
  policy?: LeavePolicy;
  busy: boolean;
  onSave: (settings: LeavePolicyAutoApprovalInput) => void;
  onBypassAction: (action: "upload" | "template" | "remove", value?: File | string) => void;
}) {
  const saved = policy?.monthlyAutoApproval;
  const limitHelpId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [enabled, setEnabled] = useState(saved?.enabled ?? false);
  const [limit, setLimit] = useState(String(saved?.monthlyThresholdDays ?? 0));
  const [selectedTypes, setSelectedTypes] = useState(saved?.enabledLeaveTypeIds ?? []);
  const monthlyThresholdDays = Number(limit);
  const validLimit = limit.trim() !== "" && Number.isInteger(monthlyThresholdDays)
    && monthlyThresholdDays >= 0 && monthlyThresholdDays <= 31;
  const changed = !saved || saved.enabled !== enabled || saved.monthlyThresholdDays !== monthlyThresholdDays
    || selectedTypes.length !== saved.enabledLeaveTypeIds.length
    || selectedTypes.some((id) => !saved.enabledLeaveTypeIds.includes(id));

  return (
    <section className="leave-section leave-auto-approval">
      <SectionHeader
        icon={<CalendarDays size={18} />}
        title="Monthly Auto-Approval"
        description="Enabled leave types share one monthly limit and bypass calendar."
      />
      <div className="leave-auto-approval-body">
        {!policy?._id ? (
          <p className="leave-auto-approval-help">Save the leave policy to configure monthly auto-approval.</p>
        ) : (
          <>
            <div className="leave-auto-approval-grid">
              <div className="leave-auto-approval-group">
                <h3>Settings</h3>
                <ToggleRow
                  title="Enable monthly auto-approval"
                  description="When off, requests follow their regular approval rules."
                  checked={enabled}
                  disabled={busy}
                  onChange={setEnabled}
                />
                <label className="leave-field">
                  <span>Monthly limit (days)</span>
                  <input
                    type="number"
                    min={0}
                    max={31}
                    step={1}
                    value={limit}
                    aria-invalid={!validLimit}
                    aria-describedby={limitHelpId}
                    disabled={busy}
                    onChange={(event) => setLimit(event.target.value)}
                  />
                </label>
                <p id={limitHelpId} className={validLimit ? "leave-auto-approval-help" : "leave-auto-approval-error"}
                  role={validLimit ? undefined : "alert"}>
                  {validLimit ? "Per employee, per calendar month. A limit of 0 requires approval for every request." : "Enter a whole number from 0 to 31."}
                </p>
              </div>
              <div className="leave-auto-approval-group">
                <h3>Eligible Leave Types</h3>
                <div className="leave-auto-approval-types">
                  {policy.leaveTypes.map((type) => {
                    const id = type._id;
                    const eligible = id && type.approvalWorkflow.isApprovalRequired
                      && type.approvalWorkflow.levels.length > 0;
                    return (
                      <ToggleRow
                        key={id ?? type.shortCode}
                        title={type.name}
                        description={eligible ? undefined : "Configure and save an approval workflow to enable this type."}
                        checked={Boolean(id && selectedTypes.includes(id))}
                        disabled={busy || !eligible}
                        onChange={(checked) => {
                          if (id) setSelectedTypes((current) => checked ? [...current, id] : current.filter((item) => item !== id));
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="leave-auto-approval-dates">
              <div className="leave-auto-approval-date-header">
                <div>
                  <h3>Bypass Dates</h3>
                  <p className="leave-auto-approval-help">
                    {saved
                      ? "Requests covering these dates go through regular approval. Upload a CSV or XLSX with a Date column in YYYY-MM-DD format."
                      : "Save the monthly settings to upload bypass dates."}
                  </p>
                </div>
                <div className="leave-section-actions">
                  <button type="button" className="leave-secondary-btn small" disabled={busy}
                    onClick={() => onBypassAction("template")}>
                    <Download size={14} /> Download Template
                  </button>
                  {saved && (
                    <input
                      ref={fileInput}
                      type="file"
                      accept=".csv,.xlsx"
                      aria-label="Upload shared bypass dates"
                      hidden
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.target.value = "";
                        if (file) onBypassAction("upload", file);
                      }}
                    />
                  )}
                  <span className="leave-bypass-upload-action"
                    title={saved ? undefined : "Save monthly auto-approval settings before uploading dates."}>
                    <button type="button" className="leave-secondary-btn small" disabled={busy || !saved}
                      onClick={() => fileInput.current?.click()}>
                      <FileUp size={14} /> Upload Dates
                    </button>
                  </span>
                </div>
              </div>
              {saved && (saved.bypassDates.length > 0 ? (
                <ul className="leave-auto-approval-date-list" aria-label="Saved bypass dates">
                  {saved.bypassDates.map((date) => (
                    <li key={date}>
                      <time dateTime={date}>{date}</time>
                      <button type="button" className="leave-table-remove" aria-label={`Remove bypass date ${date}`}
                        disabled={busy} onClick={() => onBypassAction("remove", date)}>
                        <X size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="leave-auto-approval-help">No bypass dates configured.</p>
              ))}
            </div>

            <div className="leave-auto-approval-footer">
              {!saved && (
                <p className="leave-auto-approval-help">
                  Existing per-type rules apply until you save these settings.
                </p>
              )}
              <button
                type="button"
                className="leave-primary-btn"
                disabled={busy || !changed || !validLimit}
                onClick={() => onSave({ enabled, monthlyThresholdDays, enabledLeaveTypeIds: selectedTypes })}
              >
                Save Monthly Auto-Approval
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
