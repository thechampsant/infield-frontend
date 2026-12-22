import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReportSelectedColumn } from "@/lib/api/report-config-service";

const hooks = vi.hoisted(() => ({
  values: [] as unknown[],
  cursor: 0,
}));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.values)) {
      hooks.values[index] = typeof initial === "function" ? initial() : initial;
    }
    return [
      hooks.values[index],
      (next: unknown) => {
        hooks.values[index] =
          typeof next === "function" ? next(hooks.values[index]) : next;
      },
    ];
  },
  useMemo: (factory: () => unknown) => factory(),
  useEffect: vi.fn(),
}));

import { ReportDataTable } from "./report-data-table";

type Element = ReactElement<{
  children?: ReactNode;
  type?: string;
  href?: string;
  role?: string;
  className?: string;
  onClick?: (e?: unknown) => void;
  "aria-label"?: string;
}>;

function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!node || typeof node !== "object" || !("props" in node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}

function elementsText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(elementsText).join("");
  if (node && typeof node === "object" && "props" in node) {
    return elementsText((node as Element).props.children);
  }
  return "";
}

const columns: ReportSelectedColumn[] = [
  { fieldKey: "employee", sourceKey: "CLAIMS", headerName: "Employee", order: 1, fieldType: "TXT" },
  { fieldKey: "amount", sourceKey: "CLAIMS", headerName: "Amount", order: 2, fieldType: "NUM" },
  { fieldKey: "calcAmount", sourceKey: "calculated", headerName: "Total", order: 3, fieldType: "number" },
  { fieldKey: "receipt", sourceKey: "CLAIMS", headerName: "Receipt", order: 4, fieldType: "IMAGE" },
  { fieldKey: "location", sourceKey: "CLAIMS", headerName: "Location", order: 5, fieldType: "LOCATION" },
  { fieldKey: "notes", sourceKey: "CLAIMS", headerName: "Notes", order: 6, fieldType: "TXT" },
];

describe("ReportDataTable", () => {
  beforeEach(() => {
    hooks.values = [];
    hooks.cursor = 0;
  });

  function renderTable(totalCount = 2, page = 1) {
    hooks.cursor = 0;
    return ReportDataTable({
      columns,
      data: [
        {
          Employee: "Asha",
          Amount: 120.5,
          Total: "45.678",
          Receipt: "uploads/claim-1.jpg",
          Location: { lat: 12.9716, lng: 77.5946 },
          Notes: "   ",
        },
        {
          Employee: "Ravi",
          Amount: null,
          Total: 10,
          Receipt: [],
          Location: "Bengaluru, IN",
          Notes: {},
        },
      ],
      totalCount,
      page,
      pageSize: 50,
      onPageChange: vi.fn(),
    });
  }

  it("renders bold headers in column order and formats numbers, missing values, locations, and pagination", () => {
    const tree = renderTable(2, 1);
    const all = elements(tree);

    const headers = all.filter((el) => el.type === "th");
    expect(headers.map((h) => elementsText(h.props.children).replace("ƒ", ""))).toEqual([
      "Employee",
      "Amount",
      "Total",
      "Receipt",
      "Location",
      "Notes",
    ]);
    headers.forEach((h) => expect(h.props.className).toContain("font-bold"));

    const cells = all.filter((el) => el.type === "td").map((td) => elementsText(td.props.children));
    expect(cells.slice(0, 6)).toEqual([
      "Asha",
      "120.50",
      "45.68",
      "",
      "View Map",
      "-",
    ]);
    expect(cells.slice(6, 12)).toEqual([
      "Ravi",
      "-",
      "10.00",
      "-",
      "View Map",
      "-",
    ]);

    const mapLinks = all.filter((el) => el.type === "a" && elementsText(el.props.children) === "View Map");
    expect(mapLinks.map((a) => a.props.href)).toEqual([
      "https://maps.google.com/?q=12.9716%2C77.5946",
      "https://maps.google.com/?q=Bengaluru%2C%20IN",
    ]);

    expect(elementsText(tree)).toContain("Showing 1–2 of 2 records");
    expect(all.some((el) => el.type === "button" && el.props["aria-label"] === "Previous page")).toBe(true);
    expect(all.some((el) => el.type === "button" && el.props["aria-label"] === "Next page")).toBe(true);
  });

  it("renders the API placeholder in an Exit Date column and formats a real date", () => {
    const tree = ReportDataTable({
      columns: [{
        fieldKey: "userMaster.dateOfExit",
        sourceKey: "HAVELLS_LEAVE_BALANCE",
        headerName: "Exit Date",
        order: 1,
        fieldType: "DATE",
        formatter: { type: "date", timezone: "Asia/Kolkata" },
      }],
      data: [{ "Exit Date": "-" }, { "Exit Date": "Jun 25, 2026" }, { "Exit Date": "05-02-2026" }, { "Exit Date": "21-12-2026" }],
      totalCount: 4,
      page: 1,
      pageSize: 50,
      onPageChange: vi.fn(),
    });

    const cells = elements(tree).filter((el) => el.type === "td");
    expect(cells.map(elementsText)).toEqual(["-", "25-06-2026", "05-02-2026", "21-12-2026"]);
  });

  it("formats only the Havells regularization summary counts as whole numbers", () => {
    const tree = ReportDataTable({
      columns: [
        { fieldKey: "requests", sourceKey: "HAVELLS_REGULARIZATION_SUMMARY", headerName: "Requested", order: 1, fieldType: "NUM" },
        { fieldKey: "approved", sourceKey: "HAVELLS_REGULARIZATION_SUMMARY", headerName: "Approved", order: 2, fieldType: "NUM" },
        { fieldKey: "requests", sourceKey: "LEAVE_REQUESTS", headerName: "Other Requests", order: 3, fieldType: "NUM" },
      ],
      data: [{ Requested: 3, Approved: "0", "Other Requests": 3 }],
      totalCount: 1,
      page: 1,
      pageSize: 50,
      onPageChange: vi.fn(),
    });

    expect(elements(tree).filter((el) => el.type === "td").map(elementsText)).toEqual(["3", "0", "3.00"]);
  });

  it("opens an in-app image preview modal when clicking an image field", () => {
    let tree = renderTable(2, 1);
    const previewBtn = elements(tree).find(
      (el) => el.type === "button" && el.props["aria-label"] === "Preview Receipt",
    );
    expect(previewBtn).toBeDefined();
    expect(elements(tree).some((el) => el.props.role === "dialog")).toBe(false);

    previewBtn!.props.onClick!();
    tree = renderTable(2, 1);
    const dialog = elements(tree).find((el) => el.props.role === "dialog");
    expect(dialog).toBeDefined();
    expect(elementsText(dialog)).toContain("Receipt");
    expect(
      elements(dialog).some(
        (el) =>
          el.type === "a" &&
          el.props.href === "/api/v1/gcs/file?path=uploads%2Fclaim-1.jpg",
      ),
    ).toBe(true);
  });
});
