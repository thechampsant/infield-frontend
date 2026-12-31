"use client";
import { ChevronDown, GitBranch, ShieldCheck } from "lucide-react";
import { useId, useRef, type ReactNode } from "react";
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
  children?: ReactNode;
  escalationCard?: ReactNode;
  enabled?: boolean;
  onEscalationOff: () => void;
  onEnable?: (enabled: boolean) => void;
};

function ProjectAdminEscalation({ value, onChange, legacy, visit, onEscalationOff }: ManagerEditorProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const helpId = useId();
  const enabled = value?.projectAdminEscalationEnabled !== false;
  const { changes, next } = disableAdmin(value ?? newRules());

  function turnOff() {
    onChange(next);
    onEscalationOff();
  }

  function toggle() {
    if (!enabled && value) {
      onChange({ ...value, projectAdminEscalationEnabled: true });
    } else if (changes.length) {
      dialog.current?.showModal();
    } else {
      turnOff();
    }
  }

  return (
    <details className={styles.accordion}>
      <summary>
        <ShieldCheck aria-hidden="true" />
        <span>
          Project Admin Escalation
          <small>
            {enabled
              ? "On by default. Turn off to use each level’s rules instead."
              : "Off · Manager rules apply to new claims."}
          </small>
        </span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className={styles.panel}>
        <div className={styles.switchRow}>
          <strong>Send claims to the Project Admin</strong>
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
        <p id={helpId} className={styles.info} aria-live="polite">
          {enabled
            ? "By default, claims with a missing, overdue or deactivated manager go to the Project Admin’s web Inbox. Existing configurations keep this setting. Turn it off to use each level’s rules instead."
            : "Claims never go to the Project Admin when escalation is off. “Send to Project Admin” stays disabled in the approval levels."}
        </p>
        <small>Attendance and leave keep their own escalation settings.</small>
        <dialog ref={dialog} className={styles.confirm} aria-labelledby={titleId}>
          <h3 id={titleId}>Turn off Project Admin escalation?</h3>
          <p>
            Claims with a missing, silent or deactivated manager will stop going to the Project Admin.
            Saving this configuration changes the following rules for new claims.
          </p>
          {!value && (
            <p className={styles.warn}>
              {legacy
                ? "Saving will replace the existing approval workflow with shared manager levels."
                : "This will set up Manager 1 as the first approval level."}{" "}
              Review the levels for {visit ? "visit claims" : "all claim types"} before saving.
            </p>
          )}
          <ul>
            {changes.map((change, index) => (
              <li key={index}>{change}</li>
            ))}
          </ul>
          {blocking(next) && !next.blockMessage.trim() && (
            <p>Enter a message for employees whose submission is blocked before saving.</p>
          )}
          <p>Claims already with the Project Admin stay there until they act.</p>
          <div className={styles.actions}>
            <button type="button" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                dialog.current?.close();
                turnOff();
              }}
            >
              Turn off escalation
            </button>
          </div>
        </dialog>
      </div>
    </details>
  );
}

export function ManagerEditor(props: ManagerEditorProps) {
  const { value, visit, types, enabled = true, onEnable, locked, legacy, onChange, children } = props;
  const migration = useRef<HTMLDialogElement>(null);
  const title = useId();
  return (
    <>
      <details className={styles.accordion} open>
        <summary>
          <GitBranch aria-hidden="true" />
          <span>
            Approval Levels
            <small>
              {visit ? "Visit claims" : "One set for every claim type"} · Choose who approves, how long they
              get and what happens if a manager is unavailable.
            </small>
          </span>
          <ChevronDown aria-hidden="true" />
        </summary>
        <div className={styles.panel}>
          {!value ? (
            <>
              <p>
                {legacy
                  ? "This configuration uses existing approval levels. Saving other changes keeps them in place."
                  : "No shared approval levels are configured."}
              </p>
              <button type="button" onClick={() => migration.current?.showModal()}>
                Set up shared manager levels
              </button>
              <dialog ref={migration} aria-labelledby={title} className={styles.confirm}>
                <h3 id={title}>Use shared manager levels?</h3>
                <p>
                  Saving will replace the existing approval workflow for{" "}
                  {visit ? "visit claims" : types.filter(Boolean).join(", ") || "all claim types"}. Pending
                  claims keep their original rules.
                </p>
                <div className={styles.actions}>
                  <button type="button" onClick={() => migration.current?.close()}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      migration.current?.close();
                      onChange(newRules());
                    }}
                  >
                    Review shared levels
                  </button>
                </div>
              </dialog>
            </>
          ) : (
            <>
              {!locked && (
                <div className={styles.warn}>
                  <p>
                    Saving will replace the previous approval settings for{" "}
                    {visit ? "visit claims" : "all claim types"}.
                  </p>
                  <button type="button" onClick={() => onChange(undefined)}>
                    Discard shared rules and return to previous setup
                  </button>
                </div>
              )}
              {onEnable && (
                <div className={styles.switchRow}>
                  <div>
                    <strong>Enable approval</strong>
                    <p>Applies to every claim type in this configuration.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    className={styles.switch}
                    aria-label="Enable approval"
                    aria-checked={enabled}
                    onClick={() => onEnable(!enabled)}
                  >
                    {enabled ? "On" : "Off"}
                    <span className={styles.track} aria-hidden="true" />
                  </button>
                </div>
              )}
              {!enabled && (
                <p className={styles.warn}>
                  New claims will skip approval. Your levels are retained for when you turn approval back on.
                </p>
              )}
              <p className={styles.info}>
                {visit ? "These approval levels apply to visit claims." : "These approval levels apply to every claim type in this configuration."}{" "}
                Each level counts calendar days starting at 00:00 the day after the claim reaches it.
                The last day ends at 23:59. Changes apply to claims submitted after you save.
                Submitted claims keep their original rules.
              </p>
              {enabled && children}
              <div className={styles.headline}>
                <strong>
                  {visit ? "Visit claims · Approval levels" : "Approval levels · all claim types"}
                </strong>
                {!visit && <span>{types.filter(Boolean).join(", ")}</span>}
              </div>
              <ApprovalLevels {...props} value={value} />
            </>
          )}
        </div>
      </details>
      {props.escalationCard ?? <ProjectAdminEscalation {...props} />}
    </>
  );
}

