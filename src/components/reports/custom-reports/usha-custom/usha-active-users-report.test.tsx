import type { ReactElement, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hooks = vi.hoisted(() => ({ values: [] as unknown[], cursor: 0, effects: [] as Array<() => unknown>, mounting: true }));
const fixture = vi.hoisted(() => ({
  metadata: { month: "2026-11", cutoff: "2026-11-30", snapshotId: "snapshot-a", status: "ready", total: 1, unresolved: 0, designations: ["ISP"], regions: ["North"] },
  enabled: true,
  getMetadata: vi.fn(),
  load: vi.fn(),
  export: vi.fn(),
}));
vi.mock("react", async importOriginal => ({
  ...await importOriginal<typeof import("react")>(),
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
  useEffect: (effect: () => unknown) => { if (hooks.mounting) hooks.effects.push(effect); },
}));
vi.mock("@/lib/project-admin/project-context", () => ({ useProjectContext: () => ({ projectId: "usha-project" }) }));
vi.mock("@/lib/api/custom-reports/usha-custom/usha-custom-report-service", () => ({
  ushaCustomReportService: { metadata: fixture.getMetadata, activeUsers: fixture.load, export: fixture.export },
}));
vi.mock("../../reports-shell", () => ({ useOptionalReportsShell: () => ({ baseUrl: "/reports", customEnabled: fixture.enabled, customAvailabilityLoading: false }) }));
vi.mock("next/link", () => ({ default: (props: { children: ReactNode; href: string }) => <a href={props.href}>{props.children}</a> }));

import { UshaActiveUsersReport } from "./usha-active-users-report";
import { CustomReportsListing } from "../custom-reports-listing";
import { ReportDataTable } from "../../report-view/report-data-table";

function elements(node: ReactNode): ReactElement<any>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (typeof node !== "object" || node === null || !("props" in node)) return [];
  const el = node as ReactElement<any>;
  return [el, ...elements(el.props.children)];
}
function content(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(content).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (typeof node === "object" && node && "props" in node) return content((node as ReactElement<any>).props.children);
  return "";
}
function renderViewer() {
  hooks.cursor = 0;
  const wrapper = UshaActiveUsersReport() as ReactElement<any>;
  return (wrapper.type as (props: any) => ReactElement)(wrapper.props);
}
const settle = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };

describe("USHA custom reports UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hooks.values = []; hooks.cursor = 0; hooks.effects = []; hooks.mounting = true;
    fixture.enabled = true;
    fixture.getMetadata.mockResolvedValue(fixture.metadata);
    fixture.load.mockResolvedValue({ ...fixture.metadata, page: 1, pageSize: 50, filteredTotal: 1, rows: [{ employeeId: "001", employeeName: "Sample", designation: "ISP", region: "North", joiningDate: "2020-01-01", status: "Active" }] });
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  it("shows one read-only listing card only where available", () => {
    const card = CustomReportsListing();
    expect(content(card)).toContain("Monthly Active Users");
    expect(elements(card).some(el => el.props.href === "/reports/custom/monthly-active-users")).toBe(true);
    expect(content(card)).not.toMatch(/Edit|Delete/);
    fixture.enabled = false;
    expect(content(CustomReportsListing())).not.toContain("Monthly Active Users");
  });
  it("loads metadata first, executes only on Load, uses the standard table, and exports the loaded snapshot", async () => {
    renderViewer();
    hooks.mounting = false;
    hooks.effects.forEach(effect => effect());
    await settle();
    let tree = renderViewer();
    expect(fixture.getMetadata).toHaveBeenCalledWith("usha-project");
    expect(fixture.load).not.toHaveBeenCalled();
    for (const id of ["usha-designation", "usha-region"]) {
      const select = elements(tree).find(el => el.type === "select" && el.props.id === id);
      expect(select?.props.style.colorScheme).toBe("light");
      expect(select?.props.className).toContain("bg-white");
    }
    const buttons = () => elements(tree).filter(el => el.type === "button");
    const load = buttons().find(el => content(el).includes("Load"));
    expect(load).toBeDefined();
    expect(buttons().some(el => /Edit|Delete/.test(content(el)))).toBe(false);
    load!.props.onClick();
    await settle();
    tree = renderViewer();
    expect(fixture.load).toHaveBeenCalledWith("usha-project", { search: "", designation: "", region: "" }, 1, undefined);
    const table = elements(tree).find(el => el.type === ReportDataTable);
    expect(table?.props.data[0]).toMatchObject({ "Employee ID": "001", Name: "Sample" });
    const click = vi.fn();
    fixture.export.mockResolvedValue(new Blob(["test"]));
    vi.stubGlobal("document", { createElement: () => ({ click, remove: vi.fn() }), body: { appendChild: vi.fn() } });
    vi.stubGlobal("URL", { createObjectURL: () => "blob:test", revokeObjectURL: vi.fn() });
    vi.useFakeTimers();
    try {
      buttons().find(el => content(el).includes("Export"))!.props.onClick();
      await settle();
      expect(fixture.export).toHaveBeenCalledWith("usha-project", { search: "", designation: "", region: "" }, "snapshot-a");
      expect(click).toHaveBeenCalled();
      vi.runAllTimers();
    } finally { vi.useRealTimers(); }
  });
});
