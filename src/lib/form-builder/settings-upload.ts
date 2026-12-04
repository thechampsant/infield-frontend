import { parse } from "papaparse";

export async function readSettingsTable(file: File) {
  let matrix: string[][];
  if (/\.csv$/i.test(file.name)) {
    const parsed = parse<string[]>(await file.text(), {
      skipEmptyLines: "greedy",
    });
    const error = parsed.errors.find(
      (item) => item.code !== "UndetectableDelimiter",
    );
    if (error) throw new Error(error.message);
    matrix = parsed.data;
  } else if (/\.xlsx$/i.test(file.name)) {
    const { Workbook } = await import("exceljs");
    const book = new Workbook();
    await book.xlsx.load(await file.arrayBuffer());
    matrix = [];
    book.worksheets[0]?.eachRow((row, index) => {
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell) => cells.push(cell.text));
      matrix[index - 1] = cells;
    });
  } else {
    throw new Error("Choose an Excel (.xlsx) or CSV file.");
  }
  const [first, ...rest] = matrix;
  const headers = first?.map((cell) => cell.trim());
  if (
    !headers?.length ||
    headers.some((h) => !h) ||
    new Set(headers).size !== headers.length
  ) {
    throw new Error(
      "Use a unique, nonempty heading for every column in row 1.",
    );
  }
  const rows = rest
    .filter((row) => row?.some((cell) => cell.trim()))
    .map((row) => {
      if (row.length > headers.length)
        throw new Error("A row contains more cells than the header.");
      return headers.map((_, i) => (row[i] ?? "").trim());
    });
  if (!rows.length) throw new Error("Add at least one row below the headings.");
  return { headers, rows };
}

export async function downloadSettingsTemplate(headers: string[]) {
  const { Workbook } = await import("exceljs");
  const book = new Workbook();
  book.addWorksheet("Data").addRow(headers);
  const url = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()]));
  const link = document.createElement("a");
  link.href = url;
  link.download = "form-data-template.xlsx";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
