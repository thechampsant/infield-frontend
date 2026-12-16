"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CalendarDays, Download, Filter, Loader2, Pencil, Play } from "lucide-react";
import { reportConfigService } from "@/lib/api/report-config-service";
import { orientReportService } from "@/lib/api/orient-report-service";
import {
  isOrientProject,
  sourceKeyToOrientExportType,
  ORIENT_PROJECT_ID,
  defaultOrientLoadDateRange,
} from "@/lib/orient/orient-report.constants";
import { useProjectContext } from "@/lib/project-admin/project-context";
import type {
  ReportConfigDocument,
  ReportFilter,
  ReportSelectedColumn,
} from "@/lib/api/report-config-service";
import {
  downloadReportExport,
  clearReportExport,
  createReportExportVisitId,
  getReportExportSnapshot,
  reportExportSessionKey,
  startReportExport,
  subscribeReportExport,
  type ReportExportSnapshot,
} from "@/lib/api/report-export-session";
import {
  isExportJobInProgress,
} from "@/lib/reports/report-export-job";
import {
  formatMultiValueText,
  isSameFilterValue,
  parseMultiValueText,
  resolveReportFilterLabel,
} from "@/lib/reports/report-filter-helpers";
import { ReportDataTable } from "./report-data-table";
import { ReportExportBanners } from "./report-export-banners";
import { setCachedReportTitle } from "@/lib/reports/report-nav-state";
import { useOptionalReportsShell } from "../reports-shell";
import {
  REPORT_DATE_PRESETS,
  resolveReportDefaultDateRange,
  resolveReportDatePreset,
  type ReportDatePresetId,
} from "./report-date-presets";

interface ReportViewPageProps {
  accountCode: string;
  projectCode: string;
  reportId: string;
}

