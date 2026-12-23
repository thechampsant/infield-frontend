"use client";

import { useState } from "react";
import { AlertTriangle, ChevronDown, Info, Lock, Shield } from "lucide-react";

export type ProjectAdminTimeoutAction = "AUTO_REJECT" | "AUTO_APPROVE" | "STAY_PENDING";

export interface ClaimsProjectAdminEscalationCardProps {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  hasRouteToProjectAdmin?: boolean;
  timeoutDays: string;
  onTimeoutDaysChange: (days: string) => void;
  timeoutAction: ProjectAdminTimeoutAction;
  onTimeoutActionChange: (action: ProjectAdminTimeoutAction) => void;
  attachmentRequired: boolean;
  onAttachmentRequiredChange: (required: boolean) => void;
  defaultOpen?: boolean;
}

const TIMEOUT_OPTIONS: { value: ProjectAdminTimeoutAction; label: string }[] = [
  { value: "AUTO_REJECT", label: "Auto-reject" },
  { value: "AUTO_APPROVE", label: "Auto-approve" },
  { value: "STAY_PENDING", label: "Stay pending, no time limit" },
];

const PLATFORM_RULES = [
  {
    id: "approve",
    title: "Project Admin approves",
    description:
      'The claim continues as if that level had approved: from L1 to L2 (or to V5 Finance if there is no L2), from L2 to V5 Finance. History reads "Approved by Project Admin", never as the manager.',
  },
  {
    id: "once-per-claim",
    title: "Once per claim",
    description:
      "The Project Admin acts at most once on a claim. After that, a rule that would send it back auto-rejects it (no action in time) or moves it on (deactivated), and an unmapped level is skipped.",
  },
  {
    id: "reject",
    title: "Project Admin rejects",
    description: "The claim is closed. The employee sees the remarks.",
  },
  {
    id: "v5-finance",
    title: "V5 Finance",
    description: "The V5 Finance step never sends a claim to the Project Admin.",
  },
] as const;

