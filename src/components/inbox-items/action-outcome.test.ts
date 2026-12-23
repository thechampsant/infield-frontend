import { describe, expect, it } from "vitest";
import { bulkOutcome, isAlreadyHandled } from "./action-outcome";

describe("what the inbox says after an action", () => {
  it("knows when someone else got there first", () => {
    expect(isAlreadyHandled("Item is not in Pending_Approval status (current: Approved)")).toBe(true);
    expect(isAlreadyHandled("Remarks are required")).toBe(false);
  });

  it("never reports a bulk action as done when some of it failed", () => {
    expect(bulkOutcome({ succeeded: ["a", "b"], failed: [] }, "approved")).toBeNull();
    expect(bulkOutcome({ succeeded: ["a"], failed: ["b"] }, "approved")).toBe("1 approved, 1 not approved.");
    expect(bulkOutcome({ succeeded: ["a"], failed: [] }, "rejected", 2)).toBe("1 rejected, 2 not rejected.");
  });
});
