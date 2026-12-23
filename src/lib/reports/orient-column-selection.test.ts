import { describe, expect, it } from "vitest";
import { initializeOrientSelection } from "./orient-column-selection";
import type { OrientReportFieldCatalog, ReportOutputSettings } from "@/lib/api/report-config-service";

const catalog: OrientReportFieldCatalog = {
  layout: "attendance-daily-status",
  availableFields: [
    { fieldKey: "userMaster.fullName", displayName: "Full Name", fieldType: "TXT", source: "schema" },
    { fieldKey: "orient.daily.status", displayName: "Attendance Status", fieldType: "TXT", source: "schema", pageName: "Daily columns" },
  ],
  selectedColumns: [
    { fieldKey: "userMaster.fullName", headerName: "Employee Name", fieldType: "TXT", sourceKey: "ATTENDANCE", order: 1 },
    { fieldKey: "orient.daily.status", headerName: "Attendance Status", fieldType: "TXT", sourceKey: "ATTENDANCE", order: 2 },
  ],
};

describe("Orient builder column initialization", () => {
  it("uses server-resolved defaults and preserves legacy header aliases", () => {
    const settings: ReportOutputSettings = { fileFormat: "xls", exportBehaviour: "load-then-export" };
    const initialized = initializeOrientSelection(catalog, settings)!;
    expect(initialized.selectedColumns.map(field => [field.headerName, field.displayName])).toEqual([["Employee Name", "Full Name"], ["Attendance Status", "Attendance Status"]]);
    expect(initialized.outputSettings).toMatchObject({ orientLayout: "attendance-daily-status", orientColumnsInitialized: true });
    expect(catalog.availableFields[1].pageName).toBe("Daily columns");
  });

  it("does not reinsert removed columns into an already initialized configuration", () => {
    expect(initializeOrientSelection(catalog, { fileFormat: "xls", exportBehaviour: "load-then-export", orientLayout: "attendance-daily-status", orientColumnsInitialized: true })).toBeNull();
  });
});
