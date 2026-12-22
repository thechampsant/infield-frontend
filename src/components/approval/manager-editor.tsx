"use client";
import { useId, useRef } from "react";
import {
  blocking,
  disableAdmin,
  newLevel,
  newRules,
  type ManagerLevel,
  type Rules,
} from "@/lib/approval/manager-rules";
import styles from "./manager-editor.module.css";
const actions = {
  MOVE_TO_NEXT: "Move to the next level",
  AUTO_REJECT: "Auto-reject",
  AUTO_APPROVE: "Auto-approve",
  PROJECT_ADMIN: "Send to Project Admin",
  SKIP: "Skip to the next level",
  BLOCK_SUBMISSION: "Block submission",
  V5_FINANCE: "Send straight to V5 Finance",
};
type Action = keyof typeof actions;
const fallback = ["AUTO_REJECT", "AUTO_APPROVE", "PROJECT_ADMIN"] as const;
type ManagerEditorProps = {
  value?: Rules;
  onChange: (v?: Rules) => void;
  types: string[];
  finance?: string;
  visit?: boolean;
  legacy?: boolean;
  locked?: boolean;
};

function ProjectAdminEscalation({ value, onChange, legacy, visit }: ManagerEditorProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const helpId = useId();
  const enabled = value?.projectAdminEscalationEnabled !== false;
  const { changes, next } = disableAdmin(value ?? newRules());

  function toggle() {
    if (!enabled && value) {
      onChange({ ...value, projectAdminEscalationEnabled: true });
    } else if (changes.length) {
      dialog.current?.showModal();
    } else {
      onChange(next);
    }
  }

  return (
    <section className={styles.panel} aria-label="Project Admin escalation">
      <div className={styles.switchRow}>
        <h3>Project Admin escalation</h3>
        <button
          className={styles.switch}
          type="button"
          role="switch"
          aria-label="Send claims to the Project Admin"
          aria-checked={enabled}
          aria-describedby={helpId}
          onClick={toggle}
        >
          {enabled ? "On" : "Off"}
          <span className={styles.track} aria-hidden="true" />
        </button>
      </div>
      <p id={helpId} aria-live="polite">
        {enabled
          ? "Send claims to the Project Admin’s web inbox when a manager is missing, inactive or overdue."
          : "Project Admin escalation is off. New claims follow the manager rules below. Turn escalation on to use Send to Project Admin."}
      </p>
      <small>Attendance and leave keep their own escalation settings.</small>
      <dialog ref={dialog} className={styles.confirm} aria-labelledby={titleId}>
        <h3 id={titleId}>Turn off Project Admin escalation?</h3>
        <p>New claims will follow these rules when you save this configuration.</p>
        {!value && (
          <p className={styles.warn}>
            {legacy
              ? "Saving will replace the existing approval workflow with shared manager levels."
              : "This will set up Manager 1 as the first approval level."}
            {" "}Review the levels for {visit ? "visit claims" : "all claim types"} before saving.
          </p>
        )}
        <ul>{changes.map((change, index) => <li key={index}>{change}</li>)}</ul>
        {blocking(next) && !next.blockMessage.trim() && (
          <p>Enter a message for employees whose submission is blocked before saving.</p>
        )}
        <p>Claims already with the Project Admin stay there until they act.</p>
        <div className={styles.actions}>
          <button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="button" onClick={() => {
            dialog.current?.close();
            onChange(next);
          }}>Turn off escalation</button>
        </div>
      </dialog>
    </section>
  );
}

export function ManagerEditor(props: ManagerEditorProps) {
  return (
    <>
      <ProjectAdminEscalation {...props} />
      <ApprovalLevels {...props} />
    </>
  );
}

