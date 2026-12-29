"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, Download, Filter, Loader2, Play } from "lucide-react";
import { useProjectContext } from "@/lib/project-admin/project-context";
import { ushaCustomReportService, type UshaActiveUsersMetadata, type UshaActiveUsersResult, type UshaActiveUsersFilters } from "@/lib/api/custom-reports/usha-custom/usha-custom-report-service";
import type { ReportSelectedColumn } from "@/lib/api/report-config-service";
import { ReportDataTable } from "../../report-view/report-data-table";

const emptyFilters = { search: "", designation: "", region: "" };
const fields = [
  ["employeeId", "Employee ID"],
  ["employeeName", "Name"],
  ["designation", "Designation"],
  ["region", "Region"],
  ["joiningDate", "Joining Date"],
  ["status", "Month-End Status"],
] as const;
const columns: ReportSelectedColumn[] = fields.map(([fieldKey, headerName], order) => ({
  fieldKey, headerName, order, sourceKey: "USHA_MONTHLY_ACTIVE_USERS", fieldType: "TXT",
}));
const panel = "mb-4 rounded-lg border border-[#dde6f0] bg-white p-4 shadow-[0_2px_8px_rgba(30,95,168,0.08)]";
const label = "mb-1 block text-xs font-semibold text-[#3a5272]";
const control = "w-full rounded-md border border-[#c8d8eb] px-2 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#ddeeff]";
const selectControl = control + " bg-white text-[#0c1929] [&>option]:bg-white [&>option]:text-[#0c1929]";
const ready = (value: UshaActiveUsersMetadata | null) => value?.status === "ready" || value?.status === "incomplete";

export function UshaActiveUsersReport() {
  const { projectId } = useProjectContext();
  return <ReportContent key={projectId} projectId={projectId} />;
}

