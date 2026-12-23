import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { coverageWorkbook } from "./coverage-workbook";
import { summarizeCoverage } from "@/components/approval/manager-coverage";
import { disableAdmin, newLevel, newRules } from "./manager-rules";

const rows = [
  ["One", "001", "Sales", "Travel", "A", "B", "Both mapped"],
  ["=1+2", "002", "Sales", "Travel", "A", "", "L1 only"],
  ["Three", "003", "Sales", "Travel", "", "B", "L2 only"],
  ["Four", "004", "Sales", "Travel", "", "", "Neither"],
];

describe("approver coverage", () => {
  it("counts blocked employees once and respects the number of configured levels", () => {
    const rules = disableAdmin(newRules()).next;
    expect(summarizeCoverage(rows, rules).blocked).toBe(2);
    rules.levels.push(newLevel(1));
    expect(summarizeCoverage(rows, rules).blocked).toBe(1);
    rules.levels.forEach(level => { level.missingApproverAction = "BLOCK_SUBMISSION"; });
    expect(summarizeCoverage(rows, rules).blocked).toBe(3);
    rules.projectAdminEscalationEnabled = true;
    expect(summarizeCoverage(rows, rules).blocked).toBe(0);
  });

  it("writes only coverage gaps as filterable Excel rows with literal text and employee codes", async () => {
    const { counts, gaps } = summarizeCoverage(rows);
    expect(counts).toEqual([1, 1, 1, 1]);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await coverageWorkbook(gaps));
    const sheet = workbook.worksheets[0];
    expect(sheet.rowCount).toBe(4);
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(sheet.autoFilter).toBe("A1:G4");
    expect(sheet.getRow(1).values).toEqual([, "Employee", "Code", "Designation", "Configuration", "L1", "L2", "Status"]);
    gaps.forEach((gap, i) => expect(sheet.getRow(i + 2).values).toEqual([, ...gap]));
    expect(sheet.getCell("A2").formula).toBeUndefined();
    expect(sheet.getCell("B2").text).toBe("002");
  });
});