export function ReportViewPage({
  accountCode,
  projectCode,
  reportId,
}: ReportViewPageProps) {
  const router = useRouter();
  const baseUrl = `/project-admin/${accountCode}/${projectCode}/reports`;
  const { projectId: contextProjectId } = useProjectContext();
  const reportsShell = useOptionalReportsShell();

  const [config, setConfig] = useState<ReportConfigDocument | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Data state
  const [data, setData] = useState<Record<string, unknown>[]>([]);
  const [columns, setColumns] = useState<ReportSelectedColumn[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(50);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filter state
  const [filterValues, setFilterValues] = useState<Record<string, unknown>>({});

  // Default selection only; execution remains in the Load/Export handlers.
  const [defaultDateRange] = useState(() => resolveReportDefaultDateRange());
  const [fromDate, setFromDate] = useState(defaultDateRange.fromDate);
  const [toDate, setToDate] = useState(defaultDateRange.toDate);
  const [activePreset, setActivePreset] = useState<ReportDatePresetId | null>(null);
  const showDateRange = config?.primarySource?.sourceKey !== "HAVELLS_LEAVE_BALANCE";

  // Export visibility belongs only to this visit, never to a historical job.
  const [exportVisitId] = useState(createReportExportVisitId);
  const exportProjectId = contextProjectId || config?.projectId || "";
  const exportSessionKey = exportProjectId
    ? reportExportSessionKey(exportProjectId, reportId, exportVisitId)
    : "";
  const [exportSnapshot, setExportSnapshot] = useState<ReportExportSnapshot & { key: string }>({
    key: "", job: null, error: null, starting: false,
  });
  const exportJob = exportSnapshot.key === exportSessionKey ? exportSnapshot.job : null;
  const exportError = exportSnapshot.key === exportSessionKey ? exportSnapshot.error : null;
  const startingExport = exportSnapshot.key === exportSessionKey && exportSnapshot.starting;

  const applyPreset = useCallback((presetId: ReportDatePresetId) => {
    const range = resolveReportDatePreset(presetId);
    setFromDate(range.fromDate);
    setToDate(range.toDate);
    setActivePreset(presetId);
  }, []);

  const handleFromDateChange = useCallback((value: string) => {
    setFromDate(value);
    setActivePreset(null);
  }, []);

  const handleToDateChange = useCallback((value: string) => {
    setToDate(value);
    setActivePreset(null);
  }, []);

  const clearDateRange = useCallback(() => {
    setFromDate("");
    setToDate("");
    setActivePreset(null);
  }, []);

  // Load config
  useEffect(() => {
    let mounted = true;
    async function loadConfig() {
      try {
        setLoading(true);
        const cfg = await reportConfigService.getConfig(reportId);
        if (!mounted) return;
        setConfig(cfg);
        if (cfg.reportName) {
          setCachedReportTitle(reportId, cfg.reportName);
        }
        setFilterValues(Object.fromEntries(
          (cfg.filters || [])
            .filter((filter) => filter.controlType === "date-range")
            .map((filter) => [filter.fieldKey, {
              start: defaultDateRange.fromDate,
              end: defaultDateRange.toDate,
            }]),
        ));

        // Build full column list: selected source columns + calculated fields
        const selectedCalculatedColumns = (cfg.selectedColumns || []).filter((column) =>
          (cfg.calculatedFields || []).some((field) => field.fieldName === column.fieldKey),
        );
        const calcColumns = selectedCalculatedColumns.map((selected) => ({
          ...selected,
          order: selected.order,
        }));
        const selectedCalcNames = new Set(selectedCalculatedColumns.map((column) => column.fieldKey));
        setColumns([
          ...(cfg.selectedColumns || []).filter((column) => !selectedCalcNames.has(column.fieldKey)),
          ...calcColumns,
        ]);
      } catch (err) {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "Failed to load report");
      } finally {
        if (mounted) setLoading(false);
      }
    }
    loadConfig();
    return () => {
      mounted = false;
    };
  }, [reportId, defaultDateRange]);

  useEffect(() => {
    if (!exportSessionKey) return;
    const key = exportSessionKey;
    return subscribeReportExport(key, () => {
      setExportSnapshot({ ...getReportExportSnapshot(key), key });
    });
  }, [exportSessionKey]);

  // Load data
  const handleLoadData = useCallback(
    async (requestedPage = page, clearExcel = true, visitView = filterValues.visitView) => {
      if (!config) return;
      if (clearExcel && exportSessionKey) clearReportExport(exportSessionKey);
      setLoadingData(true);
      setLoadError(null);

      const orientType = sourceKeyToOrientExportType(
        config.primarySource?.sourceKey,
        config.outputSettings?.orientLayout,
      );
      const useOrientApi = isOrientProject(projectCode) && !!orientType;
      const orientProjectId =
        contextProjectId || config.projectId || ORIENT_PROJECT_ID;

      const timeout = setTimeout(() => {
        setLoadError(
          "Still loading… large reports can take a few minutes. Keep waiting or narrow the date range.",
        );
      }, 45000);

      try {
        const result = useOrientApi
          ? await orientReportService.executeReport({
              exportType: orientType,
              projectId: orientProjectId,
              page: requestedPage,
              pageSize,
              fromDate: fromDate || undefined,
              toDate: toDate || undefined,
            })
          : await reportConfigService.executeReport({
              reportId,
              filters: config.primarySource?.sourceKey === "OD_PORTAL_VISITS"
                ? { ...filterValues, visitView } : filterValues,
              page: requestedPage,
              pageSize,
              fromDate: showDateRange ? fromDate || undefined : undefined,
              toDate: showDateRange ? toDate || undefined : undefined,
            });
        clearTimeout(timeout);
        setLoadError(null);
        setData(result.data || []);
        if (result.columns?.length) {
          const calculatedNames = new Set((config.calculatedFields || []).map((field) => field.fieldName));
          const selectedCalculatedColumns = (config.selectedColumns || []).filter((column) =>
            calculatedNames.has(column.fieldKey),
          );
          const seenColumnKeys = new Set<string>();
          setColumns(
            result.columns
              .filter((column) =>
                !calculatedNames.has(column.key) ||
                selectedCalculatedColumns.some((selected) =>
                  selected.fieldKey === column.key && selected.headerName === column.key,
                ),
              )
              .filter((column) => {
                if (seenColumnKeys.has(column.key)) return false;
                seenColumnKeys.add(column.key);
                return true;
              })
              .map((c, i) => {
                const matched = (config.selectedColumns || []).find(
                  (sc) => sc.headerName === c.key,
                );
                return {
                  fieldKey: matched?.fieldKey || `col-${i}`,
                  sourceKey:
                    matched?.sourceKey || config.primarySource?.sourceKey || "",
                  headerName: c.key,
                  order: matched?.order ?? i,
                  fieldType: c.type as ReportSelectedColumn["fieldType"],
                  formatter: matched?.formatter,
                };
              })
              .sort((a, b) => a.order - b.order),
          );
        }
        const meta = "meta" in result ? result.meta : undefined;
        setTotalCount(meta?.totalCount ?? result.totalCount ?? 0);
        setPage(requestedPage);
        setDataLoaded(true);
      } catch (err) {
        clearTimeout(timeout);
        setLoadError(
          err instanceof Error ? err.message : "Failed to load report data",
        );
      } finally {
        setLoadingData(false);
      }
    },
    [config, reportId, filterValues, page, pageSize, fromDate, toDate, showDateRange, projectCode, contextProjectId, exportSessionKey],
  );

  // Handle export — enqueue a job; session poll + banner handle the rest
  const handleExport = useCallback(async () => {
    if (!config || !exportProjectId || !exportSessionKey) return;
    await startReportExport({
      sessionKey: exportSessionKey,
      projectId: exportProjectId,
      reportId,
      filters: filterValues,
      format: config.outputSettings?.fileFormat || "xls",
      fromDate: showDateRange ? fromDate || undefined : undefined,
      toDate: showDateRange ? toDate || undefined : undefined,
      estimatedTotal: totalCount > 0 ? totalCount : undefined,
    });
  }, [config, reportId, filterValues, fromDate, toDate, showDateRange, exportProjectId, exportSessionKey, totalCount]);

  const handleDownloadReady = useCallback(() => {
    if (!exportSessionKey) return;
    downloadReportExport(exportSessionKey);
  }, [exportSessionKey]);

  // Handle page change
  const handlePageChange = useCallback(
    (newPage: number) => {
      handleLoadData(newPage, false);
    },
    [handleLoadData],
  );

  // Update filter value
  const handleFilterChange = useCallback(
    (fieldKey: string, value: unknown) => {
      setFilterValues((prev) => ({ ...prev, [fieldKey]: value }));
    },
    [],
  );

  // ─── Render ───────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-[#ffd5d3] bg-[#fff0ef] p-8 text-center">
        <p className="mb-4 text-sm font-medium text-[#e8382d]">{error || "Report not found"}</p>
        <button
          type="button"
          onClick={() => router.push(baseUrl)}
          className="rounded-lg bg-[#1e5fa8] px-4 py-2 text-sm font-bold text-white hover:bg-[#174d88]"
        >
          Back to Reports
        </button>
      </div>
    );
  }

  const exportBehaviour: string | undefined = config.outputSettings?.exportBehaviour;
  const isDirectExport = exportBehaviour === "direct";
  const exportDisabled =
    exportBehaviour !== "direct" && exportBehaviour !== "both" && !dataLoaded;
  const preparingExport = startingExport || isExportJobInProgress(exportJob?.status);

  return (
    <div className={reportsShell ? "mx-auto max-w-6xl" : "mx-auto max-w-7xl"}>
      {reportsShell?.headerActionsEl
        ? createPortal(
            <Link
              href={`${baseUrl}/${reportId}/edit`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#c8d8eb] bg-white px-3.5 py-2 text-xs font-bold text-[#3a5272] transition hover:border-[#1e5fa8] hover:bg-[#f7fafd] hover:text-[#1e5fa8]"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit Report
            </Link>,
            reportsShell.headerActionsEl,
          )
        : null}

      {!reportsShell ? (
        <div className="mb-6">
          <button
            type="button"
            onClick={() => router.push(baseUrl)}
            className="mb-3 inline-flex items-center gap-2 text-sm font-semibold text-[#3a5272] hover:text-[#1e5fa8]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Reports
          </button>
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#1e5fa8]">Report Viewer</p>
          <h1 className="mt-1 text-2xl font-bold text-[#0c1929]">{config.reportName}</h1>
          {config.description && (
            <p className="mt-1 max-w-3xl text-sm leading-6 text-[#3a5272]">{config.description}</p>
          )}
        </div>
      ) : config.description ? (
        <p className="mb-4 max-w-3xl text-sm leading-6 text-[#3a5272]">
          {config.description}
        </p>
      ) : null}

      {showDateRange && <section className="mb-4 rounded-lg border border-[#dde6f0] bg-white p-4 shadow-[0_2px_8px_rgba(30,95,168,0.08)]">
        <div className="mb-3 flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-[#1e5fa8]" />
          <h3 className="text-sm font-bold text-[#0c1929]">Date Range</h3>
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          {REPORT_DATE_PRESETS.map((preset) => {
            const selected = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={
                  selected
                    ? "rounded-md border border-[#1e5fa8] bg-[#1e5fa8] px-3 py-1.5 text-xs font-bold text-white"
                    : "rounded-md border border-[#c8d8eb] bg-white px-3 py-1.5 text-xs font-bold text-[#3a5272] hover:border-[#1e5fa8] hover:bg-[#f7fafd] hover:text-[#1e5fa8]"
                }
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[180px]">
            <label className="mb-1 block text-xs font-semibold text-[#3a5272]">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => handleFromDateChange(e.target.value)}
              className="w-full rounded-md border border-[#c8d8eb] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
            />
          </div>
          <div className="min-w-[180px]">
            <label className="mb-1 block text-xs font-semibold text-[#3a5272]">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => handleToDateChange(e.target.value)}
              className="w-full rounded-md border border-[#c8d8eb] px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
            />
          </div>
          {(fromDate || toDate) && (
            <button
              type="button"
              onClick={() => {
                if (isOrientProject(projectCode)) {
                  const d = defaultOrientLoadDateRange();
                  setFromDate(d.fromDate);
                  setToDate(d.toDate);
                  setActivePreset("last7");
                } else {
                  clearDateRange();
                }
              }}
              className="rounded-md px-3 py-2 text-xs font-bold text-[#7a95b5] hover:bg-[#f7fafd] hover:text-[#3a5272]"
            >
              {isOrientProject(projectCode) ? "Reset (7 days)" : "Clear"}
            </button>
          )}
        </div>
      </section>}

      {/* Filters */}
      {config.filters && config.filters.length > 0 && (
        <section className="mb-6 rounded-lg border border-[#dde6f0] bg-white p-4 shadow-[0_2px_8px_rgba(30,95,168,0.08)]">
          <div className="mb-3 flex items-center gap-2">
            <Filter className="h-4 w-4 text-[#1e5fa8]" />
            <h3 className="text-sm font-bold text-[#0c1929]">Filters</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {config.filters.map((filter) => (
              <FilterControl
                key={filter.fieldKey}
                filter={filter}
                label={resolveReportFilterLabel(filter, config.selectedColumns)}
                value={filterValues[filter.fieldKey]}
                onChange={(val) => handleFilterChange(filter.fieldKey, val)}
              />
            ))}
          </div>
        </section>
      )}

      {config.primarySource?.sourceKey === "OD_PORTAL_VISITS" && (
        <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Visit report view">
          {([["day", "Day Summary"], ["store", "Store Visits"]] as const).map(([view, label]) => {
            const selected = (filterValues.visitView ?? "day") === view;
            return (
              <button
                key={view}
                type="button"
                aria-pressed={selected}
                disabled={loadingData}
                className={`rounded-md border px-3 py-2 text-sm font-semibold ${selected
                  ? "border-[#1e5fa8] bg-[#f0f6ff] text-[#1e5fa8]"
                  : "border-[#c8d8eb] text-[#3a5272]"}`}
                onClick={() => {
                  if (selected) return;
                  handleFilterChange("visitView", view);
                  setDataLoaded(false);
                  void handleLoadData(1, true, view);
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {/* Actions */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        {!isDirectExport && (
          <button
            type="button"
            onClick={() => handleLoadData(1)}
            disabled={loadingData}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1e5fa8] px-4 py-2 text-sm font-bold text-white hover:bg-[#174d88] disabled:opacity-50"
          >
            {loadingData ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {loadingData ? "Loading…" : "Load"}
          </button>
        )}
        <button
          type="button"
          onClick={handleExport}
          disabled={preparingExport || exportDisabled || !exportProjectId}
          className="inline-flex items-center gap-2 rounded-lg border border-[#c8d8eb] bg-white px-4 py-2 text-sm font-bold text-[#3a5272] hover:bg-[#f7fafd] disabled:opacity-50"
        >
          {preparingExport ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
          {preparingExport ? "Preparing Excel…" : "Export"}
        </button>
      </div>

      <ReportExportBanners
        preparing={preparingExport}
        job={exportJob}
        error={exportError}
        onDownload={handleDownloadReady}
        onRetry={handleExport}
      />

      {/* Error */}
      {loadError && (
        <div className="mb-4 rounded-lg border border-[#ffd5d3] bg-[#fff0ef] p-3 text-sm font-medium text-[#e8382d]">
          {loadError}
        </div>
      )}

      {/* Data Table */}
      {dataLoaded && (
        <ReportDataTable
          columns={columns}
          data={data}
          totalCount={totalCount}
          page={page}
          pageSize={pageSize}
          onPageChange={handlePageChange}
        />
      )}
    </div>
  );
}

// ─── Filter Control Component ─────────────────────────────────────────────────

function FilterControl({
  filter,
  label,
  value,
  onChange,
}: {
  filter: ReportFilter;
  label: string;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  switch (filter.controlType) {
    case "date-range":
      return (
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3a5272]">
            {label}
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={(value as Record<string, string>)?.start || ""}
              onChange={(e) =>
                onChange({ ...(value as Record<string, string>), start: e.target.value })
              }
              className="rounded-md border border-[#c8d8eb] px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
            />
            <input
              type="date"
              value={(value as Record<string, string>)?.end || ""}
              onChange={(e) =>
                onChange({ ...(value as Record<string, string>), end: e.target.value })
              }
              className="rounded-md border border-[#c8d8eb] px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
            />
          </div>
        </div>
      );

    case "numeric-range":
      return (
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3a5272]">
            {label}
          </label>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              placeholder="Min"
              value={(value as Record<string, number>)?.min ?? ""}
              onChange={(e) =>
                onChange({
                  ...(value as Record<string, number>),
                  min: e.target.value ? Number(e.target.value) : undefined,
                })
              }
              className="rounded-md border border-[#c8d8eb] px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
            />
            <input
              type="number"
              placeholder="Max"
              value={(value as Record<string, number>)?.max ?? ""}
              onChange={(e) =>
                onChange({
                  ...(value as Record<string, number>),
                  max: e.target.value ? Number(e.target.value) : undefined,
                })
              }
              className="rounded-md border border-[#c8d8eb] px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
            />
          </div>
        </div>
      );

    case "toggle":
      return (
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3a5272]">
            {label}
          </label>
          <select
            value={value === undefined || value === null ? "all" : String(value)}
            onChange={(e) => {
              if (e.target.value === "all") onChange(undefined);
              else onChange(e.target.value === "true");
            }}
            className="w-full rounded-md border border-[#c8d8eb] px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
          >
            <option value="all">All</option>
            <option value="true">Yes</option>
            <option value="false">No</option>
          </select>
        </div>
      );

    case "text-search":
      return (
        <div>
          <label className="mb-1 block text-xs font-semibold text-[#3a5272]">
            {label}
          </label>
          <input
            type="text"
            placeholder="Search..."
            value={(value as string) || ""}
            onChange={(e) => onChange(e.target.value || undefined)}
            className="w-full rounded-md border border-[#c8d8eb] px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
          />
        </div>
      );

    case "dropdown":
    default:
      return <MultiValueFilterInput label={label} value={value} onChange={onChange} />;
  }
}

// Keeps the text exactly as typed; rebuilding it from the parsed values would drop a
// trailing space or comma on every keystroke ("Modern Retail" → "ModernRetail").
function MultiValueFilterInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const [text, setText] = useState(() => formatMultiValueText(value));
  const [syncedValue, setSyncedValue] = useState(value);

  // Pick up a value changed from outside (e.g. a reset) without disturbing what is being typed.
  if (value !== syncedValue) {
    setSyncedValue(value);
    if (!isSameFilterValue(text, value)) setText(formatMultiValueText(value));
  }

  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-[#3a5272]">{label}</label>
      <input
        type="text"
        placeholder="Type values, separate with commas"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          const values = parseMultiValueText(e.target.value);
          onChange(values.length ? values : undefined);
        }}
        className="w-full rounded-md border border-[#c8d8eb] px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
      />
    </div>
  );
}
