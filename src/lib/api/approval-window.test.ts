import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiClient } from "./api-client";
import { approvalWindowApi, approvalWindowSelection, formatApprovalCutoff, formatApprovalDate } from "./approval-window";
import { attendanceConfigService, DEFAULT_CONFIG_FORM } from "./attendance-config";
import { leaveConfigService, normalizeLeaveType } from "./leave-config-service";
import { canApprove, canReject, canSelectForBulk, type InboxItemWithMetadata } from "./inbox-service";

afterEach(() => vi.restoreAllMocks());

describe("monthly approval window", () => {
  it("previews without persisting and includes the selected window in each page's config save", async () => {
    const path = attendanceConfigService.approvalWindowPath("project", "attendance-config");
    const rule = { mode: "Monthly", submissionEndDay: 26, cutoffDay: 3 } as const;
    const input = { ...rule, submissionStartDay: null };
    const draft = { mode: "Monthly", endDay: "26", cutoffDay: "3" } as const;
    const response = {
      active: { ...rule, effectiveOn: "2026-12-14", effectiveAt: "2026-12-14T08:00:00.000Z" },
      activePeriod: { submissionFrom: "2026-11-27", submissionTo: "2026-12-26", cutoffDate: "2027-01-03" },
    };
    const preview = vi.spyOn(apiClient, "post").mockResolvedValue(response);
    const save = vi.spyOn(apiClient, "put").mockResolvedValue(response);

    await expect(approvalWindowApi.preview(path, input)).resolves.toEqual(response);
    expect(preview).toHaveBeenCalledWith("/api/v1/attendance-config/attendance-config/approval-window/preview", input);
    expect(save).not.toHaveBeenCalled();
    await attendanceConfigService.updateById("attendance-config", {
      ...DEFAULT_CONFIG_FORM, regularizationEnabled: true, regApprovalWindowDraft: draft,
      approvalLevels: [{ designationId: "days-role", designationName: "Days approver", autoAction: "AutoReject", autoActionDays: 2 }],
      regMonthlyApprovalHierarchy: ["monthly-role"],
    });
    expect(save).toHaveBeenCalledWith("/api/v1/attendance-config/attendance-config", expect.objectContaining({
      regularization: expect.objectContaining({
        approvalWindowSelection: input,
        approvalHierarchy: ["days-role"],
        monthlyApprovalHierarchy: ["monthly-role"],
      }),
    }));

    const leaveType = normalizeLeaveType({ name: "Casual Leave", approvalWorkflow: { approvalWindow: response } });
    leaveType.approvalWorkflow.approvalWindowDraft = draft;
    await leaveConfigService.save("project", [{
      name: "Field Leave",
      applicableDesignations: [],
      holidays: [],
      leaveTypes: [leaveType, normalizeLeaveType({ name: "Sick Leave" })],
      visibility: { showLeaveBalance: true, showTransactionHistory: true, showHolidayCalendar: true },
      approvalWindow: response,
    }]);
    expect(save).toHaveBeenCalledWith("/api/v1/leave-config/project", expect.objectContaining({
      policies: [expect.objectContaining({
        name: "Field Leave",
        leaveTypes: [
          expect.objectContaining({ approvalWorkflow: expect.objectContaining({ approvalWindowSelection: input }) }),
          expect.objectContaining({ approvalWorkflow: expect.objectContaining({ approvalWindowSelection: undefined }) }),
        ],
      })],
    }));
    const payload = save.mock.calls[1][1] as { policies: unknown[] };
    expect(payload.policies[0]).not.toHaveProperty("approvalWindowDraft");
    expect(payload.policies[0]).not.toHaveProperty("approvalWindowSelection");
    expect(payload.policies[0]).not.toHaveProperty("approvalWindow");
    expect(payload.policies[0]).not.toHaveProperty("leaveTypes.0.approvalWorkflow.approvalWindow");
    expect(formatApprovalDate(response.activePeriod.cutoffDate)).toBe("3 Jan 2027");
  });

  it("requires valid end and cutoff days and explicitly requests the calculated start", () => {
    const draft = { mode: "Monthly", endDay: "26", cutoffDay: "3" } as const;
    expect(approvalWindowSelection(draft)).toHaveProperty("submissionStartDay", null);
    expect(approvalWindowSelection({ ...draft, endDay: "" })).toBeUndefined();
    expect(approvalWindowSelection({ ...draft, cutoffDay: "29" })).toBeUndefined();
  });

  it("previews a monthly window before the parent configuration is created", () => {
    expect(attendanceConfigService.approvalWindowPath("project")).toBe("/api/v1/attendance-config/project/project/approval-window");
    expect(leaveConfigService.approvalWindowPath("project")).toBe("/api/v1/leave-config/project/approval-window");
    expect(leaveConfigService.approvalWindowPath("project", "policy", "type"))
      .toBe("/api/v1/leave-config/project/policies/policy/leave-types/type/approval-window");
  });

  it("defaults to Days on servers without the endpoint and surfaces permission errors", async () => {
    const get = vi.spyOn(apiClient, "get").mockRejectedValueOnce(new ApiError(404, "NOT_FOUND"));
    await expect(approvalWindowApi.get("/approval-window")).resolves.toEqual({
      settings: { active: { mode: "Days" } },
      supported: false,
    });
    get.mockRejectedValueOnce(new ApiError(403, "FORBIDDEN"));
    await expect(approvalWindowApi.get("/approval-window")).rejects.toMatchObject({ status: 403 });
  });

  it("respects the server's available actions and excludes monthly items at the exact cutoff", () => {
    const cutoffAt = "2026-11-26T18:30:00.000Z";
    const cutoff = Date.parse(cutoffAt);
    const item = {
      currentStatus: "Pending_Approval",
      monthlyApprovalCutoffAt: cutoffAt,
      availableActions: [{ actionKey: "approve", enabled: true }, { actionKey: "reject", enabled: false }],
    } as InboxItemWithMetadata;
    expect(formatApprovalCutoff(cutoffAt)).toBe("26 Nov 2026");
    expect(canApprove(item, cutoff - 1)).toBe(true);
    expect(canReject(item, cutoff - 1)).toBe(false);
    expect(canSelectForBulk(item, cutoff - 1)).toBe(true);
    expect(canApprove(item, cutoff)).toBe(false);
    expect(canSelectForBulk(item, cutoff)).toBe(false);
    const days = { ...item, monthlyApprovalCutoffAt: undefined, availableActions: [{ action: "approve" }] };
    expect(canApprove(days, cutoff)).toBe(true);
    expect(canSelectForBulk(days, cutoff)).toBe(true);
  });
});
