"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, UserX } from "lucide-react";
import { Modal } from "@/components/project-admin/shared/modal";
import { PendingRequestNotice } from "@/components/project-admin/shared/pending-request-notice";
import { splitNoticeLines } from "@/lib/project-admin/pending-request-notice";
import type {
  DeactivationBlockingClaim,
  DeactivationRemovedFromMapping,
  UserDeactivationImpact,
} from "@/lib/api/project-users-service";

export const DEACTIVATE_FALLBACK_COPY = "Deactivate this record?";
export const DEACTIVATE_EMPTY_COPY = "No open claims and no claims waiting with them.";

function resolveClaimTone(claim: DeactivationBlockingClaim): NonNullable<DeactivationBlockingClaim["statusTone"]> {
  if (claim.statusTone) return claim.statusTone;
  const label = claim.statusLabel.toLowerCase();
  if (label.includes("finance")) return "blue";
  if (label.includes("moved")) return "amber";
  if (label.includes("reject") || label.includes("block")) return "red";
  return "yellow";
}

function formatClaimAmount(amount?: number): string {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "";
  return ` · ₹${amount.toLocaleString("en-IN")}`;
}

function buildMappingWarning(
  name: string,
  mapping?: DeactivationRemovedFromMapping,
): string | null {
  if (!mapping) return null;
  const { l1Count, l2Count } = mapping;
  if (l1Count <= 0 && l2Count <= 0) return null;
  const parts: string[] = [];
  if (l1Count > 0) {
    parts.push(`L1 for ${l1Count} ${l1Count === 1 ? "employee" : "employees"}`);
  }
  if (l2Count > 0) {
    parts.push(`L2 for ${l2Count} ${l2Count === 1 ? "employee" : "employees"}`);
  }
  return `${name} is also removed as ${parts.join(" and ")}. Map new managers in the Reportee Map, or those levels follow their “not mapped” rule.`;
}

/**
 * Confirms a user deactivation. Shows what happens to pending requests and claims:
 * - Blocked while the employee has open claims (until validated, rejected or withdrawn)
 *   or pending requests from other modules.
 * - For an approver, groups waiting claims by their level's "deactivated" destination
 *   (next level, V5 Finance, or Project Admin) and warns about removed L1/L2 mappings.
 */
