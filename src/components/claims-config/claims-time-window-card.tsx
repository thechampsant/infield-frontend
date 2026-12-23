"use client";

import { useState } from "react";
import { AlertTriangle, Calendar, ChevronDown, Info } from "lucide-react";

export interface ClaimsTimeWindowCardProps {
  enabled: boolean;
  allowedDays: string;
  onEnabledChange: (enabled: boolean) => void;
  onAllowedDaysChange: (days: string) => void;
  defaultOpen?: boolean;
}

export function ClaimsTimeWindowCard({
  enabled,
  allowedDays,
  onEnabledChange,
  onAllowedDaysChange,
  defaultOpen = true,
}: ClaimsTimeWindowCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const displayDays = allowedDays.trim() || "0";

  return (
    <section className={`claims-settingsCard${open ? " open" : ""}`}>
      <button
        type="button"
        className="claims-settingsCard__head"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="claims-time-window-body"
      >
        <span className="claims-settingsCard__headLeft">
          <span
            className="claims-settingsCard__icon claims-settingsCard__icon--amber"
            aria-hidden="true"
          >
            <Calendar size={20} strokeWidth={1.9} />
          </span>
          <span className="claims-settingsCard__heading">
            <span className="claims-settingsCard__title">Claim Submission Time Window</span>
            <span className="claims-settingsCard__desc">Allowed window for past-date claims</span>
          </span>
        </span>
        <ChevronDown size={18} className="claims-settingsCard__chevron" aria-hidden="true" />
      </button>

      {open ? (
        <div className="claims-settingsCard__body" id="claims-time-window-body">
          <div className="claims-timeWindow__info">
            <Info size={16} aria-hidden="true" />
            <p>
              Checked against <strong>Date of Claim.</strong> For visit claims Date of Claim is the
              visit date. A future Date of Claim is refused. Submission date and time are recorded
              automatically.
            </p>
          </div>

          <div className="claims-toggleSurface claims-timeWindow__toggleRow">
            <strong>Enable</strong>
            <label className="toggle">
              <input
                type="checkbox"
                aria-label="Enable claim submission time window"
                checked={enabled}
                onChange={(event) => onEnabledChange(event.target.checked)}
              />
              <span className="toggle-track" />
              <span className="toggle-thumb" />
            </label>
          </div>

          {enabled ? (
            <div className="claims-timeWindow__config">
              <p className="claims-timeWindow__eyebrow">Time Window</p>

              <div className="claims-settingsCard__field">
                <span className="claims-settingsCard__label">Type</span>
                <div>
                  <span className="claims-timeWindow__typePill">T&ndash;X Days</span>
                </div>
              </div>

              <div className="claims-timeWindow__daysRow">
                <label className="claims-timeWindow__prefix" htmlFor="claims-time-window-days">
                  T&ndash;
                </label>
                <input
                  id="claims-time-window-days"
                  className="form-input claims-timeWindow__daysInput"
                  type="number"
                  min={1}
                  step={1}
                  value={allowedDays}
                  onChange={(event) => onAllowedDaysChange(event.target.value)}
                />
                <span className="claims-timeWindow__daysText">
                  <strong className="claims-timeWindow__daysUnit">days</strong> &middot; Date of
                  Claim can be up to {displayDays} days before submission
                </span>
              </div>
            </div>
          ) : (
            <div className="claims-settingsCard__warning claims-timeWindow__warning" role="status">
              <AlertTriangle size={15} aria-hidden="true" />
              <p>With the window off, only today&apos;s date is allowed.</p>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}