function ReportContent({ projectId }: { projectId: string }) {
  const [filters, setFilters] = useState<UshaActiveUsersFilters>(emptyFilters);
  const [metadata, setMetadata] = useState<UshaActiveUsersMetadata | null>(null);
  const [data, setData] = useState<UshaActiveUsersResult | null>(null);
  const [loadingMetadata, setLoadingMetadata] = useState(true);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    ushaCustomReportService.metadata(projectId)
      .then(result => { if (!cancelled) setMetadata(result); })
      .catch(err => { if (!cancelled) setError(err instanceof Error ? err.message : "Unable to load report details"); })
      .finally(() => { if (!cancelled) setLoadingMetadata(false); });
    return () => { cancelled = true; ++requestId.current; };
  }, [projectId]);

  function updateFilters(next: UshaActiveUsersFilters) {
    setFilters(next);
    setData(null);
    setError("");
  }

  async function load(page = 1, snapshotId?: string) {
    if (!projectId || loading || exporting) return;
    const request = ++requestId.current;
    setLoading(true);
    setError("");
    if (page === 1 && !snapshotId) setData(null);
    try {
      const result = await ushaCustomReportService.activeUsers(projectId, filters, page, snapshotId);
      if (request !== requestId.current) return;
      setMetadata(result);
      setData(ready(result) ? result : null);
    } catch (err) {
      if (request === requestId.current) {
        setData(null);
        setError(err instanceof Error ? err.message : "Unable to load report");
      }
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }

  async function exportReport() {
    if (!projectId || !metadata?.snapshotId || !ready(metadata) || exporting || loading) return;
    setExporting(true);
    setError("");
    try {
      const blob = await ushaCustomReportService.export(projectId, filters, metadata.snapshotId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `USHA_Monthly_Active_Users_${metadata.month}${metadata.status === "incomplete" ? "_Incomplete" : ""}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      const status = (err as { status?: number })?.status;
      setError(status === 409 ? "The report snapshot has changed. Load the report again before exporting." : err instanceof Error ? err.message : "Unable to export report");
    } finally { setExporting(false); }
  }

  const busy = loading || exporting;
  return (
    <div className="mx-auto max-w-6xl">
      <p className="mb-4 max-w-3xl text-sm leading-6 text-[#3a5272]">USHA users active on the last day of the previous month.</p>
      <section className={panel}>
        <div className="mb-3 flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-[#1e5fa8]" />
          <h3 className="text-sm font-bold text-[#0c1929]">Reporting Period</h3>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[180px]"><label className={label} htmlFor="usha-from">From Date</label><input id="usha-from" type="date" value={metadata ? `${metadata.month}-01` : ""} readOnly className={control + " bg-[#f4f7fb]"} /></div>
          <div className="min-w-[180px]"><label className={label} htmlFor="usha-to">To Date</label><input id="usha-to" type="date" value={metadata?.cutoff || ""} readOnly className={control + " bg-[#f4f7fb]"} /></div>
        </div>
        {metadata && ready(metadata) && <p className="mt-3 text-xs text-[#3a5272]">{metadata.status === "incomplete" ? "Eligible active users" : "Total active users"}: <strong>{metadata.total}</strong>{metadata.excluded !== undefined && <> · Evaluated: {metadata.total + metadata.excluded + metadata.unresolved} · Excluded: {metadata.excluded} · Unresolved: {metadata.unresolved}</>}{metadata.generatedAt && <> · Generated: {new Date(metadata.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST. Name and region are captured at generation.</>}</p>}
      </section>

      <section className={panel + " mb-6"}>
        <div className="mb-3 flex items-center gap-2">
          <Filter className="h-4 w-4 text-[#1e5fa8]" />
          <h3 className="text-sm font-bold text-[#0c1929]">Filters</h3>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div><label className={label} htmlFor="usha-search">Employee ID or Name</label><input id="usha-search" type="text" className={control} disabled={busy} maxLength={150} value={filters.search} placeholder="Search..." onChange={e => updateFilters({ ...filters, search: e.target.value })} /></div>
          <div><label className={label} htmlFor="usha-designation">Designation</label><select id="usha-designation" className={selectControl} style={{ colorScheme: "light" }} disabled={busy} value={filters.designation} onChange={e => updateFilters({ ...filters, designation: e.target.value })}><option value="">All</option>{metadata?.designations.map(value => <option key={value}>{value}</option>)}</select></div>
          <div><label className={label} htmlFor="usha-region">Region</label><select id="usha-region" className={selectControl} style={{ colorScheme: "light" }} disabled={busy} value={filters.region} onChange={e => updateFilters({ ...filters, region: e.target.value })}><option value="">All</option>{metadata?.regions.map(value => <option key={value}>{value}</option>)}</select></div>
        </div>
      </section>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => void load()} disabled={busy || loadingMetadata || !projectId} className="inline-flex items-center gap-2 rounded-lg bg-[#1e5fa8] px-4 py-2 text-sm font-bold text-white hover:bg-[#174d88] disabled:opacity-50">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}{loading ? "Loading..." : "Load"}
        </button>
        <button type="button" onClick={() => void exportReport()} disabled={busy || !metadata?.snapshotId || !ready(metadata)} className="inline-flex items-center gap-2 rounded-lg border border-[#c8d8eb] bg-white px-4 py-2 text-sm font-bold text-[#3a5272] hover:bg-[#f7fafd] disabled:opacity-50">
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{exporting ? "Preparing Excel..." : "Export"}
        </button>
        <button type="button" disabled={busy} onClick={() => updateFilters(emptyFilters)} className="rounded-md px-3 py-2 text-xs font-bold text-[#7a95b5] hover:bg-[#f7fafd] hover:text-[#3a5272]">Reset Filters</button>
      </div>

      {error && <div role="alert" className="mb-4 rounded-lg border border-[#ffd5d3] bg-[#fff0ef] p-3 text-sm font-medium text-[#e8382d]">{error}</div>}
      {metadata && !ready(metadata) && <div role="status" className="mb-4 rounded-lg border border-[#dde6f0] bg-white p-4 text-sm text-[#3a5272]">{metadata.status === "failed" ? "Generation failed. Click Load to retry." : metadata.pendingReason === "generating" ? "The monthly snapshot is being generated. Click Load again when it finishes." : "The monthly snapshot has not been generated yet. Click Load to generate it from User Master."}</div>}
      {loadingMetadata && <p role="status" className="text-sm text-[#3a5272]">Loading report details...</p>}
      {data && <ReportDataTable columns={columns} data={data.rows.map(row => Object.fromEntries(fields.map(([key, header]) => [header, row[key]])))} totalCount={data.filteredTotal} page={data.page} pageSize={data.pageSize} onPageChange={page => void load(page, data.snapshotId)} />}
    </div>
  );
}
