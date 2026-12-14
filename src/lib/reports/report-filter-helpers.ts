import type { ReportFilter, ReportSelectedColumn } from "@/lib/api/report-config-service";

/** Splits comma-separated filter text into values, keeping spaces inside each value. */
export function parseMultiValueText(text: string): string[] {
  return text
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function formatMultiValueText(value: unknown): string {
  if (Array.isArray(value)) return value.join(", ");
  return typeof value === "string" ? value : "";
}

/** True when the typed text already represents `value`, so the input must keep the text as typed. */
export function isSameFilterValue(text: string, value: unknown): boolean {
  const typed = parseMultiValueText(text);
  const current = parseMultiValueText(formatMultiValueText(value));
  return typed.length === current.length && typed.every((entry, i) => entry === current[i]);
}

// Filters keep the raw field key (e.g. "designation", "agencyName") while columns use
// the report-builder key (e.g. "userMaster.designation", "userMaster.udf.agencyName").
const COLUMN_KEY_PREFIXES = ["", "userMaster.", "userMaster.udf.", "mappedStore.udf."];

/** Label a filter with its column's current header, so renaming the column renames the filter. */
export function resolveReportFilterLabel(
  filter: Pick<ReportFilter, "fieldKey">,
  selectedColumns: ReportSelectedColumn[] = [],
): string {
  const leaf = filter.fieldKey.split(".").at(-1) || filter.fieldKey;
  const prefixes = filter.fieldKey.startsWith("_reportUser.")
    ? [...COLUMN_KEY_PREFIXES, "userMaster."]
    : COLUMN_KEY_PREFIXES;
  for (const prefix of prefixes) {
    const column = (selectedColumns || []).find(
      (col) => col.fieldKey === `${prefix}${filter.fieldKey}` || col.fieldKey === `userMaster.${leaf}`,
    );
    const header = column?.headerName?.trim();
    if (header) return header;
  }
  return filter.fieldKey;
}

/** Extracts sorted unique string values for a filter column from loaded rows. */
export function extractColumnFilterOptions(
  filter: Pick<ReportFilter, "fieldKey">,
  selectedColumns: ReportSelectedColumn[] = [],
  rows: Record<string, unknown>[] = [],
): string[] {
  if (!rows.length) return [];
  const label = resolveReportFilterLabel(filter, selectedColumns);
  const leaf = filter.fieldKey.split(".").at(-1) || filter.fieldKey;
  const candidateKeys = Array.from(new Set([label, filter.fieldKey, leaf].filter(Boolean)));
  const seen = new Set<string>();

  for (const row of rows) {
    let raw: unknown;
    for (const key of candidateKeys) {
      if (row[key] !== undefined && row[key] !== null && row[key] !== "") {
        raw = row[key];
        break;
      }
    }
    if (raw === undefined || raw === null) continue;
    if (typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean") {
      const text = String(raw).trim();
      if (text && text !== "-") seen.add(text);
    } else if (typeof raw === "object" && !Array.isArray(raw)) {
      const obj = raw as Record<string, unknown>;
      if (typeof obj.name === "string" && obj.name.trim()) {
        seen.add(obj.name.trim());
      }
    }
  }

  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

export function normalizeSelectedFilterValues(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((entry) => String(entry).trim())
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return parseMultiValueText(value);
  }
  return [];
}
