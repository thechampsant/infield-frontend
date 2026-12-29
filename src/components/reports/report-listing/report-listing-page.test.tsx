import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ values: [] as unknown[], cursor: 0, effects: [] as Array<() => unknown>, mounting: true }));
vi.mock("react", async (original) => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.values)) hooks.values[index] = typeof initial === "function" ? initial() : initial;
    return [hooks.values[index], (next: unknown) => { hooks.values[index] = typeof next === "function" ? next(hooks.values[index]) : next; }];
  },
  useRef: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.values)) hooks.values[index] = { current: initial };
    return hooks.values[index];
  },
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => unknown) => { if (hooks.mounting) hooks.effects.push(effect); },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth/auth-context", () => ({ useOptionalAuth: () => ({ user: { role: "PROJECT_ADMIN" } }) }));
vi.mock("@/lib/project-admin/project-context", () => ({ useOptionalProjectContext: () => ({ projectId: "project" }) }));
vi.mock("../reports-shell", () => ({ useOptionalReportsShell: () => null }));
vi.mock("@/lib/api/report-config-service", () => ({ reportConfigService: { listConfigs: vi.fn(), cloneConfig: vi.fn() } }));

import { reportConfigService } from "@/lib/api/report-config-service";
import { ReportListingPage } from "./report-listing-page";
import type { ReportConfigDocument } from "@/lib/api/report-config-service";

type Element = ReactElement<{ children?: ReactNode; report?: ReportConfigDocument; onClone?: (id: string) => Promise<void>; role?: string; onClaimsOnlyChange?: (value: boolean) => void }>;
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}
const source: ReportConfigDocument = { _id: "source", reportName: "Attendance Report", projectId: "project", primarySource: { sourceKey: "ATTENDANCE", collectionName: "attendance" }, accessRoles: [], dataScope: {}, selectedColumns: [], calculatedFields: [], filters: [], outputSettings: { fileFormat: "xls", exportBehaviour: "load-then-export" }, status: "published" };
function render() { hooks.cursor = 0; return ReportListingPage({ accountCode: "account", projectCode: "project" }); }
async function mount() {
  render();
  hooks.mounting = false;
  hooks.effects.forEach(effect => effect());
  await Promise.resolve();
  return render();
}

describe("Report Configurations cloning", () => {
  beforeEach(() => {
    hooks.values = []; hooks.effects = []; hooks.cursor = 0; hooks.mounting = true;
    vi.clearAllMocks();
    vi.mocked(reportConfigService.listConfigs).mockResolvedValue([source]);
  });

  it("creates and lists a draft and guards repeat submissions while pending", async () => {
    const cloned = { ...source, _id: "copy", reportName: "Attendance Report -- Copy", status: "draft" as const };
    let finish!: (value: ReportConfigDocument) => void;
    vi.mocked(reportConfigService.cloneConfig).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const tree = await mount();
    const card = elements(tree).find(element => element.props.report?._id === "source");
    const action = card?.props.onClone;
    expect(action).toBeTypeOf("function");
    const first = action!("source");
    await action!("source");
    expect(reportConfigService.cloneConfig).toHaveBeenCalledExactlyOnceWith("source");
    finish(cloned);
    await first;
    const listed = elements(render()).filter(element => element.props.report).map(element => element.props.report);
    expect(listed.map(report => [report?.reportName, report?.status])).toEqual([[cloned.reportName, "draft"], [source.reportName, "published"]]);
  });

  it("shows failure feedback and keeps the original listed", async () => {
    vi.mocked(reportConfigService.cloneConfig).mockRejectedValue(new Error("Clone failed"));
    const tree = await mount();
    await elements(tree).find(element => element.props.report?._id === "source")!.props.onClone!("source");
    const updated = elements(render());
    expect(updated.find(element => element.props.role === "alert")?.props.children).toBe("Clone failed");
    expect(updated.filter(element => element.props.report)).toHaveLength(1);
  });

  it("lists only claims reports from the deactivation dialog's reports link", async () => {
    const claims = { ...source, _id: "claims", reportName: "Claims Report", primarySource: { sourceKey: "CLAIMS", collectionName: "claims" } };
    vi.mocked(reportConfigService.listConfigs).mockResolvedValue([source, claims]);
    const tree = await mount();
    elements(tree).find(element => element.props.onClaimsOnlyChange)?.props.onClaimsOnlyChange?.(true);
    expect(elements(render()).flatMap(element => element.props.report?._id ?? [])).toEqual(["claims"]);
  });
});
