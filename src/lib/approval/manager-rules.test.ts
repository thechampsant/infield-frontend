import { projectUsersService } from "../api/project-users-service";
import { describe, it, expect, vi, afterEach } from "vitest";
import { disableAdmin, loadRules, newLevel, newRules, readLevel, validateRules } from "./manager-rules";
import { apiClient } from "../api/api-client";
import { claimsConfigService } from "../api/claims-config-service";
import { normalizeVisitConfig } from "../api/visit-config-service";
import { visitApprovalWorkflowForSave } from "@/components/visit-config/visit-config-page";
import { claimsApprovalPayload, sharedPayload, toEditorTemplate } from "@/components/claims-config/claims-config-page";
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
  it.each([0, 1])("reports the duplicated manager without an extra ordering error (%i)", index => {
    const levels = [newLevel(0), newLevel(1)];
    levels[1 - index].approverType = levels[index].approverType;
    expect(validateRules({ ...newRules(), levels })).toEqual([
      `Approval Levels: Two levels use Manager ${index + 1}.`,
    ]);
  });
  it("identifies each invalid level and the all-skipped rule separately", () => {
    const r = newRules();
    r.projectAdminEscalationEnabled = false;
    r.levels[0].name = " ";
    r.levels[0].timeLimitDays = 31;
    r.levels[0].missingApproverAction = "PROJECT_ADMIN";
    r.levels.push({ ...newLevel(1), timeoutAction: "PROJECT_ADMIN" });
    expect(validateRules(r)).toEqual([
      "Approval Levels: Level 1 has no name.",
      "Approval Levels: Level 1 needs 1 to 30 days.",
      "Approval Levels: Level 1 sends claims to the Project Admin, but Project Admin escalation is off.",
      "Approval Levels: L2 Manager sends claims to the Project Admin, but Project Admin escalation is off.",
      "Approval Levels: “Every level skipped” sends claims to the Project Admin, but Project Admin escalation is off.",
    ]);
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
  it("only defaults new configurations to shared rules and preserves disabled saved levels", async () => {
    const fresh = toEditorTemplate(null);
    expect(fresh.rules).toEqual(newRules());
    const rules = newRules();
    rules.levels[0].timeLimitDays = 18;
    const payload = sharedPayload(rules, false);
    vi.spyOn(apiClient, "get").mockResolvedValue([{ _id: "disabled", ...payload }, { _id: "existing" }]);
    const [disabled, existing] = await claimsConfigService.listAllConfigs("project");
    const editor = toEditorTemplate(disabled);
    expect(editor.approvalEnabled).toBe(false);
    expect(editor.savedRules).toBe(true);
    expect(sharedPayload(editor.rules, editor.approvalEnabled)).toEqual(payload);
    expect(toEditorTemplate(existing).rules).toBeUndefined();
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
    const editor = toEditorTemplate(saved);
    expect(sharedPayload(editor.rules)).toEqual({});
    expect(editor.claimTypes[0].approvalWorkflow?.levels[0].designationId).toBe("a");
    expect(saved.claimTypes[0].approvalWorkflow?.levels[0]).toMatchObject({
      designationId: "a",
      autoActionDays: 8,
    });
  });
  it("opens Claims configurations with incomplete legacy manager levels and validates their repair", async () => {
    const levels = [
      { order: 1, name: "L1", approverType: "DIRECT_MANAGER", timeLimitDays: 10 },
      { order: 2, name: "L2", approverType: "MANAGER_2", timeLimitDays: 10, timeoutAction: "AUTO_APPROVE" },
    ];
    const approvalWorkflow = { isEnabled: true, levels };
    vi.spyOn(apiClient, "get").mockResolvedValue([
      { _id: "healthy" },
      { _id: "legacy", approvalWorkflow, claimTypes: [{ _id: "travel", approvalWorkflow }] },
    ]);

    const [healthy, legacy] = await claimsConfigService.listAllConfigs("project");
    expect(healthy.id).toBe("healthy");
    const rules = toEditorTemplate(legacy).rules!;
    expect(rules.levels).toMatchObject([
      { name: "L1", approverType: "MANAGER_1", timeLimitDays: 10, timeoutAction: undefined },
      { name: "L2", approverType: "MANAGER_2", timeLimitDays: 10, timeoutAction: "AUTO_APPROVE" },
    ]);
    expect(validateRules(rules)).toEqual([
      "Approval Levels: Level 1 needs all applicable rules.",
      "Approval Levels: Level 2 needs all applicable rules.",
    ]);
    rules.levels = rules.levels.map((level, index) => ({ ...newLevel(index), ...level,
      timeoutAction: level.timeoutAction ?? "AUTO_REJECT",
      missingApproverAction: "SKIP",
      deactivatedApproverAction: "MOVE_TO_NEXT",
    }));
    expect(validateRules(rules)).toEqual([]);
    expect(sharedPayload(rules).approvalWorkflow?.levels).toMatchObject([
      { approverType: "MANAGER_1", timeoutAction: "AUTO_REJECT" },
      { approverType: "MANAGER_2", timeoutAction: "AUTO_APPROVE" },
    ]);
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
  it("reads independent Reportee Map slots and excludes inactive, self and duplicate managers", async () => {
    const employee = (id: string, manager2Id?: string) => ({
      _id: id, employeeId: id, firstName: id, designation: { _id: "staff", name: "Staff" }, manager2Id,
    });
    vi.spyOn(apiClient, "get").mockResolvedValue([
      employee("both", "B"), employee("only2", "B"), employee("only1"), employee("neither"),
      employee("self", "self"), employee("duplicate", "A"), employee("inactive", "C"),
      { _id: "A", firstName: "A", reportees: ["both", "only1", "duplicate"].map(userId => ({ userId })) },
      { _id: "B", firstName: "B", reportees: [{ userId: "A" }] },
      { _id: "C", firstName: "C", isActive: false },
    ]);
    const users = await projectUsersService.listAllByProject("project");
    expect(users[0].udfs).not.toHaveProperty("manager2Id");
    expect(coverage(users, ["staff"], "Travel").map(row => row.slice(4))).toEqual([
      ["A", "B", "Both mapped"], ["", "B", "L2 only"], ["A", "", "L1 only"],
      ["", "", "Neither"], ["", "", "Neither"], ["A", "", "L1 only"], ["", "", "Neither"],
    ]);
  });
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ManagerEditor } from "@/components/approval/manager-editor";

describe("manager editor", () => {
  it.each([false, true])("shows escalation before setup and after saving, visit = %s", visit => {
    const render = (value?: ReturnType<typeof newRules>) => renderToStaticMarkup(
      createElement(ManagerEditor, { visit, value, legacy: true, types: ["Travel"], onEscalationOff: vi.fn(), onChange: () => {} }),
    );
    const initial = render();
    expect(initial.match(/role="switch"/g)).toHaveLength(1);
    expect(initial).toContain('aria-checked="true"');
    expect(initial).toContain("Saving will replace the existing approval workflow");
    expect(initial).toContain("Every manager level skipped → Block submission");
    expect(initial).toContain("Cancel");
    const off = disableAdmin(newRules()).next;
    off.blockMessage = "Contact HR";
    const saved = loadRules(sharedPayload(off), off.levels);
    expect(render(saved)).toContain('aria-checked="false"');
    expect(render(saved)).toContain("Contact HR");
    expect(render({ ...off, projectAdminEscalationEnabled: true })).toContain('aria-checked="true"');
  });

  it("renders two rows, a block message and the fallback only where needed", () => {
    const value = disableAdmin(newRules()).next;
    value.levels.push({ ...newLevel(1), approverSource: "APPROVER_MAPPING" });
    value.levels[0].timeoutAction = "MOVE_TO_NEXT";
    value.levels[0].noNextLevelAction = "AUTO_REJECT";
    const html = renderToStaticMarkup(
      createElement(ManagerEditor, { value, types: ["Travel", "Meals"], onEscalationOff: vi.fn(), onChange: () => {}, locked: true }),
    );
    expect(html).toContain("Travel, Meals");
    expect(html).toContain("Submitted claims keep their original rules.");
    expect(html).toContain("With no L1, the claim goes straight to a mapped L2.");
    expect(html).toContain("If neither manager is mapped, the employee cannot submit.");
    expect(html).toContain("No approver is mapped at any manager level");
    expect(html).toContain("Approval levels · all claim types");
    expect(html).toContain("moves to the next level");
    expect(html).toContain("auto-rejects");
    expect(html).toContain('aria-pressed="true">Both');
    expect(html.indexOf("Approval levels · all claim types")).toBeLessThan(html.indexOf("Project Admin Escalation"));
    expect(html).toContain("Message when submission is blocked");
    expect(html.match(/aria-label="No next manager for this employee"/g)).toHaveLength(1);
    expect(html).not.toContain("Add manager level");
    expect(html).not.toContain("Discard shared rules");
    expect(html).toMatch(/<option[^>]+value="V5_FINANCE"[^>]*disabled/);
    expect(html).toMatch(/<option[^>]+value="PROJECT_ADMIN"[^>]*disabled/);
  });
  it.each(["NOT_ALLOWED", "UNTIL_FIRST_ACTION", "UNTIL_FINAL_MANAGER_APPROVAL", "UNTIL_FINANCE_VALIDATION"] as const)(
    "saves and reloads %s for templates and direct configurations",
    async withdrawalPolicy => {
      const editor = { ...toEditorTemplate(null), withdrawPolicy: withdrawalPolicy };
      const body = { ...claimsApprovalPayload(editor), payoutTrackingEnabled: true, payoutFinanceDesignationId: "finance", payoutAllowRejectValidated: false };
      const post = vi.spyOn(apiClient, "post").mockResolvedValue({ ...body, _id: "saved" });
      const patch = vi.spyOn(apiClient, "patch").mockResolvedValue({ ...body, _id: "template" });
      await claimsConfigService.createTemplate({ ...body, projectId: "p", templateName: "Travel", applicableDesignations: ["d"] });
      await claimsConfigService.updateTemplate("p", "template", body);
      const direct = await claimsConfigService.createDirectConfig({ ...body, projectId: "p", designationId: "d", isModuleEnabled: true });
      expect(direct.withdrawalPolicy).toBe(withdrawalPolicy);
      expect(direct.payoutAllowRejectValidated).toBe(false);
      for (const [, payload] of [...post.mock.calls, ...patch.mock.calls]) {
        expect(payload).toMatchObject({ withdrawalPolicy, payoutAllowRejectValidated: false });
        expect(payload).not.toHaveProperty("withdrawPolicy");
      }
      vi.spyOn(apiClient, "get").mockResolvedValue([
        { _id: "template", isTemplate: true, ...body },
        { _id: "direct", isTemplate: false, designationId: "d", ...body },
        { _id: "legacy" },
      ]);
      const [template, config, legacy] = (await claimsConfigService.listAllConfigs("p")).map(toEditorTemplate);
      for (const saved of [template, config]) {
        expect(saved).toMatchObject({ payoutTrackingEnabled: true, payoutFinanceDesignationId: "finance", payoutAllowRejectValidated: false });
      }
      expect(template.withdrawPolicy).toBe(withdrawalPolicy);
      expect(config.withdrawPolicy).toBe(withdrawalPolicy);
      expect(legacy.withdrawPolicy).toBe("NOT_ALLOWED");
      expect(legacy.payoutAllowRejectValidated).toBe(false);
      expect(claimsApprovalPayload({ ...legacy, withdrawPolicy: withdrawalPolicy })).toEqual({ withdrawalPolicy });
    },
  );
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
