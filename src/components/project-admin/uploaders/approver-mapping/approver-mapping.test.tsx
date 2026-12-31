import { renderToStaticMarkup as render } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/lib/api/api-client";
import { approverMappingService as service, canManageApprovers, type MappingResult } from "@/lib/api/approver-mapping-service";
import { claimsConfigService } from "@/lib/api/claims-config-service";
import { newLevel, newRules, validateRules } from "@/lib/approval/manager-rules";
import { sharedPayload, toEditorTemplate } from "@/components/claims-config/claims-config-page";
import { ManagerEditor } from "@/components/approval/manager-editor";
import { coverage } from "@/components/approval/manager-coverage";
import { uploadersTabs } from "@/lib/nav/nav";
import { UploadFeedback } from "./mapping-upload";
import { CoverageCards, MappingTable } from "./approver-mapping";

afterEach(() => vi.restoreAllMocks());

describe("Approver Mapping", () => {
  it("provides a project-scoped tab for uploader administrators", () => {
    expect(uploadersTabs("ACC", "P")).toContainEqual({
      label: "Approver Mapping", href: "/project-admin/ACC/P/uploaders/approver-mapping",
    });
    const admin = { id: "1", email: "test@example.org", role: "PROJECT_ADMIN" };
    expect(canManageApprovers(admin)).toBe(true);
    expect(canManageApprovers({ ...admin, adminAccess: ["reports"] })).toBe(false);
    expect(canManageApprovers({ ...admin, role: "SUB_ADMIN" })).toBe(false);
  });

  it.each(["APPROVER_MAPPING", "REPORTEE_MAP", undefined] as const)("round trips the L2 source %s", async source => {
    const rules = newRules();
    rules.levels.push({ ...newLevel(1), approverSource: source });
    const payload = sharedPayload(rules);
    vi.spyOn(apiClient, "get").mockResolvedValue([{ _id: "test", ...payload }]);
    const [config] = await claimsConfigService.listAllConfigs("project");
    const saved = sharedPayload(toEditorTemplate(config).rules);
    expect(saved.approvalWorkflow?.levels[1].approverSource).toBe(source);
    expect(saved.approvalWorkflow?.levels[0].approverSource).toBeUndefined();
  });

  it("only offers uploaded L2 in Claims", () => {
    const value = newRules();
    value.levels.push(newLevel(1));
    const props = { value, types: ["Meals"], onChange: vi.fn(), onEscalationOff: vi.fn() };
    expect(render(<ManagerEditor {...props} />).match(/Approver mapping \(uploaded\)/g)).toHaveLength(1);
    expect(render(<ManagerEditor {...props} visit />)).not.toContain("APPROVER_MAPPING");
    value.levels[1].approverSource = "APPROVER_MAPPING";
    expect(render(<ManagerEditor {...props} />)).toContain("Read from Uploaders › Approver Mapping");
    value.levels[0].approverSource = "APPROVER_MAPPING";
    expect(validateRules(value)).toHaveLength(1);
  });

  it("uses two reporting links or the uploaded approver, without falling back for missing or colliding L2", () => {
    const person = (id: string, reporteeIds: string[] = []) => ({
      backendId: id, id, name: id, status: "active" as const, reporteeIds,
      designationId: id === "E" ? "staff" : "other", designation: "Staff",
    });
    const users = [person("E"), person("A", ["E"]), person("B", ["A"]), person("C")];
    const rows = (source: "REPORTEE_MAP" | Map<string,string>) => coverage(users, ["staff"], "Travel", source)[0].slice(4);
    expect(rows("REPORTEE_MAP")).toEqual(["A", "B", "Both mapped"]);
    expect(rows(new Map([["E", "C"]]))).toEqual(["A", "C", "Both mapped"]);
    expect(rows(new Map([["E", "A"]]))).toEqual(["A", "", "L1 only"]);
    expect(rows(new Map())).toEqual(["A", "", "L1 only"]);
    users[1].reporteeIds = [];
    expect(rows(new Map([["E", "C"]]))).toEqual(["", "C", "L2 only"]);
  });

  it("loads every mapping page and sends project-scoped filter, file and download parameters", async () => {
    const get = vi.spyOn(apiClient, "get").mockResolvedValue({}).mockResolvedValueOnce({
      items: [{ employee: { id: "1" }, l2: null }], pagination: { totalPages: 2 },
    }).mockResolvedValueOnce({
      items: [{ employee: { id: "2" }, l2: { id: "3" } }], pagination: { totalPages: 2 },
    });
    expect(await service.uploadedL2("P")).toEqual(new Map([["2", "3"]]));
    expect(get.mock.calls[1][0]).toContain("page=2");
    await service.list("P", 1, "NO_L2", "A B");
    expect(get.mock.calls[2][0]).toContain("filter=NO_L2&search=A+B");
    const post = vi.spyOn(apiClient, "postFormData").mockResolvedValue({});
    await service.upload("P", new File(["001,L2,002"], "mapping.csv"));
    expect(post.mock.calls[0][0]).toBe("/api/v1/approver-mapping/upload");
    expect(post.mock.calls[0][1].get("projectId")).toBe("P");
    expect((post.mock.calls[0][1].get("file") as File).name).toBe("mapping.csv");
    const blob = vi.spyOn(apiClient, "getBlob").mockResolvedValue(new Blob());
    await service.download("P", "L1_ONLY");
    expect(blob).toHaveBeenCalledWith("/api/v1/approver-mapping/export?projectId=P&category=L1_ONLY");
  });

  it("renders rejected rows and clean upload counts separately", () => {
    const result: MappingResult = { accepted: false, invalidCount: 1, total: 2, updatedCount: 0, createdCount: 0,
      errors: [{ row: 3, employeeCode: "001", level: "L2", approverCode: "002", error: "Approver is inactive" }] };
    const rejected = render(<UploadFeedback result={result} />);
    expect(rejected).toContain("Nothing was saved");
    expect(rejected).toContain("Approver is inactive");
    expect(rejected).toContain("001");
    expect(render(<UploadFeedback result={{ ...result, accepted: true, createdCount: 1, updatedCount: 1 }} />))
      .toContain("1 updated, 1 new");
  });

  it("renders five counts, three export actions and the configured route separately from uploaded L2", () => {
    const cards = render(<CoverageCards coverage={{ activeEmployees: 10, BOTH: 5, L1_ONLY: 3, L2_ONLY: 1, NEITHER: 1,
      outcomes: { NEITHER: { "Via Project Admin": 1 } }, updatedAt: null }} onExport={vi.fn()} />);
    expect(cards.match(/Export list/g)).toHaveLength(3);
    expect(cards).toContain("Via Project Admin");
    const employee = { id: "a", name: "Rahul", employeeCode: "001" };
    const html = render(<MappingTable items={[{ employee, designation: "Staff", configuration: "Sales", l1: null,
      l2: { ...employee, name: "Suresh" }, claimsGo: "Vikram", status: "No L1" }]} />);
    expect(html).toContain("Vikram");
    expect(html).toContain("Suresh");
  });
});
