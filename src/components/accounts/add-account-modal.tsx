"use client";

import { useEffect, useState } from "react";
import { formatApiError } from "@/lib/api";
import { apiClient } from "@/lib/api/api-client";
import { downloadBlob } from "@/lib/api/upload-audit-service";
import { BulkUploadTab } from "./bulk-upload-tab";

export interface AccountFormValues {
  accountName: string;
  phone: string;
  email: string;
}

interface AccountUploadResult {
  successCount: number;
  invalidCount: number;
  successes: { row: number; accountName: string; accountCode: string }[];
  errors: { row: number; errors: string[] }[];
}

export function AddAccountModal({
  isOpen,
  onClose,
  onCreate,
  onBulkCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (data: AccountFormValues) => Promise<void>;
  onBulkCreated: () => Promise<void>;
}) {
  const [tab, setTab] = useState<"individual" | "bulk">("individual");
  const [form, setForm] = useState<AccountFormValues>({
    accountName: "",
    phone: "",
    email: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<AccountUploadResult | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setTab("individual");
      setForm({ accountName: "", phone: "", email: "" });
      setErrors({});
      setFile(null);
      setResult(null);
      setSubmitting(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!form.accountName.trim()) next.accountName = "Account name is required";
    if (!form.phone.trim()) next.phone = "Phone number is required";
    else if (!/^\d{10}$/.test(form.phone.trim()))
      next.phone = "Enter a valid 10-digit phone number";
    if (!form.email.trim()) next.email = "Email is required";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()))
      next.email = "Enter a valid email address";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function selectFile(selected: File | null) {
    setResult(null);
    setErrors({});
    if (selected && !/\.xlsx$/i.test(selected.name)) {
      setFile(null);
      setErrors({ form: "Choose an Excel (.xlsx) file." });
      return;
    }
    setFile(selected);
  }

  async function downloadTemplate() {
    setErrors({});
    try {
      const blob = await apiClient.getBlob("/api/v1/accounts/bulk/template");
      downloadBlob(blob, "Account_Bulk_Upload_Template.xlsx");
    } catch (err) {
      setErrors({ form: formatApiError(err, "Failed to download the account template") });
    }
  }

  async function handleSubmit() {
    if (submitting) return;
    if (tab === "bulk") {
      if (!file) return;
      setSubmitting(true);
      setErrors({});
      try {
        const formData = new FormData();
        formData.append("file", file);
        const report = await apiClient.postFormData<AccountUploadResult>("/api/v1/accounts/bulk/excel", formData);
        setResult(report);
        setFile(null);
        if (report.successCount) await onBulkCreated();
      } catch (err) {
        setErrors({ form: formatApiError(err, "Failed to upload accounts") });
      } finally {
        setSubmitting(false);
      }
      return;
    }
    if (!validate()) return;
    setSubmitting(true);
    try {
      await onCreate({
        accountName: form.accountName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
      });
    } catch (err) {
      setErrors({
        form: formatApiError(err, "Failed to create account"),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (!submitting && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card">
        <div className="modal-header">
          <div className="modal-title">Add Account</div>
          <button className="modal-close" aria-label="Close" onClick={onClose} disabled={submitting}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="modal-body">
          <div className="modal-tabs" role="tablist">
            <button
              className={`modal-tab ${tab === "individual" ? "active" : ""}`}
              disabled={submitting}
              onClick={() => { setErrors({}); setTab("individual"); }}
            >
              Individual
            </button>
            <button
              className={`modal-tab ${tab === "bulk" ? "active" : ""}`}
              disabled={submitting}
              onClick={() => { setErrors({}); setTab("bulk"); }}
            >
              Bulk Upload
            </button>
          </div>

          {errors.form && <div className="if2-banner error">{errors.form}</div>}

          {tab === "individual" ? (
            <div>
              <div className="form-info-banner">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="16" x2="12" y2="12" />
                  <line x1="12" y1="8" x2="12.01" y2="8" />
                </svg>
                Account code will be auto-generated on creation.
              </div>

              <div className="form-group">
                <label className="form-label">
                  Account Name <span className="req">*</span>
                </label>
                <input
                  className={`form-input ${errors.accountName ? "error" : ""}`}
                  type="text"
                  placeholder="e.g., Bosch"
                  autoComplete="off"
                  value={form.accountName}
                  onChange={(e) =>
                    setForm({ ...form, accountName: e.target.value })
                  }
                />
                {errors.accountName && (
                  <div className="form-error">{errors.accountName}</div>
                )}
              </div>

              <div className="form-group">
                <label className="form-label">Account Code</label>
                <input
                  className="form-input"
                  type="text"
                  placeholder="Auto-generated"
                  disabled
                />
                <div className="form-hint">
                  Assigned automatically once the account is created.
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">
                  Phone Number <span className="req">*</span>
                </label>
                <input
                  className={`form-input ${errors.phone ? "error" : ""}`}
                  type="tel"
                  placeholder="e.g., 9876543210"
                  maxLength={10}
                  value={form.phone}
                  onChange={(e) =>
                    setForm({ ...form, phone: e.target.value.replace(/\D/g, "") })
                  }
                />
                {errors.phone && <div className="form-error">{errors.phone}</div>}
              </div>

              <div className="form-group">
                <label className="form-label">
                  Email ID <span className="req">*</span>
                </label>
                <input
                  className={`form-input ${errors.email ? "error" : ""}`}
                  type="email"
                  placeholder="e.g., admin@bosch.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
                {errors.email && <div className="form-error">{errors.email}</div>}
              </div>
            </div>
          ) : (
            <>
              {!submitting && (
                <BulkUploadTab
                  instructions="Enter one account name and contact email per row. Upload up to 500 accounts in a file of 2 MB or less."
                  onDownload={downloadTemplate}
                  file={file}
                  onFileChange={selectFile}
                />
              )}
              {result && (
                <div className="if2-banner info" role="status">
                  <div>
                    {result.successCount} created, {result.invalidCount} failed.
                    {result.successes.length > 0 && (
                      <details>
                        <summary>Created accounts</summary>
                        <ul>{result.successes.map(({ row, accountName, accountCode }) => (
                          <li key={row}>Row {row} · {accountName} ({accountCode})</li>
                        ))}</ul>
                      </details>
                    )}
                    {result.errors.length > 0 && (
                      <ul>{result.errors.map(({ row, errors }) => (
                        <li key={row}>Row {row} · {errors.join(", ")}</li>
                      ))}</ul>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            {tab === "bulk" && result ? "Done" : "Cancel"}
          </button>
          <button
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={submitting || (tab === "bulk" && !file)}
          >
            {submitting ? "Creating…" : tab === "bulk" ? "Create Accounts" : "Create Account"}
          </button>
        </div>
      </div>
    </div>
  );
}
