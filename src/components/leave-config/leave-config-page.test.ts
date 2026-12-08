import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { isLeaveConfigDirty } from "./leave-config-page";
import { LeavePolicyAutoApprovalEditor } from "./leave-policy-auto-approval-editor";
import { normalizeLeaveType, type LeavePolicy } from "@/lib/api/leave-config-service";

describe("policy-specific Leave retry limit dirty state", () => {
  const policies = [
    { name: "Field Policy", maximumResubmissionAttempts: 2 },
    { name: "Office Policy", maximumResubmissionAttempts: 4 },
  ] as LeavePolicy[];
  const saved = { projectId: "project", policies };

  it("enables saving only the edited policy and supports discard", () => {
    const edited = { ...saved, policies: policies.map((policy, index) => index === 0
      ? { ...policy, resubmissionAttemptsInput: "3" } : policy) };
    expect(isLeaveConfigDirty(edited, saved)).toBe(true);
    expect(edited.policies[1].maximumResubmissionAttempts).toBe(4);
    expect(isLeaveConfigDirty(saved, saved)).toBe(false);
  });

  it("keeps blank input and explicit zero as unsaved changes for validation/save", () => {
    for (const value of ["", "0"]) {
      expect(isLeaveConfigDirty({ ...saved, policies: [
        { ...policies[0], resubmissionAttemptsInput: value }, policies[1],
      ] }, saved)).toBe(true);
    }
  });
});

describe("policy monthly auto-approval editor", () => {
  const cl = normalizeLeaveType({
    _id: "cl", name: "Casual Leave", shortCode: "CL",
    approvalWorkflow: { isApprovalRequired: true, levels: [{ level: 1, approverRole: "manager" }] },
  });
  const pl = normalizeLeaveType({ _id: "pl", name: "Privilege Leave", shortCode: "PL" });
  const policy = {
    _id: "policy",
    name: "Field Policy",
    leaveTypes: [cl, pl],
  } as LeavePolicy;
  const render = (policy: LeavePolicy) => renderToStaticMarkup(createElement(LeavePolicyAutoApprovalEditor, {
    policy, busy: false, onSave: () => {}, onBypassAction: () => {},
  }));

  it("shows the explicit first-save transition and the available type toggles", () => {
    const html = render(policy);
    expect(html).toContain("Existing per-type rules apply until you save these settings.");
    expect(html).toContain("Monthly limit (days)");
    expect(html).toContain("Eligible Leave Types");
    expect(html).toContain("Casual Leave");
    expect(html).toContain("Privilege Leave");
    expect(html).toContain("Configure and save an approval workflow");
    expect(html).toContain("Download Template");
    expect(html).toContain('title="Save monthly auto-approval settings before uploading dates."');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>)[\s\S])*Upload Dates<\/button>/);
  });

  it("shows the saved shared dates and upload controls when reopened", () => {
    const html = render({
      ...policy,
      monthlyAutoApproval: {
        enabled: false, monthlyThresholdDays: 2, enabledLeaveTypeIds: ["cl"], bypassDates: ["2026-12-15"],
      },
    });
    expect(html).not.toContain("Existing per-type rules apply until you save these settings.");
    expect(html).toContain('value="2"');
    expect(html).toContain("Remove bypass date 2026-12-15");
    expect(html).toMatch(/<button(?![^>]*disabled=)[^>]*>(?:(?!<\/button>)[\s\S])*Upload Dates<\/button>/);
  });
});
