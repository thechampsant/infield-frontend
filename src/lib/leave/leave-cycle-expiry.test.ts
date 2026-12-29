import { describe, expect, it } from "vitest";
import { normalizeLeaveType, type LeaveTypeConfig } from "@/lib/api/leave-config-service";
import {
  backdatedDaysNeeded,
  creditSummary,
  leaveCycleExpiryErrors,
  leaveCyclePreview,
  todayIst,
  unusedLeaveRule,
  withUnusedLeaveRule,
} from "./leave-cycle-expiry";

const leaveType = (overrides: Record<string, unknown> = {}): LeaveTypeConfig =>
  normalizeLeaveType({
    name: "Casual Leave",
    shortCode: "CL",
    entitlementType: "Monthly",
    totalLeavesPerYear: 24,
    attendanceCycle: { startDay: 23, endDay: 22 },
    creditRule: { type: "FixedDateOfMonth", fixedDate: 25 },
    carryForwardRule: { cycleExpiry: { isEnabled: true, cutoffDay: 24 } },
    ...overrides,
  });
const cutoff = (cutoffDay?: number) => ({ carryForwardRule: { cycleExpiry: { isEnabled: true, cutoffDay } } });

describe("unused leave rule", () => {
  it("reads stored rules without changing them", () => {
    for (const [rule, expected] of [
      [{ isAllowed: false, maxDays: 0, expiresAtYearEnd: true }, "yearEnd"],
      [{ isAllowed: false, maxDays: 0, expiresAtYearEnd: false }, "yearEnd"],
      [{ isAllowed: true, maxDays: 5, expiresAtYearEnd: false }, "carryForward"],
    ] as const) {
      const type = leaveType({ carryForwardRule: rule });
      expect(unusedLeaveRule(type.carryForwardRule)).toBe(expected);
      expect(withUnusedLeaveRule(type, expected)).toEqual(rule);
    }
  });

  it("turns off the other rules for month end, and defaults to the day before the credit", () => {
    const type = leaveType({ carryForwardRule: { isAllowed: true, maxDays: 5, expiresAtYearEnd: true } });
    expect(withUnusedLeaveRule(type, "monthEnd")).toEqual({
      isAllowed: false, maxDays: 5, expiresAtYearEnd: false, cycleExpiry: { isEnabled: true, cutoffDay: 24 },
    });
  });

  it("switches month end off explicitly, so the server does not keep it", () => {
    const type = leaveType();
    expect(withUnusedLeaveRule(type, "yearEnd")).toEqual({
      isAllowed: false, maxDays: 0, expiresAtYearEnd: true, cycleExpiry: { isEnabled: false, cutoffDay: 24 },
    });
    expect(withUnusedLeaveRule(type, "carryForward")).toMatchObject({ isAllowed: true, cycleExpiry: { isEnabled: false } });
  });

  it("never adds the month-end rule when moving between the existing choices", () => {
    const type = leaveType({ carryForwardRule: { isAllowed: false, maxDays: 3, expiresAtYearEnd: false } });
    expect(withUnusedLeaveRule(type, "carryForward")).toEqual({ isAllowed: true, maxDays: 3, expiresAtYearEnd: false });
  });
});

describe("month-end expiry checks", () => {
  it("accepts days from the cycle end to the day before the credit", () => {
    for (const day of [22, 23, 24]) expect(leaveCycleExpiryErrors(leaveType(cutoff(day)))).toEqual([]);
    for (const day of [21, 25]) expect(leaveCycleExpiryErrors(leaveType(cutoff(day))).join()).toContain("(22nd) and before the credit day (25th)");
    expect(leaveCycleExpiryErrors(leaveType({ carryForwardRule: {}, entitlementType: "Annual" }))).toEqual([]);
  });

  it.each([
    [{ entitlementType: "Annual" }, /Monthly in section 3/],
    [{ creditRule: { type: "LeaveYearStart" } }, /credits leave every month/],
    [{ creditRule: { type: "FixedDateOfMonth", fixedDate: 0 } }, /Fixed Credit Date/],
    [{ creditRule: { type: "FixedDateOfMonth", fixedDate: 32 } }, /Fixed Credit Date/],
    [{ creditRule: { type: "FixedDateOfMonth", fixedDate: 2.5 } }, /Fixed Credit Date/],
    [{ creditRule: { type: "FixedDateOfMonth", fixedDate: 22 } }, /before the credit day \(22nd\)/],
    [{ creditRule: { type: "FixedDateOfMonth", fixedDate: 22 }, ...cutoff(22) }, /before the credit day \(22nd\)/],
    [{ attendanceCycle: { startDay: 21, endDay: 22 } }, /start the day after it ends/],
    [{ applicationRules: { applicationClosingDate: { isEnabled: true, day: 24 } } }, /Application Closing Date/],
    [cutoff(undefined), /whole number/],
    [cutoff(0), /whole number/],
    [cutoff(24.5), /whole number/],
  ])("rejects %j", (overrides, expected) => {
    expect(leaveCycleExpiryErrors(leaveType(overrides)).join()).toMatch(expected);
  });
});

describe("month-end preview", () => {
  it("shows Safari's cycle across the year end", () => {
    const expected = { from: "2026-12-23", to: "2027-01-22", cutoff: "2027-01-24", lapse: "2027-01-25", credit: "2027-01-25" };
    expect(leaveCyclePreview(leaveType(), "2026-12-29")).toEqual(expected);
    expect(leaveCyclePreview(leaveType(), "2027-01-22")).toEqual(expected);
    expect(leaveCyclePreview(leaveType(), "2027-01-23").from).toBe("2027-01-23");
  });

  it("handles calendar months, a cut-off in the next month, and short months", () => {
    const calendar = { attendanceCycle: { startDay: 1, endDay: 31 }, creditRule: { type: "FixedDateOfMonth", fixedDate: 3 } };
    expect(leaveCycleExpiryErrors(leaveType({ ...calendar, ...cutoff(2) }))).toEqual([]);
    expect(leaveCyclePreview(leaveType({ ...calendar, ...cutoff(2) }), "2027-02-10")).toEqual({
      from: "2027-02-01", to: "2027-02-28", cutoff: "2027-03-02", lapse: "2027-03-03", credit: "2027-03-03",
    });
    const lateCredit = leaveType({ creditRule: { type: "FixedDateOfMonth", fixedDate: 30 } });
    expect(leaveCyclePreview(lateCredit, "2027-02-10").credit).toBe("2027-03-30");
  });

  it("works out the backdated days, credit amount, and IST day", () => {
    expect(backdatedDaysNeeded(leaveType())).toBe(32);
    expect(creditSummary(leaveType())).toEqual({ day: "25th", amount: "2 leaves" });
    expect(creditSummary(leaveType({ totalLeavesPerYear: 12 })).amount).toBe("1 leave");
    expect(todayIst(new Date("2026-12-31T18:30:00Z"))).toBe("2027-01-01");
  });
});
