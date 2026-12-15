"use client";

import { useEffect, useId, useMemo, useState } from "react";
import {
  approvalWindowApi,
  approvalWindowSelection,
  approvalWindowValidationError,
  formatApprovalActivation,
  formatApprovalDate,
  validApprovalDay,
  type ApprovalWindowDraft,
  type ApprovalWindowPreview,
  type ApprovalWindowSelection,
} from "@/lib/api/approval-window";
import { formatApiError } from "@/lib/api/get-api-error-message";
import styles from "./approval-window-editor.module.css";

function toDraft(selection?: ApprovalWindowPreview["active"]): ApprovalWindowDraft {
  return selection?.mode === "Monthly"
    ? {
        mode: "Monthly",
        endDay: String(selection.submissionEndDay),
        cutoffDay: String(selection.cutoffDay),
      }
    : { mode: "Days", endDay: "", cutoffDay: "" };
}

export function ApprovalWindowEditor({
  path,
  isNew,
  draft,
  onChange,
  validationError,
  readOnly = false,
  disabled = false,
  inherited = false,
  variant,
}: {
  path: string;
  isNew?: boolean;
  draft?: ApprovalWindowDraft;
  onChange: (value?: ApprovalWindowDraft) => void;
  validationError?: string;
  readOnly?: boolean;
  disabled?: boolean;
  inherited?: boolean;
  variant: "attendance" | "leave";
}) {
  const id = useId();
  const [saved, setSaved] = useState<ApprovalWindowPreview>();
  const [supported, setSupported] = useState(true);
  const [preview, setPreview] = useState<{ input: ApprovalWindowSelection; result: ApprovalWindowPreview }>();
  const [readError, setReadError] = useState("");
  const [previewError, setPreviewError] = useState<{ input: ApprovalWindowSelection; message: string }>();

  useEffect(() => {
    if (isNew) return;
    let current = true;
    approvalWindowApi.get(path).then(({ settings, supported }) => {
      if (!current) return;
      setSaved(settings);
      setSupported(supported);
    }).catch((error) => {
      if (current) setReadError(formatApiError(error, "Could not load the approval window."));
    });
    return () => { current = false; };
  }, [path, isNew]);

  const savedSchedule = saved?.scheduled ?? saved?.active;
  const hasCustomStart = savedSchedule?.mode === "Monthly" && savedSchedule.submissionStartDay !== undefined;
  const savedDraft = toDraft(savedSchedule);
  const values = draft ?? savedDraft;
  const { mode, endDay, cutoffDay } = values;
  const validEnd = validApprovalDay(endDay);
  const validCutoff = validApprovalDay(cutoffDay);
  const input = useMemo(() => approvalWindowSelection(draft), [draft]);
  const dirty = Boolean(draft);

  useEffect(() => {
    if ((!saved && !isNew) || !supported || readOnly || !input || disabled) return;
    let current = true;
    const timeout = window.setTimeout(() => {
      approvalWindowApi.preview(path, input).then((result) => {
        if (current) setPreview({ input, result });
      }).catch((error) => {
        if (current) setPreviewError({ input, message: formatApiError(error, "Could not preview the approval window.") });
      });
    }, 250);
    return () => { current = false; window.clearTimeout(timeout); };
  }, [path, saved, isNew, supported, readOnly, input, disabled]);

  const error = dirty && previewError?.input === input ? previewError?.message : "";
  const proposed = dirty ? (preview?.input === input ? preview?.result : undefined) : saved;
  const previewPeriod = proposed?.scheduled
    ? proposed.scheduledPeriod
    : proposed?.activePeriod ?? proposed?.upcomingPeriod;
  const effectiveOn = proposed?.scheduled?.effectiveOn ?? proposed?.active.effectiveOn;
  const effectiveAt = proposed?.scheduled?.effectiveAt ?? proposed?.active.effectiveAt;
  const savedEffectiveDate = effectiveAt
    ? formatApprovalActivation(effectiveAt)
    : effectiveOn ? formatApprovalDate(effectiveOn) : undefined;
  const previewTitle = proposed?.scheduled ? "Scheduled window"
    : previewPeriod ? "Monthly window" : "Window preview";
  const showValidation = validationError || ((endDay && !validEnd) || (cutoffDay && !validCutoff)
    ? approvalWindowValidationError(draft)
    : undefined);
  const resolving = dirty && input && !proposed && !error;
  const dayDescription = `${id}-day-help${showValidation ? ` ${id}-day-error` : ""}`;
  function change(next: ApprovalWindowDraft) {
    const same = next.mode === savedDraft.mode && (next.mode === "Days" ||
      (!hasCustomStart && next.endDay === savedDraft.endDay && next.cutoffDay === savedDraft.cutoffDay));
    onChange(same ? undefined : next);
  }

  if (readError) return <p className={styles.error} role="alert">{readError}</p>;
  if (!saved && !isNew) return <p className={styles.help} role="status">Loading approval window…</p>;
  if (!supported) return <p className={styles.help}>Number of days</p>;

  const fieldClass = variant === "leave" ? "leave-field" : "form-group";
  const labelClass = variant === "leave" ? undefined : "form-label";

  return (
    <div className={styles.editor}>
      <fieldset disabled={readOnly || disabled} className={styles.settings}>
        <legend className="sr-only">Approval window settings</legend>
        <div className={styles.modeOptions}>
          {(["Days", "Monthly"] as const).map((option) => (
            <label key={option} className={styles.modeOption}>
              <input type="radio" name={id} className="sr-only" checked={mode === option}
                onChange={() => change({ ...values, mode: option })} />
              {option === "Days" ? "Number of days" : "Monthly date range"}
            </label>
          ))}
        </div>
        {inherited && !dirty && (
          <div className={styles.customStart}>
            <p className={styles.help}>This leave type inherits its policy’s approval window.</p>
            {!readOnly && (
              <button type="button" className="leave-secondary-btn small" onClick={() => onChange(savedDraft)}>
                Set a type-specific window
              </button>
            )}
          </div>
        )}
        {mode === "Monthly" && (
          <>
            <div className={styles.dayFields}>
              <label className={fieldClass}>
                <span className={labelClass}>Request to</span>
                <input className={variant === "attendance" ? "form-input" : undefined}
                  type="number" min={1} max={28} step={1} value={endDay}
                  aria-invalid={Boolean(endDay || validationError) && !validEnd} aria-describedby={dayDescription}
                  onChange={(event) => change({ ...values, endDay: event.target.value })} />
              </label>
              <label className={fieldClass}>
                <span className={labelClass}>Approval cutoff</span>
                <input className={variant === "attendance" ? "form-input" : undefined}
                  type="number" min={1} max={28} step={1} value={cutoffDay}
                  aria-invalid={Boolean(cutoffDay || validationError) && !validCutoff} aria-describedby={dayDescription}
                  onChange={(event) => change({ ...values, cutoffDay: event.target.value })} />
              </label>
            </div>
            <p id={`${id}-day-help`} className={styles.help}>
              Use days 1–28. Each new window starts the day after the previous one ends.
            </p>
            {!dirty && hasCustomStart && (
              <div className={styles.customStart}>
                <p className={styles.help}>This saved window uses a custom start. Editing the window replaces it with a calculated start.</p>
                {!readOnly && !inherited && (
                  <button type="button" className={variant === "attendance" ? "btn btn-secondary btn-sm" : "leave-secondary-btn small"}
                    onClick={() => change(values)}>Use calculated start</button>
                )}
              </div>
            )}
            {showValidation && (
              <p id={`${id}-day-error`} role="alert" className={styles.error}>{showValidation}</p>
            )}
          </>
        )}
      </fieldset>

      {mode === "Monthly" && (
        <div className={styles.preview} aria-live="polite">
          <p className={styles.previewTitle}>{previewTitle} (IST)</p>
          {previewPeriod ? (
            <dl className={styles.previewDates}>
              <div><dt>Request from</dt><dd>{formatApprovalDate(previewPeriod.submissionFrom)}</dd></div>
              <div><dt>Request to</dt><dd>{formatApprovalDate(previewPeriod.submissionTo)}</dd></div>
              <div><dt>Approval cutoff</dt><dd>{formatApprovalDate(previewPeriod.cutoffDate)}</dd></div>
            </dl>
          ) : (
            error
              ? <p role="alert" className={styles.error}>{error}</p>
              : <p className={styles.help}>{resolving ? "Loading dates…" : "Enter valid days to preview the window."}</p>
          )}
          {(dirty || (!proposed?.scheduled && (savedEffectiveDate || hasCustomStart))) && (
            <p className={styles.previewNote}>
              {dirty && "Changes apply on save. Existing requests keep their approval rules."}
              {!dirty && !proposed?.scheduled && savedEffectiveDate && `Effective since ${savedEffectiveDate}. `}
              {!dirty && hasCustomStart && "Requests outside this saved range follow Number of days."}
            </p>
          )}
        </div>
      )}
      {mode === "Days" && dirty && <p className={styles.help}>Changes apply to new requests on save.</p>}
      {proposed?.scheduled && (
        <p className={styles.help} role="status">
          Scheduled change takes effect {savedEffectiveDate}.
          {" "}Currently active: {proposed.activePeriod
            ? `${formatApprovalDate(proposed.activePeriod.submissionFrom)} – ${formatApprovalDate(proposed.activePeriod.submissionTo)}, cutoff ${formatApprovalDate(proposed.activePeriod.cutoffDate)} IST`
            : proposed.active.mode === "Monthly" ? "Monthly date range (today follows Number of days)" : "Number of days"}.
        </p>
      )}
      {mode === "Days" && error && <p role="alert" className={styles.error}>{error}</p>}
    </div>
  );
}
