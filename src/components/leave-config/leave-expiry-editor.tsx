"use client";

import { useId } from "react";
import type { LeaveTypeConfig } from "@/lib/api/leave-config-service";
import {
  backdatedDaysNeeded,
  creditSummary,
  formatDay,
  leaveCycleExpiryErrors,
  leaveCyclePreview,
  ordinal,
  todayIst,
  unusedLeaveRule,
  withUnusedLeaveRule,
  type UnusedLeaveRule,
} from "@/lib/leave/leave-cycle-expiry";
import { ToggleRow } from "./leave-config-controls";

const CHOICES: Array<{ value: UnusedLeaveRule; title: string; description: string }> = [
  { value: "yearEnd", title: "Expires at year end", description: "Unused leave lapses when the leave year ends." },
  { value: "carryForward", title: "Carry forward to next year", description: "Keep unused leave, up to a limit." },
  { value: "monthEnd", title: "Expires at month end", description: "Unused leave lapses after each attendance cycle." },
];

export function LeaveExpiryEditor({
  leaveType,
  onChange,
  today = todayIst(),
}: {
  leaveType: LeaveTypeConfig;
  onChange: (rule: LeaveTypeConfig["carryForwardRule"]) => void;
  today?: string;
}) {
  const id = useId();
  const rule = leaveType.carryForwardRule;
  const selected = unusedLeaveRule(rule);
  // Special leave types have no attendance cycle or monthly credit.
  const isPeriodic = (leaveType.leaveTypeMode ?? "Periodic") === "Periodic";
  const choices = CHOICES.filter(
    (choice) => choice.value !== "monthEnd" || isPeriodic || selected === "monthEnd",
  );

  return (
    <div className="leave-setting-list">
      <fieldset className="leave-expiry-options" aria-label="Unused leave">
        {choices.map((choice) => (
          <label
            key={choice.value}
            className={`leave-choice-option ${selected === choice.value ? "selected" : ""}`}
          >
            <input
              type="radio"
              name={`${id}-unused-leave`}
              value={choice.value}
              checked={selected === choice.value}
              onChange={() => onChange(withUnusedLeaveRule(leaveType, choice.value))}
            />
            <span>
              {choice.title}
              <small>{choice.description}</small>
            </span>
          </label>
        ))}
      </fieldset>

      {selected === "carryForward" && (
        <>
          <label className="leave-field compact">
            <span>Maximum Carry Forward Days</span>
            <input
              type="number"
              min={0}
              max={365}
              value={rule.maxDays}
              onChange={(event) => onChange({ ...rule, maxDays: Number(event.target.value) })}
            />
          </label>
          <ToggleRow
            title="Expires at Year End"
            checked={rule.expiresAtYearEnd}
            onChange={(checked) => onChange({ ...rule, expiresAtYearEnd: checked })}
          />
        </>
      )}

      {selected === "monthEnd" && (
        <MonthEndSettings id={id} leaveType={leaveType} onChange={onChange} today={today} />
      )}
    </div>
  );
}

function MonthEndSettings({
  id,
  leaveType,
  onChange,
  today,
}: {
  id: string;
  leaveType: LeaveTypeConfig;
  onChange: (rule: LeaveTypeConfig["carryForwardRule"]) => void;
  today: string;
}) {
  const rule = leaveType.carryForwardRule;
  const { startDay, endDay } = leaveType.attendanceCycle;
  const { allowBackdated, maxBackdatedDays } = leaveType.applicationRules;
  const errors = leaveCycleExpiryErrors(leaveType);
  const credit = creditSummary(leaveType);

  return (
    <>
      <label className="leave-field compact">
        <span>Last Day to Apply and Approve</span>
        <input
          type="number"
          min={1}
          max={31}
          value={rule.cycleExpiry?.cutoffDay || ""}
          aria-invalid={errors.length > 0}
          aria-describedby={`${id}-expiry-errors`}
          onChange={(event) =>
            onChange({ ...rule, cycleExpiry: { isEnabled: true, cutoffDay: Number(event.target.value) } })
          }
        />
      </label>
      <dl className="leave-expiry-facts">
        <div>
          <dt>Attendance cycle</dt>
          <dd>{ordinal(startDay)} to {ordinal(endDay)}</dd>
          <small>Edit in section 2</small>
        </div>
        <div>
          <dt>Credit day</dt>
          <dd>{credit.day}, {credit.amount}</dd>
          <small>Edit in section 3</small>
        </div>
      </dl>
      <div id={`${id}-expiry-errors`} aria-live="polite">
        {errors.map((error) => (
          <p key={error} className="leave-expiry-error">{error[0].toUpperCase() + error.slice(1)}</p>
        ))}
      </div>
      {errors.length === 0 && (
        <>
          <CyclePreview leaveType={leaveType} creditAmount={credit.amount} today={today} />
          <BackdatedNote
            needed={backdatedDaysNeeded(leaveType)}
            allowed={allowBackdated ? maxBackdatedDays : 0}
          />
          {leaveType.approvalWorkflow.isApprovalRequired &&
            leaveType.approvalWorkflow.levels.some((level) => level.autoAction !== "None") && (
              <div className="leave-setup-note">
                Auto actions in section 8 are not used with this rule. Requests stay pending until a manager
                decides or the last day passes.
              </div>
            )}
        </>
      )}
    </>
  );
}

function CyclePreview({
  leaveType,
  creditAmount,
  today,
}: {
  leaveType: LeaveTypeConfig;
  creditAmount: string;
  today: string;
}) {
  const preview = leaveCyclePreview(leaveType, today);
  const rows = [
    [preview.cutoff, "Last day to apply for and approve leave in this cycle"],
    [preview.lapse, "Unused leave lapses, pending requests are rejected, and leave for the next cycle opens"],
    [preview.credit, `${creditAmount} credited for the next cycle`],
  ];
  return (
    <section className="leave-expiry-preview">
      <h3>Preview: {formatDay(preview.from)} to {formatDay(preview.to)}</h3>
      <dl>
        {rows.map(([date, text]) => (
          <div key={text}>
            <dt>{formatDay(date)}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function BackdatedNote({ needed, allowed }: { needed: number; allowed: number }) {
  if (allowed >= needed) return null;
  return (
    <div className="leave-setup-note">
      {allowed > 0
        ? `Backdated leave is limited to ${allowed} ${allowed === 1 ? "day" : "days"}.`
        : "Backdated leave is not allowed."}{" "}
      Allow at least {needed} days in section 6, so every date in the cycle can be applied for until the last day.
    </div>
  );
}
