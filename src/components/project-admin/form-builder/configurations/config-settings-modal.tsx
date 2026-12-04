"use client";

import { useCallback, useEffect, useState } from "react";
import { Modal } from "@/components/project-admin/shared/modal";
import { formBuilderService } from "@/lib/form-builder/form-builder-service";
import { designationService, type Designation } from "@/lib/api/designation-service";
import { useProjectContext } from "@/lib/project-admin/project-context";
import type {
  FormConfiguration,
  EditPermission,
  EditWindow,
} from "@/lib/form-builder/types";

/** Show a search box above the pills only when the list gets long */
const DESIGNATION_SEARCH_THRESHOLD = 12;
const MIN_EDIT_HOURS = 1;
const MAX_EDIT_HOURS = 720;

const EDIT_PERMISSION_OPTIONS: { value: EditPermission; label: string; desc: string }[] = [
  {
    value: "editable",
    label: "Editable",
    desc: "Field user can edit submitted form data within the edit window.",
  },
  {
    value: "locked",
    label: "Locked after submit",
    desc: "No edits allowed after submission.",
  },
];

const EDIT_WINDOW_OPTIONS: { value: EditWindow; label: string; desc: string }[] = [
  {
    value: "until-checkout",
    label: "Until checkout",
    desc: "Editable until the attendance check-out of the day (or next day).",
  },
  {
    value: "custom-hours",
    label: "Custom hours",
    desc: "Editable for a set number of hours after submission.",
  },
  {
    value: "manager-approval",
    label: "Manager approval",
    desc: "Editable until the manager approves or rejects the submission.",
  },
];

