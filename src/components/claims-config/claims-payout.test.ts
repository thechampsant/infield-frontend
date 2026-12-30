import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api/api-client";
import { claimsConfigService, type ClaimsTemplateDocument } from "@/lib/api/claims-config-service";
import { normalizeVisitConfig } from "@/lib/api/visit-config-service";
import { newLevel, newRules } from "@/lib/approval/manager-rules";
import { getApprovalFlowSummary, payoutChanges, payoutErrors, toEditorTemplate, validateTemplate } from "./claims-config-page";
import { visitClaimRows } from "./visit-claim-summary";

const names = new Map([["sales", "Sales"], ["finance", "Accounts"]]);
const saved = {
  id: "a", projectId: "project", templateName: "Sales", isTemplate: true,
  applicableDesignations: ["sales"], isModuleEnabled: true, claimTypes: [],
} satisfies ClaimsTemplateDocument;
const editor = {
  ...toEditorTemplate(null), payoutTrackingEnabled: true, payoutFinanceDesignationId: "finance",
};

afterEach(() => vi.restoreAllMocks());

describe("Claims payout settings", () => {
  it("appends Finance to the normal route independently of the missing manager rule", () => {
    const rules = newRules();
    rules.levels.push(newLevel(1));
    expect(getApprovalFlowSummary(rules, undefined, "Accounts")).toBe("L1 → L2 → V5 Finance");
    expect(getApprovalFlowSummary(rules, undefined)).toBe("L1 → L2");
  });

  it("warns without blocking ordinary overlaps and blocks conflicts in either direction", () => {
    expect(payoutErrors(editor, ["sales"], [saved], names)).toEqual([]);
    expect(payoutErrors(editor, ["finance"], [], names)[0]).toContain("Accounts");
    expect(payoutErrors(editor, [], [{ ...saved, designationId: "finance" }], names)[0]).toContain("Sales");
    expect(payoutErrors(toEditorTemplate(null), ["finance"], [
      { ...saved, payoutTrackingEnabled: true, payoutFinanceDesignationId: "finance" },
    ], names)[0]).toContain("Accounts");
  });

  it("blocks missing Finance and disabled approval before saving", () => {
    expect(payoutErrors({ ...editor, payoutFinanceDesignationId: "", approvalEnabled: false }, [], [], names)).toHaveLength(2);
    expect(payoutErrors({ ...editor, rules: undefined }, [], [], names)[0]).toContain("approval on");
  });

  it("retains an explicit false when the only change is reject after validation", async () => {
    const changed = payoutChanges(editor, { ...editor, payoutAllowRejectValidated: true });
    expect(changed).toEqual({
      payoutAllowRejectValidated: false, payoutTrackingEnabled: true, payoutFinanceDesignationId: "finance",
    });
    expect(payoutChanges(editor, editor)).toEqual({});
    const patch = vi.spyOn(apiClient, "patch").mockResolvedValue({ ...saved, ...changed });
    const result = await claimsConfigService.updateTemplate("project", "a", changed);
    expect(patch).toHaveBeenCalledWith("/api/v1/claims-config/templates/a", changed);
    expect(toEditorTemplate(result).payoutAllowRejectValidated).toBe(false);
    vi.spyOn(apiClient, "get").mockResolvedValue([{ ...saved, payoutAllowRejectValidated: true }, saved]);
    const [enabled, legacy] = (await claimsConfigService.listAllConfigs("project")).map(toEditorTemplate);
    expect(enabled.payoutAllowRejectValidated).toBe(true);
    expect(legacy.payoutAllowRejectValidated).toBe(false);
  });

  it("loads active Finance users, resolves a Visit employee's configuration and deletes unused templates", async () => {
    const get = vi.spyOn(apiClient, "get").mockResolvedValueOnce({ count: 1, users: [{ id: "u", name: "Sam" }] })
      .mockResolvedValueOnce({ ...saved, payoutTrackingEnabled: true, payoutFinanceDesignationId: "finance" });
    const remove = vi.spyOn(apiClient, "delete").mockResolvedValue(undefined);
    expect(await claimsConfigService.designationHolders("project", "finance")).toMatchObject({ count: 1 });
    expect(get).toHaveBeenCalledWith("/api/v1/claims-config/finance-users?projectId=project&designationId=finance");
    expect(await claimsConfigService.resolveConfig("project", "sales")).toMatchObject({ payoutFinanceDesignationId: "finance" });
    expect(get).toHaveBeenCalledWith("/api/v1/claims-config/resolve?projectId=project&designationId=sales");
    await claimsConfigService.deleteTemplate("a");
    expect(remove).toHaveBeenCalledWith("/api/v1/claims-config/templates/a");
  });

  it("allows the last designation to be removed without adding a blank claim type", async () => {
    const template = toEditorTemplate(saved);
    expect(template.claimTypes).toEqual([]);
    expect(validateTemplate({ ...template, designationIds: [] })).toEqual([]);
    const post = vi.spyOn(apiClient, "post").mockResolvedValue({ ...saved, applicableDesignations: [] });
    const unused = await claimsConfigService.removeDesignationFromTemplate("project", "a", "sales");
    expect(post).toHaveBeenCalledWith("/api/v1/claims-config/templates/a/remove-designation", { designationId: "sales" });
    expect(unused.applicableDesignations).toEqual([]);
  });

  it("keeps the direct designation when Mongo returns an empty template membership array", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValue([{ _id: "direct", isTemplate: false, designationId: "sales", applicableDesignations: [] }]);
    const [direct] = await claimsConfigService.listAllConfigs("project");
    expect(direct.applicableDesignations).toEqual(["sales"]);
  });

  it("reads Visit caps, rates and retries from Visits without changing the configuration", () => {
    const config = normalizeVisitConfig({
      reimbursementConfig: { isEnabled: true, perKmRate: 2.5, multiplicationFactor: 1.2 },
      claimDistanceCapping: { isEnabled: true, maxDistanceKm: 100 },
      approvalWorkflow: { isEnabled: true, maximumResubmissionAttempts: 7, levels: [{ level: 1 }] },
    }, { projectId: "project", designationId: "sales" });
    const rows = visitClaimRows(config, "Accounts").map(([, value]) => value);
    expect(rows).toContain("100 km (₹300.00)");
    expect(rows).toContain("7 attempts");
    expect(rows).toContain("L1 → V5 Finance");
    expect(config.approvalWorkflow.levels).toHaveLength(1);
  });
});
