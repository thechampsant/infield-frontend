import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActionButtons } from "@/components/project-admin/shared/action-buttons";
import { DataTable } from "@/components/project-admin/shared/data-table";
import { ApiError } from "@/lib/api/api-client";
import { projectUsersService } from "@/lib/api/project-users-service";
import type { ProjectUser } from "@/types/project-admin";
import { DeactivateUserModal } from "./deactivate-user-modal";
import { UserTable } from "./user-table";

const state = vi.hoisted(() => ({ values: [] as unknown[], cursor: 0, permissions: [] as string[] }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState(initial: unknown) {
    const slot = state.cursor++;
    if (!(slot in state.values)) state.values[slot] = initial;
    return [state.values[slot], (next: unknown) => {
      state.values[slot] = typeof next === "function" ? next(state.values[slot]) : next;
    }];
  },
}));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => ({ user: { permissions: state.permissions } }) }));
vi.mock("@/lib/api", () => ({ formatApiError: (_error: unknown, fallback: string) => fallback }));
vi.mock("@/lib/api/project-users-service", () => ({ projectUsersService: {
  delete: vi.fn(), getDeactivationImpact: vi.fn(), correctDateOfLeaving: vi.fn(),
} }));

type Element = ReactElement<{
  children?: ReactNode;
  rows?: ReactNode[];
  footer?: ReactNode;
  columns?: Parameters<typeof DataTable>[0]["columns"];
  type?: string;
  onEdit?: () => void;
  onBeforeDeactivate?: () => Promise<boolean>;
  onDateOfExitChange?: (date: string) => void;
  onConfirm?: () => void;
  impact?: Parameters<typeof DeactivateUserModal>[0]["impact"];
  onClick?: () => void;
  onChange?: (event: { target: { value: string } }) => void;
}>;

function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children), ...elements(element.props.rows), ...elements(element.props.footer)];
}

const employee: ProjectUser = {
  id: "SA001", backendId: "employee-id", name: "Sample Employee", email: "sample@example.test", mobile: "",
  designation: "Sales Advisor", role: "Employee", doj: "", doe: "", status: "active", udfs: {}, reporteeIds: [],
};

function render(projectId: string, user = employee) {
  state.cursor = 0;
  const tree = UserTable({
    users: [user], udfFields: [], updateStaticFields: [], loading: false, projectId,
    pagination: {} as Parameters<typeof UserTable>[0]["pagination"], searchValue: "", onSearchChange: vi.fn(),
    statusFilter: "all", onStatusFilterChange: vi.fn(), activeCount: 1, inactiveCount: 0,
    onOpenUDFConfig: vi.fn(), onRefresh: vi.fn(), onExport: vi.fn(),
  });
  const all = elements(tree);
  expect(all.some((node) => node.type === DataTable)).toBe(true);
  return all;
}

describe("User Master Date of Leaving", () => {
  beforeEach(() => {
    state.values = [];
    state.permissions = ["user:delete", "user:update"];
    vi.clearAllMocks();
    vi.mocked(projectUsersService.getDeactivationImpact).mockResolvedValue({ canDeactivate: true, code: null, message: null, approvalPendingTotal: 0 });
  });

  it("uses the standard User Master columns for an employee with an exit date", () => {
    const inactive = { ...employee, status: "inactive" as const, doe: "2026-12-16" };
    const table = render("6a0e125d609a56964e511dad", inactive).find((node) => node.type === DataTable);
    expect(table?.props.columns?.map((column) => column.key)).toEqual([
      "user", "loginId", "designation", "mobile", "status", "actions",
    ]);
  });

  it.each(["6a0e125d609a56964e511dad", "7123456789abcdef01234567"])("submits the deactivation date in project %s", async (project) => {
    const actions = render(project).find((node) => node.type === ActionButtons)!;
    await actions.props.onBeforeDeactivate?.();
    render(project).find((node) => node.type === DeactivateUserModal)!.props.onDateOfExitChange?.("2026-12-16");
    render(project).find((node) => node.type === DeactivateUserModal)!.props.onConfirm?.();
    expect(projectUsersService.delete).toHaveBeenCalledWith("employee-id", "2026-12-16");
  });

  it("sends an isolated date correction and requires update permission to open it", () => {
    const inactive = { ...employee, status: "inactive" as const, doe: "2026-12-16" };
    const project = "7123456789abcdef01234567";
    state.permissions = [];
    expect(render(project, inactive).find((node) => node.type === ActionButtons)?.props.onEdit).toBeUndefined();
    state.permissions = ["user:update"];
    render(project, inactive).find((node) => node.type === ActionButtons)!.props.onEdit?.();
    render(project, inactive).find((node) => node.type === "input" && node.props.type === "date")!.props.onChange?.({ target: { value: "2026-12-17" } });
    render(project, inactive).find((node) => node.type === "button" && node.props.children === "Save")!.props.onClick?.();
    expect(projectUsersService.correctDateOfLeaving).toHaveBeenCalledWith("employee-id", "2026-12-17");
    expect(projectUsersService.delete).not.toHaveBeenCalled();
  });

  it("shows the blocked claims dialog if a claim opens after the preview", async () => {
    const project = "7123456789abcdef01234567";
    const claim = { id: "claim-id", claimNumber: "CLM-24031", claimType: "Boarding", amount: 400, statusLabel: "Pending L2" };
    vi.mocked(projectUsersService.delete).mockRejectedValueOnce(new ApiError(
      409, "USER_HAS_OPEN_CLAIMS", undefined, "1 claim is still open.",
      { code: "USER_HAS_OPEN_CLAIMS", blockingClaims: [claim], validatedClaimsCount: 1 },
    ));

    await render(project).find((node) => node.type === ActionButtons)!.props.onBeforeDeactivate?.();
    render(project).find((node) => node.type === DeactivateUserModal)!.props.onConfirm?.();

    await vi.waitFor(() => {
      const dialog = render(project).find((node) => node.type === DeactivateUserModal);
      expect(dialog?.props.impact).toMatchObject({
        canDeactivate: false, blockingClaims: [claim], validatedClaimsCount: 1,
      });
    });
  });
});
