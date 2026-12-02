import { describe, expect, it } from "vitest";
import { Workbook } from "exceljs";
import { readSettingsTable } from "./settings-upload";

describe("component setting imports", () => {
  it("reads CSV headers, quoted commas, leading zeroes and empty lines", async () => {
    const file = new File(
      ['Store,City\r\n001,"City, East"\r\n\r\n'],
      "stores.csv",
    );
    expect(await readSettingsTable(file)).toEqual({
      headers: ["Store", "City"],
      rows: [["001", "City, East"]],
    });
  });
  it("reads real Excel files with 150 option values", async () => {
    const workbook = new Workbook();
    const sheet = workbook.addWorksheet("Options");
    sheet.addRow(["Value"]);
    for (let i = 0; i < 150; i++) sheet.addRow([String(i).padStart(3, "0")]);
    const data = await readSettingsTable(
      new File([await workbook.xlsx.writeBuffer()], "options.xlsx"),
    );
    expect(data.rows).toHaveLength(150);
    expect(data.rows[0]).toEqual(["000"]);
  });
  it("rejects malformed hierarchy headings and header-only files", async () => {
    await expect(
      readSettingsTable(new File(["City,City\nX,Y"], "bad.csv")),
    ).rejects.toThrow("unique");
    await expect(
      readSettingsTable(new File(["City"], "empty.csv")),
    ).rejects.toThrow("at least one row");
  });
});
