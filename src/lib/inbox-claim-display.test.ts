import { describe, expect, it } from "vitest";
import { claimDeactivationNotice, historyAction, historyActor, managerDeadline, movementLabel } from "./inbox-claim-display";

const row = {
  module: "claims", currentStatus: "Pending_Approval", currentLevel: 2,
  moduleData: { rulesLabel: "Rules: Approval levels · Orient" },
  slaDeadline: "2026-12-25T18:30:00.000Z",
};

describe("manager claim display", () => {
  it.each(["claims", "visit"])("shows the last permitted IST minute for %s", module => {
    expect(managerDeadline({ ...row, module })).toBe("25 Dec 2026, 23:59 IST");
  });

  it("leaves legacy, admin, unrelated and closed requests alone", () => {
    for (const patch of [{ moduleData: {} }, { routingReason: "with_pa" }, { module: "leave" },
      { currentStatus: "Approved" }, { slaDeadline: "invalid" }]) {
      expect(managerDeadline({ ...row, ...patch })).toBeUndefined();
    }
  });

  it("distinguishes a timeout from ordinary L2 routing", () => {
    expect(movementLabel({ ...row, workflowStatusLabel: "Moved to L2" })).toBe("Moved to L2");
    const moved = { ...row, approvalHistorySummary: [{ action: "MovedToNext" }] };
    expect(movementLabel(moved)).toBe("Moved to L2");
    expect(movementLabel({ ...moved, currentStatus: "Approved" })).toBeUndefined();
    expect(movementLabel(row, [{ action: "Approved" }])).toBeUndefined();
  });

  it("credits the system for automation even if the API returns the submitter", () => {
    expect(historyAction("MovedToNext")).toBe("Moved to L2");
    for (const action of ["MovedToNext", "AutoRejected", "AutoApproved"]) {
      expect(historyActor(action, "Sam")).toBe("System");
    }
    expect(historyActor("Approved", "Sam")).toBe("Sam");
  });

  it("shows the stored inactive chip and banner only while the expense claim is with L2", () => {
    const moved = { ...row, moduleData: {
      movedChipLabel: "L1 inactive",
      movedBanner: "L1 was deactivated on 14 Dec. The claim moved to you without an L1 decision.",
    } };
    expect(claimDeactivationNotice(moved)).toEqual({ chip: "L1 inactive", message: moved.moduleData.movedBanner });
    expect(claimDeactivationNotice({ ...moved, module: "visit" })).toBeUndefined();
    expect(claimDeactivationNotice({ ...moved, currentStatus: "Approved" })).toBeUndefined();
    expect(claimDeactivationNotice({ ...moved, moduleData: { ...moved.moduleData, pendingProjectAdminApproval: true } })).toBeUndefined();
  });
});
