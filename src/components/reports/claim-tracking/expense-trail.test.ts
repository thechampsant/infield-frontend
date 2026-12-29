import { describe, expect, it } from "vitest";
import type { ClaimTrackingDetails } from "@/lib/api/orient-claim-tracking-service";
import { expenseTrail } from "./expense-trail";

type Event = ClaimTrackingDetails["history"][number];
const event = (action: string, stage: string | null = null): Event => ({
  action, stage, actor: "Reviewer", timestamp: "2026-12-09T08:00:00Z", remarks: null,
});
const submitted = event("Submitted");
const first = event("Approved", "L1");
const second = event("Approved", "L2");
const finance = event("MovedToFinance");
const build = (status: string, history: Event[], other: Partial<ClaimTrackingDetails> = {}) =>
  expenseTrail({ status, history, ...other } as ClaimTrackingDetails);

describe("expense claim approval trail", () => {
  it.each(["L1", "L2"])("shows the pending %s reviewer only once", level => {
    const trail = build("Pending " + level, level === "L1" ? [submitted] : [submitted, first], { holder: "Manager (" + level + ")" });
    expect(trail.steps.at(-1)).toEqual({ title: "Waiting for " + level, note: "Manager · since 9 Dec", tone: "waiting" });
  });

  it("places an unmapped second level before Finance", () => {
    const trail = build("Pending Finance validation", [submitted, first, finance], { skippedLevels: [2] });
    expect(trail.steps.map(step => step.title)).toEqual([
      "Submitted", "Approved by L1", "L2 not mapped", "Reached V5 Finance", "Waiting for V5 Finance validation",
    ]);
    expect(trail.financeSince).toBe(finance.timestamp);
    expect(trail.path).toBe("One level not mapped");
  });

  it.each([
    ["Rejected", "Rejected", "Rejected by L2"],
    ["Auto-rejected", "AutoRejected", "Auto-rejected"],
    ["Withdrawn", "Withdrawn", "Withdrawn by employee"],
  ])("closes the timeline for %s", (status, action, title) => {
    const trail = build(status, [submitted, first, event(action, "L2")]);
    expect(trail.path).toBe("Closed before Finance");
    expect(trail.steps.at(-1)?.title).toBe(title);
  });

  it("uses the saved validation and settlement dates", () => {
    const trail = build("Settled", [submitted, first, second, finance], {
      validatedAt: "2026-12-10", payoutDate: "2026-12-11",
    });
    expect(trail.path).toBe("L1 and L2 approved");
    expect(trail.steps.slice(-2).map(step => step.note)).toEqual(["V5 Finance · 10 Dec", "Payout date 11 Dec 2026"]);
  });

  it("does not invent an approver for submissions without a workflow", () => {
    const trail = build("Submitted", [submitted], { approvalEnabled: false });
    expect(trail.path).toBe("No approval workflow");
    expect(trail.steps).toHaveLength(1);
  });
});
