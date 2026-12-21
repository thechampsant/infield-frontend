import { describe, it, expect, vi, afterEach } from "vitest";
import { disableAdmin, loadRules, newLevel, newRules, readLevel, validateRules } from "./manager-rules";
import { apiClient } from "../api/api-client";
import { claimsConfigService } from "../api/claims-config-service";
import { normalizeVisitConfig } from "../api/visit-config-service";
import { visitApprovalWorkflowForSave } from "@/components/visit-config/visit-config-page";
import { sharedPayload } from "@/components/claims-config/claims-config-page";
import { emptyRejectionReasons } from "./rejection-reasons";
import { coverage } from "@/components/approval/manager-coverage";
afterEach(() => vi.restoreAllMocks());
describe("shared manager rules", () => {
  it("resets only admin actions without changing the draft", () => {
    const r = newRules();
    r.levels = [
      {
        ...newLevel(0),
        timeoutAction: "MOVE_TO_NEXT",
        noNextLevelAction: "PROJECT_ADMIN",
        deactivatedApproverAction: "PROJECT_ADMIN",
        missingApproverAction: "PROJECT_ADMIN",
      },
      { ...newLevel(1), timeoutAction: "PROJECT_ADMIN" },
    ];
    const { next, changes } = disableAdmin(r);
    expect(changes).toHaveLength(5);
    expect(r.levels[0].noNextLevelAction).toBe("PROJECT_ADMIN");
    expect(validateRules(next)).toHaveLength(1);
    expect(validateRules({ ...next, blockMessage: "Contact admin" })).toEqual([]);
    expect(validateRules({ ...r, projectAdminEscalationEnabled: false })).not.toHaveLength(0);
  });
  it.each([0, -1, 31, 1.2, NaN])("rejects invalid calendar days %s", (timeLimitDays) => {
    const r = newRules();
    r.levels[0].timeLimitDays = timeLimitDays;
    expect(validateRules(r)).toHaveLength(1);
  });
  it("enforces ordered, distinct names, timeout fallback and Finance availability", () => {
    const r = newRules();
    r.levels = [{ ...newLevel(0), timeoutAction: "MOVE_TO_NEXT" }, newLevel(0)];
    r.allLevelsSkippedAction = "V5_FINANCE";
    expect(validateRules(r)).toHaveLength(4);
    expect(validateRules({ ...newRules(), levels: [] })).toHaveLength(1);
  });
  it("round trips a template with two levels through the API", async () => {
    const r = disableAdmin(newRules()).next;
    r.blockMessage = "Contact admin";
    r.levels.push({ ...newLevel(1), timeLimitDays: 30 });
    const payload = sharedPayload(r);
    vi.spyOn(apiClient, "get").mockResolvedValue([{ _id: "template", ...payload }]);
    const [saved] = await claimsConfigService.listAllConfigs("project");
    expect(
      loadRules(
        saved,
        saved.approvalWorkflow!.levels.map((l) => readLevel({ ...l })!),
      ),
    ).toEqual(r);
    expect(sharedPayload()).toEqual({});
  });
  it("keeps legacy designation workflows per type", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue([
      {
        _id: "template",
        claimTypes: [
          {
            _id: "type",
            approvalWorkflow: {
              isEnabled: true,
              levels: [{ order: 1, designationId: "a", autoAction: "AutoReject", autoActionDays: 8 }],
            },
          },
        ],
      },
    ]);
    const [saved] = await claimsConfigService.listAllConfigs("project");
    expect(saved.approvalWorkflow).toBeUndefined();
    expect(saved.claimTypes[0].approvalWorkflow?.levels[0]).toMatchObject({
      designationId: "a",
      autoActionDays: 8,
    });
  });
  it("maps Visit label and level without sending Claims keys", () => {
    const rules = newRules();
    const workflow = visitApprovalWorkflowForSave({
      rules,
      approvalLevels: [],
      reimbursementEnabled: true,
      approvalWorkflowEnabled: true,
      notifyApproverOnRoute: true,
      maximumResubmissionAttempts: "2",
      rejectionReasons: emptyRejectionReasons(),
    });
    expect(workflow.levels[0]).not.toHaveProperty("name");
    const saved = normalizeVisitConfig(
      { approvalWorkflow: workflow },
      { projectId: "p", designationId: "d" },
    );
    expect(saved.approvalWorkflow.levels[0]).toMatchObject({
      label: "L1 Manager",
      level: 1,
      approverType: "MANAGER_1",
      timeLimitDays: 10,
    });
  });
  it("excludes a circular L2 from the hierarchy estimate", () => {
    const users = ["A", "B", "C"].map((id) => ({
      id,
      backendId: id,
      name: id,
      status: "active" as const,
      designation: "Test",
      designationId: id,
    }));
    const edges = new Map([
      ["A", ["B"]],
      ["B", ["A"]],
    ]);
    expect(coverage(users, ["A"], edges, "test")[0][6]).toBe("L1 only");
    edges.set("B", ["C"]);
    expect(coverage(users, ["A"], edges, "test")[0][6]).toBe("Both mapped");
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ManagerEditor } from "@/components/approval/manager-editor";

describe("manager editor", () => {
  it("renders two rows, a block message and the fallback only where needed", () => {
    const value = disableAdmin(newRules()).next;
    value.levels.push(newLevel(1));
    value.levels[0].timeoutAction = "MOVE_TO_NEXT";
    value.levels[0].noNextLevelAction = "AUTO_REJECT";
    const html = renderToStaticMarkup(
      createElement(ManagerEditor, { value, types: ["Travel", "Meals"], onChange: () => {}, locked: true }),
    );
    expect(html).toContain("Travel · Meals");
    expect(html).toContain("Message when submission is blocked");
    expect(html.match(/No next manager for this employee/g)).toHaveLength(1);
    expect(html).not.toContain("Add manager level");
    expect(html).not.toContain("Discard shared rules");
    expect(html).toMatch(/<option[^>]+value="V5_FINANCE"[^>]*disabled/);
    expect(html).toMatch(/<option[^>]+value="PROJECT_ADMIN"[^>]*disabled/);
  });
  it("does not send a manager workflow to legacy configuration saves", async () => {
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({});
    const patch = vi.spyOn(apiClient, "patch").mockResolvedValue({});
    const scope = { projectId: "p", designationId: "d", isModuleEnabled: true };
    await claimsConfigService.saveConfig({ ...scope, ...sharedPayload() });
    expect(post.mock.calls[0][1]).toEqual(scope);
    const r = disableAdmin(newRules()).next;
    r.blockMessage = "Unmapped";
    const body = sharedPayload(r);
    await claimsConfigService.createTemplate({
      projectId: "p",
      templateName: "Test",
      applicableDesignations: ["d"],
      ...body,
    });
    await claimsConfigService.updateTemplate("p", "t", body);
    expect(post.mock.calls[1][1]).toMatchObject(body);
    expect(patch.mock.calls[0][1]).toEqual(body);
  });
});
