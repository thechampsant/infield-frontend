"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Banknote, ChevronDown, Lock } from "lucide-react";
import { claimsConfigService, type Designation } from "@/lib/api";

export interface ClaimsPayoutTrackingCardProps {
  projectId: string;
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  designations: Designation[];
  financeDesignationId: string;
  onFinanceDesignationIdChange: (designationId: string) => void;
  allowRejectValidated: boolean;
  onAllowRejectValidatedChange: (allow: boolean) => void;
  defaultOpen?: boolean;
}

const PAYOUT_PLATFORM_RULES = [
  {
    id: "payout-date",
    title: "Payout date",
    description:
      "Mandatory when marking Settled. Nothing moves a claim from Validated to Settled automatically, and Settled claims lock.",
  },
  {
    id: "finance-users",
    title: "Finance users",
    description: "The Project Admin gives or removes the Finance designation in Users.",
  },
] as const;

function FinanceUsers({ projectId, designationId }: { projectId: string; designationId: string }) {
  const [message, setMessage] = useState("Loading Finance users…");
  useEffect(() => {
    let current = true;
    claimsConfigService.designationHolders(projectId, designationId).then(({ count, users }) => {
      const names = users.map(user => user.name).filter(Boolean).join(", ");
      if (current) setMessage(`${count} ${count === 1 ? "user" : "users"}${names ? " · " + names : ""}`);
    }).catch(() => {
      if (current) setMessage("Could not load users for this designation.");
    });
    return () => { current = false; };
  }, [projectId, designationId]);
  return <p role="status">{message}</p>;
}

export function ClaimsPayoutTrackingCard({
  projectId,
  enabled = false,
  onEnabledChange,
  designations,
  financeDesignationId = "",
  onFinanceDesignationIdChange,
  allowRejectValidated = false,
  onAllowRejectValidatedChange,
  defaultOpen = true,
}: ClaimsPayoutTrackingCardProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className={`claims-settingsCard${open ? " open" : ""}`}>
      <button
        type="button"
        className="claims-settingsCard__head"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="claims-payout-tracking-body"
      >
        <span className="claims-settingsCard__headLeft">
          <span
            className="claims-settingsCard__icon claims-settingsCard__icon--green"
            aria-hidden="true"
          >
            <Banknote size={20} strokeWidth={1.9} />
          </span>
          <span className="claims-settingsCard__heading">
            <span className="claims-settingsCard__titleRow">
              <span className="claims-settingsCard__title">Payout Tracking</span>
              <span className="claims-newBadge">NEW</span>
            </span>
            <span className="claims-settingsCard__desc">
              Validated &rarr; Settled by the Finance designation, by hand after payout
            </span>
          </span>
        </span>
        <ChevronDown size={18} className="claims-settingsCard__chevron" aria-hidden="true" />
      </button>

      {open ? (
        <div className="claims-settingsCard__body" id="claims-payout-tracking-body">
          <div className="claims-toggleSurface claims-paEscalation__toggleRow">
            <div>
              <strong>Track payout after validation</strong>
              <p>
                Adds two statuses after the last manager level: Validated, then Settled. Off for
                existing configurations: claims are settled at final approval, as today.
              </p>
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                role="switch"
                aria-label="Track payout after validation"
                checked={Boolean(enabled)}
                onChange={(event) => onEnabledChange(event.target.checked)}
              />
              <span className="toggle-track" />
              <span className="toggle-thumb" />
            </label>
          </div>

          {enabled ? (
            <>
              <div className="claims-payout__flow" aria-label="Payout status flow">
                <div className="claims-payout__step claims-payout__step--validated">
                  <strong>Validated</strong>
                  <span>Set when V5 Finance validates</span>
                </div>
                <ArrowRight size={14} className="claims-payout__arrow" aria-hidden="true" />
                <div className="claims-payout__step claims-payout__step--settled">
                  <strong>Settled</strong>
                  <span>Set by hand after payout</span>
                </div>
              </div>

              <div className="claims-paEscalation__rowCard claims-payout__designationRow">
                <div className="claims-paEscalation__rowText">
                  <strong>Finance designation</strong>
                  <p>
                    Users with this designation get the Finance view on the web: validate, reject,
                    mark Settled and reject after validation. Claims reach them after the last
                    manager level.
                  </p>
                  {financeDesignationId && (
                    <FinanceUsers key={projectId + financeDesignationId} projectId={projectId} designationId={financeDesignationId} />
                  )}
                </div>
                <select
                  className="form-input claims-payout__select"
                  aria-label="Finance designation"
                  value={financeDesignationId}
                  onChange={(event) => onFinanceDesignationIdChange(event.target.value)}
                >
                  <option value="">Select designation</option>
                  {designations.map((designation) => (
                    <option key={designation.id} value={designation.id}>
                      {designation.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="claims-toggleSurface claims-paEscalation__toggleRow">
                <div>
                  <strong>Allow rejecting a validated claim</strong>
                  <p>
                    With a mandatory reason, for example when it fails the client&apos;s offline
                    payout check.
                  </p>
                </div>
                <label className="toggle">
                  <input
                    type="checkbox"
                    role="switch"
                    aria-label="Allow rejecting a validated claim"
                    checked={Boolean(allowRejectValidated)}
                    onChange={(event) => onAllowRejectValidatedChange(event.target.checked)}
                  />
                  <span className="toggle-track" />
                  <span className="toggle-thumb" />
                </label>
              </div>

              <div className="claims-paEscalation__rulesList">
                {PAYOUT_PLATFORM_RULES.map((rule) => (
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
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
