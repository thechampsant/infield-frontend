import type { LeaveTypeConfig } from "@/lib/api/leave-config-service";

export type UnusedLeaveRule = "yearEnd" | "carryForward" | "monthEnd";

type CarryForwardRule = LeaveTypeConfig["carryForwardRule"];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function isDay(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) >= 1 && Number(value) <= 31;
}

/** Day of month on which leave is credited, or undefined when it is credited once a year. */
function creditDayOf(leaveType: LeaveTypeConfig): number | undefined {
  const { type, fixedDate } = leaveType.creditRule;
  if (type === "FixedDateOfMonth") return fixedDate;
  return type === "AttendanceCycleStart" ? leaveType.attendanceCycle.startDay : undefined;
}

/** Days counted from the cycle end, so the 24th and 25th compare correctly after a 22nd. */
function daysAfterCycleEnd(leaveType: LeaveTypeConfig, day: number): number {
  return (day - leaveType.attendanceCycle.endDay + 31) % 31;
}

export function unusedLeaveRule(rule: CarryForwardRule): UnusedLeaveRule {
  if (rule.cycleExpiry?.isEnabled) return "monthEnd";
  return rule.isAllowed ? "carryForward" : "yearEnd";
}

export function withUnusedLeaveRule(leaveType: LeaveTypeConfig, choice: UnusedLeaveRule): CarryForwardRule {
  const rule = leaveType.carryForwardRule;
  if (choice === unusedLeaveRule(rule)) return rule;
  if (choice === "monthEnd") {
    return {
      ...rule,
      isAllowed: false,
      expiresAtYearEnd: false,
      cycleExpiry: { isEnabled: true, cutoffDay: rule.cycleExpiry?.cutoffDay ?? defaultCutoffDay(leaveType) },
    };
  }
  return {
    ...rule,
    isAllowed: choice === "carryForward",
    // Turning month-end expiry off restores the default for new leave types.
    ...(rule.cycleExpiry?.isEnabled && {
      expiresAtYearEnd: true,
      cycleExpiry: { ...rule.cycleExpiry, isEnabled: false },
    }),
  };
}

/** The day before the credit, which is the latest cut-off the server accepts. */
function defaultCutoffDay(leaveType: LeaveTypeConfig): number {
  const creditDay = creditDayOf(leaveType);
  if (creditDay === undefined) return leaveType.attendanceCycle.endDay;
  return creditDay === 1 ? 31 : creditDay - 1;
}

/** Same rules as the server, worded for the settings screen. */
export function leaveCycleExpiryErrors(leaveType: LeaveTypeConfig): string[] {
  const rule = leaveType.carryForwardRule;
  if (!rule.cycleExpiry?.isEnabled) return [];
  const errors: string[] = [];
  const { startDay, endDay } = leaveType.attendanceCycle;
  const { cutoffDay } = rule.cycleExpiry;
  const creditDay = creditDayOf(leaveType);
  const cycleIsValid = isDay(startDay) && isDay(endDay) && startDay === (endDay === 31 ? 1 : endDay + 1);
  if (leaveType.entitlementType !== "Monthly") {
    errors.push("expiry at month end needs Entitlement Type set to Monthly in section 3.");
  }
  if (creditDay === undefined) {
    errors.push("expiry at month end needs a Credit Rule that credits leave every month in section 3.");
  } else if (!isDay(creditDay)) {
    errors.push("Fixed Credit Date in section 3 must be a whole number from 1 to 31.");
  }
  if (!cycleIsValid) {
    errors.push("the attendance cycle in section 2 must start the day after it ends.");
  }
  if (leaveType.applicationRules.applicationClosingDate.isEnabled) {
    errors.push("turn off Application Closing Date in section 6. The last day to apply and approve replaces it.");
  }
  if (!isDay(cutoffDay)) {
    errors.push("last day to apply and approve must be a whole number from 1 to 31.");
  } else if (
    cycleIsValid &&
    isDay(creditDay) &&
    daysAfterCycleEnd(leaveType, creditDay) <= daysAfterCycleEnd(leaveType, cutoffDay)
  ) {
    errors.push(
      `last day to apply and approve must be on or after the cycle ends (${ordinal(endDay)}) and before the credit day (${ordinal(creditDay)}).`,
    );
  }
  return errors;
}

/** Backdated days needed to apply for the first day of a cycle on the last day allowed. */
export function backdatedDaysNeeded(leaveType: LeaveTypeConfig): number {
  return 30 + daysAfterCycleEnd(leaveType, leaveType.carryForwardRule.cycleExpiry?.cutoffDay ?? 0);
}

export interface LeaveCyclePreview {
  from: string;
  to: string;
  cutoff: string;
  lapse: string;
  credit: string;
}

/** Dates of the cycle that contains `today` (YYYY-MM-DD). Only call when there are no errors. */
export function leaveCyclePreview(leaveType: LeaveTypeConfig, today: string): LeaveCyclePreview {
  const { endDay } = leaveType.attendanceCycle;
  const cutoffDay = leaveType.carryForwardRule.cycleExpiry?.cutoffDay ?? endDay;
  const creditDay = creditDayOf(leaveType) ?? endDay;
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  const endMonth = today > dayInMonth(year, month, endDay) ? month + 1 : month;
  const cutoffMonth = cutoffDay < endDay ? endMonth + 1 : endMonth;
  const cutoff = dayInMonth(year, cutoffMonth, cutoffDay);
  // Leave is credited only in months that have the credit day.
  let creditMonth = cutoffMonth;
  let credit = dayInMonth(year, creditMonth, creditDay);
  while (credit <= cutoff || Number(credit.slice(8)) !== creditDay) {
    creditMonth += 1;
    credit = dayInMonth(year, creditMonth, creditDay);
  }
  return {
    from: addDays(dayInMonth(year, endMonth - 1, endDay), 1),
    to: dayInMonth(year, endMonth, endDay),
    cutoff,
    lapse: addDays(cutoff, 1),
    credit,
  };
}

function dayInMonth(year: number, month: number, day: number): string {
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

export function formatDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function ordinal(day: number): string {
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `${day}${suffix}`;
}

export function creditSummary(leaveType: LeaveTypeConfig): { day: string; amount: string } {
  const creditDay = creditDayOf(leaveType);
  const amount = Math.round((leaveType.totalLeavesPerYear / 12 + Number.EPSILON) * 100) / 100;
  return {
    day: isDay(creditDay) ? ordinal(creditDay) : "Once a year",
    amount: `${amount} ${amount === 1 ? "leave" : "leaves"}`,
  };
}

export function todayIst(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
