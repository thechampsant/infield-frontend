"use client";

import { useState } from "react";
import { ChevronDown, Lock, RotateCcw } from "lucide-react";

export type ClaimWithdrawPolicy =
  | "NOT_ALLOWED"
  | "UNTIL_FIRST_APPROVER_ACTS"
  | "UNTIL_FINAL_MANAGER_APPROVAL"
  | "UNTIL_V5_FINANCE_VALIDATES";

export interface ClaimsEmployeeActionsCardProps {
  withdrawPolicy: ClaimWithdrawPolicy;
  onWithdrawPolicyChange: (policy: ClaimWithdrawPolicy) => void;
  defaultOpen?: boolean;
}

const WITHDRAW_OPTIONS: { value: ClaimWithdrawPolicy; label: string }[] = [
  { value: "NOT_ALLOWED", label: "Not allowed" },
  { value: "UNTIL_FIRST_APPROVER_ACTS", label: "Until the first approver acts" },
  { value: "UNTIL_FINAL_MANAGER_APPROVAL", label: "Until final manager approval" },
  { value: "UNTIL_V5_FINANCE_VALIDATES", label: "Until V5 Finance validates" },
];

export function ClaimsEmployeeActionsCard({
  withdrawPolicy = "NOT_ALLOWED",
  onWithdrawPolicyChange,
  defaultOpen = true,
}: ClaimsEmployeeActionsCardProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className={`claims-settingsCard${open ? " open" : ""}`}>
      <button
        type="button"
        className="claims-settingsCard__head"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="claims-employee-actions-body"
      >
        <span className="claims-settingsCard__headLeft">
          <span
            className="claims-settingsCard__icon claims-settingsCard__icon--amber"
            aria-hidden="true"
          >
            <RotateCcw size={20} strokeWidth={1.9} />
          </span>
          <span className="claims-settingsCard__heading">
            <span className="claims-settingsCard__titleRow">
              <span className="claims-settingsCard__title">Employee Actions</span>
              <span className="claims-newBadge">NEW</span>
            </span>
            <span className="claims-settingsCard__desc">
              Withdraw a claim, and employee exit
            </span>
          </span>
        </span>
        <ChevronDown size={18} className="claims-settingsCard__chevron" aria-hidden="true" />
      </button>

      {open ? (
        <div className="claims-settingsCard__body" id="claims-employee-actions-body">
          <div className="claims-paEscalation__controlGroup">
            <span className="claims-settingsCard__label">Withdraw a claim raised by mistake</span>
            <div
              className="claims-paEscalation__pills"
              role="radiogroup"
              aria-label="Withdraw a claim raised by mistake"
            >
              {WITHDRAW_OPTIONS.map((option) => {
                const selected = withdrawPolicy === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`claims-paEscalation__pill${selected ? " selected" : ""}`}
                    onClick={() => onWithdrawPolicyChange(option.value)}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <p className="claims-settingsCard__hint">
              From Inbox &rsaquo; Raised by Me, with a reason. Status becomes Withdrawn and
              approvers, including the Project Admin, stop seeing it.
            </p>
          </div>

          <div className="claims-paEscalation__ruleCard">
            <span className="claims-paEscalation__ruleIcon" aria-hidden="true">
              <Lock size={15} strokeWidth={1.8} />
            </span>
            <div className="claims-paEscalation__ruleBody">
              <strong>Employee exit</strong>
              <p>
                An employee can&apos;t be deactivated, in the portal or through the user API, while
                a claim is with an approver, the Project Admin or V5 Finance. Validated claims
                waiting for payout don&apos;t block it.
              </p>
            </div>
            <span className="claims-paEscalation__ruleTag">PLATFORM RULE</span>
          </div>
        </div>
      ) : null}
    </section>
  );
}