export function ClaimsProjectAdminEscalationCard({
  enabled,
  onEnabledChange,
  hasRouteToProjectAdmin = false,
  timeoutDays,
  onTimeoutDaysChange,
  timeoutAction,
  onTimeoutActionChange,
  attachmentRequired,
  onAttachmentRequiredChange,
  defaultOpen = true,
}: ClaimsProjectAdminEscalationCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const isStayPending = timeoutAction === "STAY_PENDING";

  return (
    <section className={`claims-settingsCard${open ? " open" : ""}`}>
      <button
        type="button"
        className="claims-settingsCard__head"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="claims-project-admin-escalation-body"
      >
        <span className="claims-settingsCard__headLeft">
          <span
            className="claims-settingsCard__icon claims-settingsCard__icon--purple"
            aria-hidden="true"
          >
            <Shield size={20} strokeWidth={1.9} />
          </span>
          <span className="claims-settingsCard__heading">
            <span className="claims-settingsCard__titleRow">
              <span className="claims-settingsCard__title">Project Admin Escalation</span>
              <span className="claims-newBadge">NEW</span>
            </span>
            <span className="claims-settingsCard__desc">
              On by default: claims go to the Project Admin as today. Turn off to use each
              level&apos;s rules instead
            </span>
          </span>
        </span>
        <ChevronDown size={18} className="claims-settingsCard__chevron" aria-hidden="true" />
      </button>

      {open ? (
        <div className="claims-settingsCard__body" id="claims-project-admin-escalation-body">
          <div className="claims-timeWindow__info">
            <Info size={16} aria-hidden="true" />
            <p>
              Today, claims with no manager mapped, a manager who doesn&apos;t act in time or a
              deactivated manager go to the Project Admin&apos;s web Inbox. This stays on for
              existing configurations. Turn it off to route those claims by each level&apos;s rules
              instead.
            </p>
          </div>

          <div className="claims-toggleSurface claims-paEscalation__toggleRow">
            <div>
              <strong>Send claims to the Project Admin</strong>
              <p>
                When on, claims go to the Project Admin as today. When off, they never go there.
                Attendance and leave keep their own escalation.
              </p>
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                role="switch"
                aria-label="Send claims to the Project Admin"
                checked={enabled}
                onChange={(event) => onEnabledChange(event.target.checked)}
              />
              <span className="toggle-track" />
              <span className="toggle-thumb" />
            </label>
          </div>

          {enabled ? (
            <>
              {!hasRouteToProjectAdmin ? (
                <div className="claims-settingsCard__warning claims-paEscalation__warning" role="status">
                  <AlertTriangle size={15} aria-hidden="true" />
                  <p>
                    Nothing routes to the Project Admin yet. Pick &quot;Send to Project Admin&quot;
                    in a level rule under Approval Levels.
                  </p>
                </div>
              ) : null}

              <div className="claims-paEscalation__rowCard">
                <div className="claims-paEscalation__rowText">
                  <strong>Who acts</strong>
                  <p>Any active Project Admin, from the web Inbox.</p>
                </div>
                <span className="claims-paEscalation__rowValue">Project Admin</span>
              </div>

              <div className="claims-paEscalation__rowCard claims-paEscalation__rowCard--disabled">
                <div className="claims-paEscalation__rowText">
                  <strong>Also send to sub-admins of the employee&apos;s designation</strong>
                  <p>Needs RBAC: sub-admin scope by designation is part of the RBAC build.</p>
                </div>
                <label className="toggle" aria-disabled="true">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label="Also send to sub-admins of the employee's designation"
                    checked={false}
                    disabled
                    onChange={() => {}}
                  />
                  <span className="toggle-track" />
                  <span className="toggle-thumb" />
                </label>
              </div>

              <div className="claims-paEscalation__controlGroup">
                <span className="claims-settingsCard__label">
                  If the Project Admin doesn&apos;t act
                </span>
                <div className="claims-paEscalation__daysRow">
                  <input
                    id="claims-pa-timeout-days"
                    className="form-input claims-paEscalation__daysInput"
                    type="number"
                    min={1}
                    max={30}
                    step={1}
                    aria-label="Calendar days before Project Admin timeout action"
                    disabled={isStayPending}
                    value={timeoutDays}
                    onChange={(event) => onTimeoutDaysChange(event.target.value)}
                  />
                  <label className="claims-paEscalation__daysLabel" htmlFor="claims-pa-timeout-days">
                    calendar days, then
                  </label>
                </div>
                <div
                  className="claims-paEscalation__pills"
                  role="radiogroup"
                  aria-label="Action when Project Admin does not act"
                >
                  {TIMEOUT_OPTIONS.map((option) => {
                    const selected = timeoutAction === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`claims-paEscalation__pill${selected ? " selected" : ""}`}
                        onClick={() => onTimeoutActionChange(option.value)}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="claims-paEscalation__controlGroup">
                <span className="claims-settingsCard__label">Attachment on approve or reject</span>
                <div
                  className="claims-paEscalation__pills"
                  role="radiogroup"
                  aria-label="Attachment requirement on approve or reject"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={attachmentRequired}
                    className={`claims-paEscalation__pill${attachmentRequired ? " selected" : ""}`}
                    onClick={() => onAttachmentRequiredChange(true)}
                  >
                    Required
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={!attachmentRequired}
                    className={`claims-paEscalation__pill${!attachmentRequired ? " selected" : ""}`}
                    onClick={() => onAttachmentRequiredChange(false)}
                  >
                    Optional
                  </button>
                </div>
                <p className="claims-settingsCard__hint">
                  PDF, JPG, PNG or WebP. In bulk, the same file is added to every request. Remarks
                  are optional on approve and required on reject.
                </p>
              </div>

              <div className="claims-paEscalation__rulesList">
                {PLATFORM_RULES.map((rule) => (
                  <div key={rule.id} className="claims-paEscalation__ruleCard">
                    <span className="claims-paEscalation__ruleIcon" aria-hidden="true">
                      <Lock size={15} strokeWidth={1.8} />
                    </span>
                    <div className="claims-paEscalation__ruleBody">
                      <strong>{rule.title}</strong>
                      <p>{rule.description}</p>
                    </div>
                    <span className="claims-paEscalation__ruleTag">PLATFORM RULE</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="claims-timeWindow__info">
              <Info size={16} aria-hidden="true" />
              <p>
                Claims never go to the Project Admin. &quot;Send to Project Admin&quot; stays greyed
                out in the approval levels.
              </p>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
