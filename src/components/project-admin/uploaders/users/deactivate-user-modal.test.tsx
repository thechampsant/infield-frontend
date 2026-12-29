import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { DeactivateUserModal } from "./deactivate-user-modal";

vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => [initial, vi.fn()],
}));

function rawTextOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(rawTextOf).join("");
  if (typeof node === "object" && "props" in node) {
    const el = node as ReactElement<{ children?: ReactNode; footer?: ReactNode; title?: string }>;
    return [el.props.title, rawTextOf(el.props.children), rawTextOf(el.props.footer)].filter(Boolean).join(" ");
  }
  return "";
}

const textOf = (node: ReactNode) => rawTextOf(node).replace(/\s+/g, " ").trim();

describe("DeactivateUserModal", () => {
  it("renders exit-blocked dialog with open claims and validated payout note", () => {
    const tree = DeactivateUserModal({
      open: true,
      loading: false,
      userName: "Ravi Kumar",
      impact: {
        canDeactivate: false,
        code: "USER_HAS_OPEN_CLAIMS",
        message: null,
        approvalPendingTotal: 0,
        blockingClaims: [
          {
            id: "1",
            claimNumber: "CLM-24004",
            claimType: "Travel – Outstation",
            amount: 1850,
            statusLabel: "Pending Finance validation",
            statusTone: "blue",
          },
        ],
        validatedClaimsCount: 1,
      },
      dateOfExit: "",
      onDateOfExitChange: vi.fn(),
      claimsHref: "/claims",
      onCancel: vi.fn(),
      onConfirm: vi.fn(),
    });
    const text = textOf(tree);
    expect(text).toContain("Can't deactivate Ravi Kumar");
    expect(text).toContain("1 claim is still with an approver, the Project Admin or V5 Finance.");
    expect(text).toContain("CLM-24004");
    expect(text).toContain("Pending Finance validation");
    expect(text).toContain("1 validated claim waiting for payout doesn't block deactivation.");
    expect(text).toContain("View claims");
  });

  it("renders approver dialog with grouped waiting claims and L1/L2 mapping warning", () => {
    const tree = DeactivateUserModal({
      open: true,
      loading: false,
      userName: "Vikram Sharma",
      impact: {
        canDeactivate: true,
        code: null,
        message: "3 claims are waiting with Vikram.",
        approvalPendingTotal: 3,
        firstName: "Vikram",
        fullName: "Vikram Sharma",
        waitingClaims: {
          total: 3,
          groups: [
            {
              destination: "next_level",
              label: "to their L2",
              statusLabel: "Pending L2",
              statusTone: "yellow",
              count: 3,
              claims: [
                { id: "1", claimNumber: "CLM-24031", level: 1, levelLabel: "L1" },
                { id: "2", claimNumber: "CLM-24033", level: 1, levelLabel: "L1" },
                { id: "3", claimNumber: "CLM-24029", level: 1, levelLabel: "L1" },
              ],
            },
          ],
        },
        removedFromMapping: { l1Count: 5, l2Count: 0 },
      },
      dateOfExit: "",
      onDateOfExitChange: vi.fn(),
      onCancel: vi.fn(),
      onConfirm: vi.fn(),
    });
    const text = textOf(tree);
    expect(text).toContain("Deactivate Vikram Sharma?");
    expect(text).toContain("3 claims are waiting");
    expect(text).toContain("to their L2");
    expect(text).toContain("CLM-24031 (L1), CLM-24033 (L1), CLM-24029 (L1)");
    expect(text).toContain("Pending L2");
    expect(text).toContain("Vikram Sharma is also removed as L1 for 5 employees.");
  });
});