function ApprovalLevels({ value: r, onChange, types, finance, visit, legacy, locked }: ManagerEditorProps) {
  const title = visit ? "Visit claims · Approval levels" : "Approval levels · All claim types";
  if (!r)
    return (
      <section className={styles.panel}>
        <h3>{title}</h3>
        <p>
          {legacy
            ? "Existing settings stay in place until you save a shared workflow. Switching replaces designation-based levels."
            : "Use Manager 1 and Manager 2 from the Reportee Map."}
        </p>
        <button type="button" onClick={() => onChange(newRules())}>
          Set up manager levels
        </button>
      </section>
    );
  const patch = (change: Partial<Rules>) => onChange({ ...r, ...change });
  function select<T extends Action>(
    label: string,
    options: readonly T[],
    value: T | undefined,
    set: (v: T) => void,
  ) {
    return (
      <label>
        {label}
        <select value={value ?? ""} onChange={(e) => set(e.target.value as T)}>
          {!value && (
            <option value="" disabled>
              Select an action
            </option>
          )}
          {options.map((a) => (
            <option
              key={a}
              value={a}
              disabled={
                (a === "PROJECT_ADMIN" && !r?.projectAdminEscalationEnabled) ||
                (a === "V5_FINANCE" && !finance)
              }
            >
              {actions[a]}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <section className={styles.panel}>
      <h3>{title}</h3>
      <p>{types.filter(Boolean).join(" · ")}</p>
      <p className={styles.info}>
        These levels apply to every {visit ? "visit claim" : "claim type in this configuration"}. Calendar
        days start at 00:00 the day after arrival and end at 23:59 on the last day. Only future submissions
        use changes. Pending claims keep their original approvers and rules.
      </p>
      <p>
        Read from Uploaders › Reportee Map. Up to 2 manager levels. Inactive, self or duplicate L2
        assignments count as missing.
      </p>
      {!visit && (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={r.notifyApproverOnRoute}
            onChange={(e) => patch({ notifyApproverOnRoute: e.target.checked })}
          />
          Email manager when request reaches Inbox
        </label>
      )}
      {r.levels.map((l, i) => {
        const update = (delta: Partial<ManagerLevel>) =>
          patch({ levels: r.levels.map((item, j) => (i === j ? { ...item, ...delta } : item)) });
        const last = i === r.levels.length - 1;
        return (
          <fieldset key={i}>
            <legend>
              L{i + 1} · {l.name}
            </legend>
            <div className={styles.grid}>
              <label>
                Level name
                <input maxLength={100} value={l.name} onChange={(e) => update({ name: e.target.value })} />
              </label>
              <label>
                Approver
                <select
                  value={l.approverType}
                  onChange={(e) => update({ approverType: e.target.value as ManagerLevel["approverType"] })}
                >
                  <option value="MANAGER_1" disabled={i !== 0}>
                    Manager 1 · Direct manager
                  </option>
                  <option value="MANAGER_2" disabled={i !== 1}>
                    Manager 2 · Manager’s manager
                  </option>
                </select>
              </label>
              <label>
                Mode
                <select
                  value={l.mode}
                  onChange={(e) => update({ mode: e.target.value as ManagerLevel["mode"] })}
                >
                  <option>App</option>
                  <option>Web</option>
                  <option>Both</option>
                </select>
              </label>
              <label>
                Time limit (calendar days)
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={l.timeLimitDays || ""}
                  onChange={(e) => update({ timeLimitDays: Number(e.target.value) })}
                />
              </label>
              {select("Doesn’t act in time", ["MOVE_TO_NEXT", ...fallback], l.timeoutAction, (v) =>
                update({
                  timeoutAction: v,
                  noNextLevelAction: v === "MOVE_TO_NEXT" ? "AUTO_REJECT" : undefined,
                }),
              )}
              {l.timeoutAction === "MOVE_TO_NEXT" &&
                select("No next manager for this employee", fallback, l.noNextLevelAction, (v) =>
                  update({ noNextLevelAction: v }),
                )}
              {select(
                "Isn’t mapped",
                ["SKIP", "PROJECT_ADMIN", "BLOCK_SUBMISSION"],
                l.missingApproverAction,
                (v) => update({ missingApproverAction: v }),
              )}
              {select(
                "Is deactivated while a claim waits",
                ["MOVE_TO_NEXT", "PROJECT_ADMIN"],
                l.deactivatedApproverAction,
                (v) => update({ deactivatedApproverAction: v }),
              )}
            </div>
            {last && l.timeoutAction === "MOVE_TO_NEXT" && (
              <p className={styles.warn}>
                This is the last manager level. The no-next-manager rule always applies on timeout.
              </p>
            )}
            {(l.timeoutAction === "AUTO_APPROVE" || l.noNextLevelAction === "AUTO_APPROVE") && (
              <p className={styles.warn}>
                Auto-approve records an approval the manager never gave. Prefer moving on or auto-rejecting.
              </p>
            )}
            {l.missingApproverAction === "BLOCK_SUBMISSION" && (
              <p className={styles.info}>
                Employees missing this manager cannot submit even when later levels are mapped.
              </p>
            )}
            {last && i > 0 && (
              <button type="button" onClick={() => patch({ levels: r.levels.slice(0, -1) })}>
                Remove L{i + 1}
              </button>
            )}
          </fieldset>
        );
      })}
      {r.levels.length < 2 && (
        <button type="button" onClick={() => patch({ levels: [...r.levels, newLevel(r.levels.length)] })}>
          + Add manager level
        </button>
      )}
      {finance && (
        <p>
          V5 Finance · Validates · {finance} · Web · No time limit. This step cannot be skipped or
          escalated.
        </p>
      )}
      {select(
        "Every manager level skipped",
        ["BLOCK_SUBMISSION", "PROJECT_ADMIN", "V5_FINANCE"],
        r.allLevelsSkippedAction,
        (v) => patch({ allLevelsSkippedAction: v }),
      )}
      {!finance && <small>V5 Finance requires Payout Tracking and a Finance designation.</small>}
      {r.allLevelsSkippedAction === "V5_FINANCE" && (
        <p className={styles.warn}>A claim no manager has seen would reach V5 Finance.</p>
      )}
      {blocking(r) && (
        <label>
          Message when submission is blocked · shown on opening and at submit
          <textarea
            required
            value={r.blockMessage}
            onChange={(e) => patch({ blockMessage: e.target.value })}
          />
        </label>
      )}
      {!visit && (
        <small>
          Visit claims use the levels in Visits › Claims. Finance and payout settings come from this
          configuration.
        </small>
      )}
      {!locked && (
        <button
          type="button"
          onClick={() => onChange(undefined)}
        >
          Discard shared rules and return to previous setup
        </button>
      )}
    </section>
  );
}
