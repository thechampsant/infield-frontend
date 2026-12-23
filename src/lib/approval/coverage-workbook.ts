const columns = ["Employee", "Code", "Designation", "Configuration", "L1", "L2", "Status"];

export async function coverageWorkbook(gaps: string[][]) {
  // Only load the workbook writer when an admin requests an export.
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Coverage gaps", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  sheet.columns = columns.map((header, index) => ({
    header, width: [30, 18, 28, 34, 30, 30, 18][index],
  }));
  const header = sheet.getRow(1);
  header.height = 24;
  header.eachCell(cell => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF175487" } };
    cell.alignment = { vertical: "middle" };
  });
  // String cells preserve leading zeroes and formula-like employee names.
  sheet.getColumn(2).numFmt = "@";
  sheet.addRows(gaps);
  sheet.autoFilter = { from: "A1", to: `G${sheet.rowCount}` };
  return book.xlsx.writeBuffer();
}

export async function downloadCoverage(gaps: string[][]) {
  const data = await coverageWorkbook(gaps);
  const url = URL.createObjectURL(new Blob([data], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "approver-coverage.xlsx";
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