const outcomes = {
  MOVE_TO_NEXT: "moves to the next level",
  AUTO_REJECT: "auto-rejects",
  AUTO_APPROVE: "auto-approves",
  PROJECT_ADMIN: "goes to the Project Admin",
};

function ApprovalLevels({ value: r, onChange, finance, visit }: ManagerEditorProps & { value: Rules }) {
  const patch = (change: Partial<Rules>) => onChange({ ...r, ...change });
  function actionButtons<T extends Action>(
    label: string,
    options: readonly T[],
    value: T | undefined,
    set: (v: T) => void,
  ) {
    return (
      <div className={styles.rule}>
        <span>{label}</span>
        <div className={styles.options} role="group" aria-label={label}>
          {options.map((a) => {
            const disabled = a === "PROJECT_ADMIN" && !r.projectAdminEscalationEnabled;
            return (
              <button
                type="button"
                key={a}
                disabled={disabled}
                aria-pressed={value === a}
                title={disabled ? "Turn on Project Admin escalation to use this" : undefined}
                onClick={() => {
                  if (value !== a) set(a);
                }}
              >
                {actions[a]}
              </button>
            );
          })}
        </div>
        {!value && <small className={styles.warn}>Choose an action before saving.</small>}
      </div>
    );
  }
  return (
    <>
      {!r.projectAdminEscalationEnabled && (
        <small>Turn on Project Admin escalation to use “Send to Project Admin”.</small>
      )}
      <small>Up to 2 manager levels · L1 and L2</small>
      {r.levels.map((l, i) => {
        const update = (delta: Partial<ManagerLevel>) =>
          patch({ levels: r.levels.map((item, j) => (i === j ? { ...item, ...delta } : item)) });
        const canChooseSource = !visit && i === 1;
        const uploaded = canChooseSource && l.approverSource === "APPROVER_MAPPING";
        const last = i === r.levels.length - 1;
        return (
          <div key={i} className={styles.step}>
            {i > 0 && <div className={styles.connector}>then</div>}
            <section className={styles.level} aria-label={`Level ${i + 1}`}>
              <div className={styles.cardHead}>
                <span className={styles.number}>{i + 1}</span>
                <input
                  aria-label={`Level ${i + 1} name`}
                  maxLength={100}
                  value={l.name}
                  onChange={(e) => update({ name: e.target.value })}
                />
                <span className={styles.badge}>Approves</span>
                <small>
                  {uploaded ? "Approver Mapping · L2 approver" : "Reportee Map · Manager " + (i + 1)} · {l.timeLimitDays || "—"}{" "}
                  {l.timeLimitDays === 1 ? "day" : "days"}
                  {l.timeoutAction && `, then ${outcomes[l.timeoutAction]}`}
                </small>
                <button
                  type="button"
                  className={styles.remove}
                  aria-label={`Remove L${i + 1}`}
                  disabled={!last || i === 0}
                  title={i === 0 ? "Manager 1 is required" : undefined}
                  onClick={() => patch({ levels: r.levels.slice(0, -1) })}
                >
                  Remove
                </button>
              </div>
              <div className={styles.body}>
                <div className={styles.grid}>
                  <label>
                    Approver
                    <select aria-label={`Approver source for level ${i + 1}`}
                      value={uploaded ? "APPROVER_MAPPING" : "REPORTEE_MAP"}
                      disabled={!canChooseSource}
                      onChange={e => update({ approverSource: e.target.value === "APPROVER_MAPPING" ? "APPROVER_MAPPING" : "REPORTEE_MAP" })}>
                      <option value="REPORTEE_MAP">Reporting hierarchy (Reportee Map)</option>
                      {canChooseSource && <option value="APPROVER_MAPPING">Approver mapping (uploaded)</option>}
                    </select>
                  </label>
                  <label>
                    Role
                    <select
                      aria-label={`Role for level ${i + 1}`}
                      disabled={uploaded}
                      value={l.approverType}
                      onChange={(e) =>
                        update({ approverType: e.target.value as ManagerLevel["approverType"] })
                      }
                    >
                      <option value="MANAGER_1" disabled={i !== 0}>
                        Manager 1 · direct manager
                      </option>
                      <option value="MANAGER_2" disabled={i !== 1}>
                        {uploaded ? "L2 approver" : "Manager 2 · manager’s manager"}
                      </option>
                    </select>
                    <small>Read from Uploaders › {uploaded ? "Approver Mapping" : "Reportee Map"}</small>
                  </label>
                </div>
                <div>
                  <strong>Approves on</strong>
                  <div className={styles.options} role="group" aria-label={`Approves on for level ${i + 1}`}>
                    {(["App", "Web", "Both"] as const).map((mode) => (
                      <button
                        type="button"
                        key={mode}
                        aria-pressed={l.mode === mode}
                        onClick={() => update({ mode })}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>
                <label>
                  Time limit
                  <span className={styles.days}>
                    <input
                      type="number"
                      aria-label={`Days for level ${i + 1}`}
                      min={1}
                      max={30}
                      value={l.timeLimitDays || ""}
                      onChange={(e) => update({ timeLimitDays: Number(e.target.value) })}
                    />
                    calendar days
                  </span>
                </label>
                <div className={styles.conditions}>
                  <strong>If {l.name.trim() || `L${i + 1}`}’s approver…</strong>
                  {actionButtons("Doesn’t act in time", ["MOVE_TO_NEXT", ...fallback], l.timeoutAction, (v) =>
                    update({
                      timeoutAction: v,
                      noNextLevelAction: v === "MOVE_TO_NEXT"
                        ? l.noNextLevelAction ?? (l.timeoutAction ? "AUTO_REJECT" : undefined)
                        : undefined,
                    }),
                  )}
                  {l.timeoutAction === "MOVE_TO_NEXT" &&
                    actionButtons("No next manager for this employee", fallback, l.noNextLevelAction, (v) =>
                      update({ noNextLevelAction: v }),
                    )}
                  {actionButtons(
                    "Isn’t mapped",
                    ["SKIP", "PROJECT_ADMIN", "BLOCK_SUBMISSION"],
                    l.missingApproverAction,
                    (v) => update({ missingApproverAction: v }),
                  )}
                  {actionButtons(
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
                    Auto-approve records an approval the manager never gave. Prefer moving on or
                    auto-rejecting.
                  </p>
                )}
                {l.missingApproverAction === "BLOCK_SUBMISSION" && (
                  <p className={styles.info}>
                    Employees missing this manager cannot submit even when later levels are mapped.
                  </p>
                )}
              </div>
            </section>
          </div>
        );
      })}
      {r.levels.length < 2 && (
        <button type="button" onClick={() => patch({ levels: [...r.levels, newLevel(r.levels.length)] })}>
          + Add manager level
        </button>
      )}
      {finance && (
        <p>
          V5 Finance · Validates · {finance} · Web · No time limit. This step cannot be skipped or escalated.
        </p>
      )}
      <strong>No approver is mapped at any manager level</strong>
      <p>
        This action applies only after each level’s own rule has skipped it.
      </p>
      <label>
        Every manager level skipped
        <select
          value={r.allLevelsSkippedAction}
          onChange={(e) =>
            patch({ allLevelsSkippedAction: e.target.value as Rules["allLevelsSkippedAction"] })
          }
        >
          <option value="BLOCK_SUBMISSION">{actions.BLOCK_SUBMISSION}</option>
          <option value="PROJECT_ADMIN" disabled={!r.projectAdminEscalationEnabled}>
            {actions.PROJECT_ADMIN}
          </option>
          <option value="V5_FINANCE" disabled={!finance}>
            {actions.V5_FINANCE}
          </option>
        </select>
      </label>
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
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={r.notifyApproverOnRoute}
            onChange={(e) => patch({ notifyApproverOnRoute: e.target.checked })}
          />
          Email manager when request reaches Inbox
        </label>
      )}
      <div className={styles.notes}>
        <p>
          <strong>Approvers</strong> L1 is the direct manager from the Reportee Map.{" "}
          {r.levels[1]?.approverSource === "APPROVER_MAPPING"
            ? "L2 is the employee’s uploaded approver, even when L1 is missing. "
            : "L2 is the direct manager’s manager. "}
          Inactive managers, self-mappings and an L2 who is also L1 count as missing.{" "}
          {r.levels[1]?.approverSource === "APPROVER_MAPPING" && r.levels[0].missingApproverAction === "SKIP" &&
            "With no L1, the claim goes straight to a mapped L2. "}
          {!r.projectAdminEscalationEnabled && blocking(r) &&
            "If neither manager is mapped, the employee cannot submit."}
        </p>
        <p>
          <strong>Remapping</strong> Pending claims keep their original approvers.
        </p>
        {!visit && (
          <p>
            <strong>Visit claims</strong> Configure reporting levels separately in Visits › Claims. This configuration’s payout tracking and V5 Finance settings also apply to visit claims.
          </p>
        )}
      </div>
    </>
  );
}