export function DeactivateUserModal({
  open,
  loading,
  userName,
  impact,
  submitting,
  dateOfExit,
  onDateOfExitChange,
  claimsHref,
  onViewClaims,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  loading: boolean;
  userName?: string;
  /** null when the impact could not be loaded; the plain confirm is shown instead. */
  impact: UserDeactivationImpact | null;
  submitting?: boolean;
  dateOfExit: string;
  onDateOfExitChange: (value: string) => void;
  claimsHref?: string;
  onViewClaims?: () => void;
  error?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [includeDateOfLeaving, setIncludeDateOfLeaving] = useState(Boolean(dateOfExit));
  const blocked = impact?.canDeactivate === false;
  const blockingClaims = impact?.blockingClaims ?? [];
  const blockedByClaims = impact?.code === "USER_HAS_OPEN_CLAIMS" || blockingClaims.length > 0;
  const validatedClaimsCount = impact?.validatedClaimsCount ?? 0;
  const waitingClaims = impact?.waitingClaims;
  const waitingGroups = waitingClaims?.groups ?? [];
  const waitingTotal = waitingClaims?.total ?? 0;
  const displayName = userName || impact?.fullName || "this user";
  const firstName = impact?.firstName || displayName.split(/\s+/)[0] || displayName;
  const mappingWarning = buildMappingWarning(displayName, impact?.removedFromMapping);
  const message = impact?.message || DEACTIVATE_FALLBACK_COPY;
  const showDateOfLeavingInput = includeDateOfLeaving || Boolean(dateOfExit);

  const blockedHeadline = impact?.message || (
    blockingClaims.length > 0
      ? `${blockingClaims.length} ${blockingClaims.length === 1 ? "claim is" : "claims are"} still with an approver, the Project Admin or V5 Finance. Deactivation is blocked until each one is validated, rejected or withdrawn.`
      : message
  );

  const title = blocked
    ? userName
      ? `Can't deactivate ${userName}`
      : "Can't deactivate user"
    : userName
      ? `Deactivate ${userName}?`
      : "Deactivate user?";

  const blockedFooter = (
    <>
      <button type="button" className="btn btn-secondary" onClick={onCancel}>
        Close
      </button>
      {blockedByClaims && claimsHref ? (
        <Link href={claimsHref} className="btn btn-primary" onClick={onCancel}>
          View claims
        </Link>
      ) : blockedByClaims && onViewClaims ? (
        <button type="button" className="btn btn-primary" onClick={onViewClaims}>
          View claims
        </button>
      ) : null}
    </>
  );

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      width={500}
      zIndex={40}
      footer={
        blocked ? (
          blockedFooter
        ) : (
          <>
            <button type="button" className="btn btn-secondary" onClick={onCancel}>
              Cancel
            </button>
            <button
              type="button"
              className="btn pa-deactivate-btn-danger"
              onClick={onConfirm}
              disabled={loading || submitting}
            >
              {submitting ? "Deactivating…" : "Deactivate"}
            </button>
          </>
        )
      }
    >
      {loading ? (
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--text)" }}>
          Checking pending requests…
        </p>
      ) : blocked ? (
        <>
          <div role="alert" className="pa-deactivate-alert">
            <UserX size={18} strokeWidth={1.9} aria-hidden />
            <div className="pa-deactivate-alert-lines">
              {blockingClaims.length > 0 ? (
                <p>{blockedHeadline}</p>
              ) : (
                splitNoticeLines(blockedHeadline).map((line, index) => (
                  <p key={index} style={{ fontWeight: line.isHeadline || line.isOutcome ? 600 : 500 }}>
                    {line.text}
                  </p>
                ))
              )}
            </div>
          </div>

          {blockingClaims.length > 0 && (
            <div className="pa-deactivate-claims" role="list" aria-label="Blocking claims">
              {blockingClaims.map((claim) => {
                const tone = resolveClaimTone(claim);
                return (
                  <div key={claim.id} className="pa-deactivate-claim-row" role="listitem">
                    <span
                      className="pa-deactivate-claim-id"
                      title={claim.claimNumber || claim.id}
                    >
                      {claim.claimNumber || claim.id}
                    </span>
                    <span className="pa-deactivate-claim-meta">
                      {claim.claimType}
                      {formatClaimAmount(claim.amount)}
                    </span>
                    <span className={`pa-deactivate-pill pa-deactivate-pill--${tone}`}>
                      <span className="pa-deactivate-pill-dot" aria-hidden />
                      {claim.statusLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {validatedClaimsCount > 0 && (
            <p className="pa-deactivate-note">
              {validatedClaimsCount}{" "}
              {validatedClaimsCount === 1
                ? "validated claim waiting for payout doesn't"
                : "validated claims waiting for payout don't"}{" "}
              block deactivation.
            </p>
          )}
        </>
      ) : waitingTotal > 0 ? (
        <>
          <p className="pa-deactivate-waiting-intro">
            <strong>
              {waitingTotal} {waitingTotal === 1 ? "claim is" : "claims are"} waiting
            </strong>{" "}
            with {firstName}. They move on at once, as the level&apos;s &ldquo;deactivated&rdquo; rule sets for each claim:
          </p>

          <div className="pa-deactivate-claims" role="list" aria-label="Waiting claims">
            {waitingGroups.map((group) => {
              const waitingIdsText = group.claims
                .map((claim) =>
                  claim.note
                    ? `${claim.claimNumber} (${claim.levelLabel}, ${claim.note})`
                    : `${claim.claimNumber} (${claim.levelLabel})`,
                )
                .join(", ");
              return (
              <div
                key={`${group.destination}:${group.label}`}
                className="pa-deactivate-waiting-row"
                role="listitem"
              >
                <span className="pa-deactivate-waiting-count">{group.count}</span>
                <span className="pa-deactivate-waiting-dest">{group.label}</span>
                <span className="pa-deactivate-waiting-ids" title={waitingIdsText}>
                  {waitingIdsText}
                </span>
                <span className={`pa-deactivate-pill pa-deactivate-pill--${group.statusTone}`}>
                  <span className="pa-deactivate-pill-dot" aria-hidden />
                  {group.statusLabel}
                </span>
              </div>
              );
            })}
          </div>

          {mappingWarning && (
            <div role="status" className="pa-deactivate-warning">
              <AlertTriangle size={17} strokeWidth={1.9} aria-hidden />
              <p>{mappingWarning}</p>
            </div>
          )}
        </>
      ) : impact?.message === DEACTIVATE_EMPTY_COPY ? (
        <>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--text)" }}>
            {DEACTIVATE_EMPTY_COPY}
          </p>
          {mappingWarning && (
            <div role="status" className="pa-deactivate-warning">
              <AlertTriangle size={17} strokeWidth={1.9} aria-hidden />
              <p>{mappingWarning}</p>
            </div>
          )}
        </>
      ) : !impact?.message ? (
        <>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--text)" }}>
            {message}
          </p>
          {mappingWarning && (
            <div role="status" className="pa-deactivate-warning">
              <AlertTriangle size={17} strokeWidth={1.9} aria-hidden />
              <p>{mappingWarning}</p>
            </div>
          )}
        </>
      ) : (
        <>
          <PendingRequestNotice tone="warning" message={impact.message} />
          {mappingWarning && (
            <div role="status" className="pa-deactivate-warning">
              <AlertTriangle size={17} strokeWidth={1.9} aria-hidden />
              <p>{mappingWarning}</p>
            </div>
          )}
        </>
      )}

      {!blocked && !loading && (
        <div className="pa-deactivate-dol">
          <label className="pa-deactivate-dol-check">
            <input
              type="checkbox"
              checked={showDateOfLeavingInput}
              disabled={submitting}
              onChange={(event) => {
                const checked = event.target.checked;
                setIncludeDateOfLeaving(checked);
                if (!checked) onDateOfExitChange("");
              }}
            />
            <span>Add Date of Leaving</span>
          </label>
          {showDateOfLeavingInput && (
            <label className="pa-deactivate-dol-field">
              Date of Leaving
              <input
                type="date"
                className="form-input"
                value={dateOfExit}
                disabled={submitting}
                onChange={(event) => onDateOfExitChange(event.target.value)}
              />
            </label>
          )}
        </div>
      )}

      {error && (
        <p role="alert" style={{ color: "var(--red)", marginTop: 12, marginBottom: 0 }}>
          {error}
        </p>
      )}
    </Modal>
  );
}
