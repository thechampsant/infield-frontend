"use client";

import { Loader2, RefreshCw } from "lucide-react";
import type { DraftPreviewResponse } from "@/lib/api/report-config-service";
import { describeFill, type Tone } from "@/lib/reports/draft-preview";

export type LivePreviewState =
  | { status: "idle" }
  | { status: "loading"; previous?: DraftPreviewResponse }
  | { status: "done"; result: DraftPreviewResponse }
  | { status: "error"; message: string; previous?: DraftPreviewResponse };

const CHIP_STYLES: Record<Tone, string> = {
  good: "bg-emerald-50 text-emerald-700",
  warn: "bg-amber-50 text-amber-700",
  bad: "bg-red-50 text-red-700",
  muted: "bg-[#f7fafd] text-[#7a95b5]",
};

export function formatPreviewCell(value: unknown, type: string): string {
  if (value === null || value === undefined || value === "") return "-";
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    if (typeof obj.full_iso === "string") return obj.full_iso.split("T")[0];
    if (typeof obj.datejs === "string") return obj.datejs.split("T")[0];
    return JSON.stringify(value).slice(0, 50);
  }
  if (typeof value === "number" && type === "NUM") return (Math.round(value * 100) / 100).toString();
  return String(value) || "-";
}

/**
 * The report as it stands, refreshed as columns and settings change: a few rows,
 * and under each column how many recent rows have a value, so empty columns show
 * before the report is saved.
 */
export function LivePreviewPanel({
  state,
  hasColumns,
  onRefresh,
}: {
  state: LivePreviewState;
  hasColumns: boolean;
  onRefresh: () => void;
}) {
  const result =
    state.status === "done" ? state.result : state.status === "loading" || state.status === "error" ? state.previous : undefined;
  const fill = result?.fill ?? null;
  const emptyColumns = fill ? result!.columns.filter((column) => (fill.columns[column.key] ?? 0) === 0) : [];
  const rows = result?.data.slice(0, 5) ?? [];

  return (
    <section
      aria-label="Live preview"
      className="rounded-lg border border-[#dde6f0] bg-white p-5 shadow-[0_2px_8px_rgba(30,95,168,0.08)]"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-[#0c1929]">Live preview</h3>
          <p className="mt-0.5 text-sm leading-6 text-[#3a5272]">
            {result
              ? `${result.meta.totalCount.toLocaleString()} rows in the report.` +
                (fill ? ` Under each column: how many of the first ${fill.checked.toLocaleString()} rows have a value.` : "")
              : "Updates as you change the report. Nothing is saved."}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={!hasColumns || state.status === "loading"}
          className="flex flex-shrink-0 items-center gap-1.5 rounded-md border border-[#dde6f0] px-3 py-1.5 text-sm text-[#1e5fa8] hover:bg-[#f7fafd] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {state.status === "loading" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          )}
          Refresh
        </button>
      </div>

      {!hasColumns && (
        <p className="mt-4 rounded-md bg-[#f7fafd] px-4 py-6 text-center text-sm text-[#7a95b5]">
          Add columns to see the report here.
        </p>
      )}

      {hasColumns && state.status === "error" && (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          Preview failed: {state.message}
        </p>
      )}

      {hasColumns && !result && state.status === "loading" && (
        <p className="mt-4 flex items-center justify-center gap-2 py-6 text-sm text-[#3a5272]" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading preview…
        </p>
      )}

      {hasColumns && emptyColumns.length > 0 && (
        <p className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {emptyColumns.length === 1 ? "1 column is" : `${emptyColumns.length} columns are`} empty in these rows:{" "}
          <strong>{emptyColumns.map((column) => column.key).join(", ")}</strong>. Check the field or the link to the second source.
        </p>
      )}

      {hasColumns && result && (
        <div className={`mt-4 overflow-x-auto rounded-lg border border-[#dde6f0] ${state.status === "loading" ? "opacity-60" : ""}`}>
          <table className="min-w-full divide-y divide-[#dde6f0] text-sm">
            <thead className="bg-[#f7fafd]">
              <tr>
                {result.columns.map((column) => {
                  const chip = fill ? describeFill(fill.columns[column.key] ?? 0, fill.checked) : null;
                  return (
                    <th key={column.key} scope="col" className="whitespace-nowrap px-3 py-2 text-left align-top">
                      <span className="block text-xs font-bold uppercase text-[#3a5272]">{column.key}</span>
                      {chip && (
                        <span
                          className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[11px] font-medium ${CHIP_STYLES[chip.tone]}`}
                        >
                          {chip.label}
                        </span>
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#dde6f0] bg-white">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={result.columns.length} className="px-3 py-6 text-center text-[#7a95b5]">
                    No rows. Check the data source, date range and filters.
                  </td>
                </tr>
              ) : (
                rows.map((row, index) => (
                  <tr key={index}>
                    {result.columns.map((column) => (
                      <td key={column.key} className="max-w-[200px] truncate whitespace-nowrap px-3 py-2 text-[#3a5272]">
                        {formatPreviewCell(row[column.key], column.type)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      {hasColumns && result && !fill && state.status === "done" && (
        <p className="mt-2 text-xs text-[#7a95b5]">Column fill wasn&apos;t counted for this report (too slow or a special layout).</p>
      )}
    </section>
  );
}
