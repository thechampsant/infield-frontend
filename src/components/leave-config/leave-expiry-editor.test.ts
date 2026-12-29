import { describe, expect, it, vi, afterEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { apiClient } from "@/lib/api/api-client";
import { leaveConfigService, normalizeLeaveType, type LeavePolicy } from "@/lib/api/leave-config-service";
import { LeaveExpiryEditor } from "./leave-expiry-editor";

const safari = {
  name: "Casual Leave", shortCode: "CL", entitlementType: "Monthly", totalLeavesPerYear: 24,
  attendanceCycle: { startDay: 23, endDay: 22 }, creditRule: { type: "FixedDateOfMonth", fixedDate: 25 },
  applicationRules: { allowBackdated: true, maxBackdatedDays: 7 },
  carryForwardRule: { cycleExpiry: { isEnabled: true, cutoffDay: 24, enabledOn: "2026-12-29" } },
};
const render = (raw: Record<string, unknown>) => renderToStaticMarkup(createElement(LeaveExpiryEditor, {
  leaveType: normalizeLeaveType(raw), onChange: () => {}, today: "2026-12-29",
}));

describe("leave expiry editor", () => {
  it("shows the dates and warns when the backdated limit is too short", () => {
    const html = render(safari);
    expect(html).toContain("23rd to 22nd");
    expect(html).toContain("25th, 2 leaves");
    expect(html).toContain("Preview: 23 Dec 2026 to 22 Jan 2027");
    expect(html).toContain("limited to 7 days. Allow at least 32 days");
    expect(render({ ...safari, applicationRules: { allowBackdated: true, maxBackdatedDays: 32 } })).not.toContain("Allow at least");
    expect(render({ ...safari, applicationRules: { allowBackdated: false, maxBackdatedDays: 40 } })).toContain("Backdated leave is not allowed.");
  });

  it("replaces the preview with the reason when settings do not fit", () => {
    const html = render({ ...safari, creditRule: { type: "FixedDateOfMonth", fixedDate: 24 } });
    expect(html).toContain("before the credit day (24th)");
    expect(html).not.toContain("Preview:");
  });

  it("does not hang when the credit date is cleared", () => {
    const html = render({ ...safari, creditRule: { type: "FixedDateOfMonth", fixedDate: 0 } });
    expect(html).toContain("Fixed Credit Date in section 3 must be");
    expect(html).not.toContain("Preview:");
  });

  it("keeps the carry-forward settings, and hides month end for special leave", () => {
    const html = render({ carryForwardRule: { isAllowed: true, maxDays: 5, expiresAtYearEnd: true } });
    expect(html).toContain("Maximum Carry Forward Days");
    expect(html).toContain("Expires at Year End");
    expect(html).toContain("Expires at month end");
    expect(render({ leaveTypeMode: "Maternity" })).not.toContain("Expires at month end");
  });
});

describe("saving leave expiry", () => {
  afterEach(() => vi.restoreAllMocks());
  const saved = async (raw: Record<string, unknown>) => {
    const put = vi.spyOn(apiClient, "put").mockResolvedValue({ config: { policies: [] } });
    await leaveConfigService.save("project", [{ name: "P", holidays: [], leaveTypes: [normalizeLeaveType(raw)] } as unknown as LeavePolicy]);
    return (put.mock.calls[0][1] as { policies: LeavePolicy[] }).policies[0].leaveTypes[0].carryForwardRule;
  };

  it("sends the rule without the server's own start date", async () => {
    expect((await saved(safari)).cycleExpiry).toEqual({ isEnabled: true, cutoffDay: 24 });
  });

  it("sends nothing new for leave types that never had the rule", async () => {
    expect(await saved({ carryForwardRule: { isAllowed: true, maxDays: 5, expiresAtYearEnd: true } }))
      .toEqual({ isAllowed: true, maxDays: 5, expiresAtYearEnd: true });
  });
});