/** 36 → "1.5 days", 24 → "1 day", 12 → null (hours alone is clear) */
function hoursAsDays(hours: number): string | null {
  if (hours < 24) return null;
  const days = Math.round((hours / 24) * 100) / 100;
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/** Integer in [1, 720], or null if the input isn't one */
function parseEditHours(input: string): number | null {
  if (!/^\d+$/.test(input.trim())) return null;
  const n = Number(input);
  return n >= MIN_EDIT_HOURS && n <= MAX_EDIT_HOURS ? n : null;
}

interface ConfigSettingsModalProps {
  config: FormConfiguration;
  open: boolean;
  onClose: () => void;
  onSave: (updated: FormConfiguration) => void;
}

/**
 * Form-level settings. Mount with `key={config.id}` — state initialises from
 * `config` on mount, so a new key gives a fresh form.
 */
export function ConfigSettingsModal({
  config,
  open,
  onClose,
  onSave,
}: ConfigSettingsModalProps) {
  const { projectId } = useProjectContext();

  const [name, setName] = useState(config.name);
  // Designation ids (sent as applicableDesignations to the API)
  const [selectedDesignationIds, setSelectedDesignationIds] = useState<string[]>(
    config.designations
  );
  const [editPermission, setEditPermission] = useState<EditPermission>(
    config.editPermission
  );
  const [editWindow, setEditWindow] = useState<EditWindow>(config.editWindow);
  // Kept as a string so the field can be cleared while typing
  const [hoursInput, setHoursInput] = useState(String(config.editWindowHours ?? 24));
  const [nameError, setNameError] = useState<string | null>(null);
  const [hoursError, setHoursError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Designation master
  const [allDesignations, setAllDesignations] = useState<Designation[]>([]);
  const [designationsLoading, setDesignationsLoading] = useState(true);
  const [designationsError, setDesignationsError] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const fetchDesignations = useCallback(() => {
    if (!projectId) return () => {};
    let cancelled = false;
    designationService
      .listByProject(projectId)
      .then((list) => {
        if (cancelled) return;
        setAllDesignations(list);
        setDesignationsError(false);
      })
      .catch(() => {
        if (!cancelled) setDesignationsError(true);
      })
      .finally(() => {
        if (!cancelled) setDesignationsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  useEffect(() => fetchDesignations(), [fetchDesignations]);

  const retryDesignations = () => {
    setDesignationsLoading(true);
    setDesignationsError(false);
    fetchDesignations();
  };

  const toggleDesignation = (designationId: string) => {
    setSelectedDesignationIds((prev) =>
      prev.includes(designationId)
        ? prev.filter((d) => d !== designationId)
        : [...prev, designationId]
    );
  };

  // Selected ids no longer in the master (deleted designation) — still shown so they can be removed
  const knownIds = new Set(allDesignations.map((d) => d.id));
  const orphanSelectedIds = designationsLoading
    ? []
    : selectedDesignationIds.filter((id) => !knownIds.has(id));

  const showSearch = allDesignations.length > DESIGNATION_SEARCH_THRESHOLD;
  const query = searchQuery.trim().toLowerCase();
  const visibleDesignations = query
    ? allDesignations.filter((d) => d.name.toLowerCase().includes(query))
    : allDesignations;

  const parsedHours = parseEditHours(hoursInput);
  const isCustomHours = editPermission === "editable" && editWindow === "custom-hours";

  const handleSave = async () => {
    const trimmedName = name.trim();
    let valid = true;

    if (!trimmedName) {
      setNameError("Form name is required");
      valid = false;
    } else if (trimmedName.length > 100) {
      setNameError("Form name must be 100 characters or fewer");
      valid = false;
    }

    if (isCustomHours && parsedHours === null) {
      setHoursError(`Enter whole hours between ${MIN_EDIT_HOURS} and ${MAX_EDIT_HOURS}`);
      valid = false;
    }

    if (!valid) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const updated = await formBuilderService.updateConfiguration(config.id, {
        name: trimmedName,
        designations: selectedDesignationIds,
        editPermission,
        editWindow,
        editWindowHours:
          isCustomHours && parsedHours !== null ? parsedHours : config.editWindowHours,
      });
      onSave(updated);
      onClose();
    } catch (e) {
      setSubmitError(
        e instanceof Error ? e.message : "Failed to update configuration"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const hintStyle: React.CSSProperties = {
    fontSize: 11,
    color: "var(--text-muted, #94a3b8)",
    marginTop: 6,
    display: "block",
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Form Settings: ${config.name}`}
      width={520}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSave}
            disabled={submitting}
          >
            {submitting ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      {submitError && (
        <div
          className="pa-info-banner"
          style={{
            color: "var(--red)",
            background: "var(--red-light)",
            borderColor: "var(--red-mid)",
            marginBottom: 16,
          }}
        >
          {submitError}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {/* Form Name */}
        <div className="form-group">
          <label className="form-label" htmlFor="cfg-form-name">
            Form Name <span className="req">*</span>
          </label>
          <input
            id="cfg-form-name"
            className={`form-input${nameError ? " err" : ""}`}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(null);
            }}
            maxLength={100}
            placeholder="Enter form name"
          />
          {nameError && <FieldError message={nameError} />}
        </div>

        {/* Designations — pill toggles */}
        <div className="form-group">
          <label className="form-label">
            Designations{" "}
            <span style={{ fontWeight: 400, color: "var(--text-muted, #94a3b8)" }}>
              (same designation can have multiple forms)
            </span>
          </label>

          {designationsLoading ? (
            <span style={hintStyle}>Loading designations…</span>
          ) : designationsError ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12,
                color: "var(--red, #dc2626)",
                marginTop: 4,
              }}
            >
              Couldn&apos;t load designations.
              <button
                type="button"
                onClick={retryDesignations}
                style={{
                  background: "none",
                  border: "none",
                  padding: 0,
                  color: "var(--blue, #1e5fa8)",
                  fontWeight: 600,
                  fontSize: 12,
                  cursor: "pointer",
                  textDecoration: "underline",
                }}
              >
                Retry
              </button>
            </div>
          ) : allDesignations.length === 0 ? (
            <span style={hintStyle}>
              No designations in this project yet. Add them under Uploaders → Designations.
            </span>
          ) : (
            <>
              {showSearch && (
                <input
                  className="form-input"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search designations…"
                  aria-label="Search designations"
                  style={{ fontSize: 13, marginTop: 4, marginBottom: 8 }}
                />
              )}
              <div
                role="group"
                aria-label="Designations"
                style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}
              >
                {orphanSelectedIds.map((id) => (
                  <PillToggle
                    key={id}
                    label="Removed designation"
                    title="This designation no longer exists — click to unassign"
                    pressed
                    onClick={() => toggleDesignation(id)}
                  />
                ))}
                {visibleDesignations.map((d) => (
                  <PillToggle
                    key={d.id}
                    label={d.name}
                    pressed={selectedDesignationIds.includes(d.id)}
                    onClick={() => toggleDesignation(d.id)}
                  />
                ))}
                {query && visibleDesignations.length === 0 && (
                  <span style={{ ...hintStyle, marginTop: 0 }}>
                    No designations match &ldquo;{searchQuery}&rdquo;
                  </span>
                )}
              </div>
              <span style={hintStyle}>
                {selectedDesignationIds.length === 0
                  ? "Click to assign one or more designations"
                  : `${selectedDesignationIds.length} selected`}
              </span>
            </>
          )}
        </div>

        {/* Edit Permission */}
        <fieldset className="form-group" style={{ border: "none", padding: 0, margin: 0 }}>
          <legend className="form-label">Edit Permission</legend>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {EDIT_PERMISSION_OPTIONS.map((opt) => (
              <RadioOption
                key={opt.value}
                name="editPermission"
                label={opt.label}
                desc={opt.desc}
                checked={editPermission === opt.value}
                onChange={() => setEditPermission(opt.value)}
              />
            ))}
          </div>
        </fieldset>

        {/* Edit Window (only when editable) */}
        {editPermission === "editable" && (
          <fieldset className="form-group" style={{ border: "none", padding: 0, margin: 0 }}>
            <legend className="form-label">Edit Window</legend>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {EDIT_WINDOW_OPTIONS.map((opt) => (
                <RadioOption
                  key={opt.value}
                  name="editWindow"
                  label={opt.label}
                  desc={opt.desc}
                  checked={editWindow === opt.value}
                  onChange={() => setEditWindow(opt.value)}
                />
              ))}
            </div>
          </fieldset>
        )}

        {/* Edit Window Hours (only when custom-hours) */}
        {isCustomHours && (
          <div className="form-group">
            <label className="form-label" htmlFor="cfg-edit-hours">
              Edit Window Hours <span className="req">*</span>
            </label>
            <input
              id="cfg-edit-hours"
              className={`form-input${hoursError ? " err" : ""}`}
              type="number"
              inputMode="numeric"
              min={MIN_EDIT_HOURS}
              max={MAX_EDIT_HOURS}
              step={1}
              value={hoursInput}
              onChange={(e) => {
                setHoursInput(e.target.value);
                if (hoursError) setHoursError(null);
              }}
              placeholder={`${MIN_EDIT_HOURS}–${MAX_EDIT_HOURS}`}
              style={{ width: 140 }}
            />
            {hoursError ? (
              <FieldError message={hoursError} />
            ) : (
              <span style={hintStyle}>
                {parsedHours !== null
                  ? `Editable for ${parsedHours} ${parsedHours === 1 ? "hour" : "hours"}${
                      hoursAsDays(parsedHours) ? ` (${hoursAsDays(parsedHours)})` : ""
                    } after submission`
                  : `Hours after submission, ${MIN_EDIT_HOURS}–${MAX_EDIT_HOURS} (e.g. 36 = 1.5 days)`}
              </span>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────

function FieldError({ message }: { message: string }) {
  return (
    <span
      role="alert"
      style={{
        fontSize: 12,
        color: "var(--red, #dc2626)",
        marginTop: 4,
        display: "block",
      }}
    >
      {message}
    </span>
  );
}

function PillToggle({
  label,
  pressed,
  onClick,
  title,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      title={title}
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "5px 12px",
        borderRadius: 999,
        borderWidth: 1,
        borderStyle: "solid",
        borderColor: pressed ? "var(--blue, #1e5fa8)" : "var(--border, #dde6f0)",
        background: pressed ? "var(--blue-pale, #f0f6ff)" : "var(--surface2, #f7fafd)",
        color: pressed ? "var(--blue, #1e5fa8)" : "var(--text-mid, #3a5272)",
        fontSize: 12,
        fontWeight: pressed ? 600 : 500,
        cursor: "pointer",
        transition: "background .15s, border-color .15s, color .15s",
      }}
    >
      {pressed && <span aria-hidden>✓</span>}
      {label}
    </button>
  );
}

function RadioOption({
  name,
  label,
  desc,
  checked,
  onChange,
}: {
  name: string;
  label: string;
  desc: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label
      style={{
        display: "flex",
        alignItems: "flex-start",
        gap: 8,
        fontSize: 13,
        cursor: "pointer",
      }}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        style={{ marginTop: 2 }}
      />
      <span>
        <span style={{ fontWeight: checked ? 600 : 500, color: "var(--text, #0c1929)" }}>
          {label}
        </span>
        <span
          style={{
            display: "block",
            fontSize: 11,
            color: "var(--text-muted, #7a95b5)",
            marginTop: 2,
          }}
        >
          {desc}
        </span>
      </span>
    </label>
  );
}
