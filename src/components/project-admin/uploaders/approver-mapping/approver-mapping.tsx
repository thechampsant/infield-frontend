"use client";

import { useEffect, useState } from "react";
import { Download, RefreshCw, Search } from "lucide-react";
import { formatApiError } from "@/lib/api";
import {
  approverMappingService, type MappingCoverage, type MappingFilter, type MappingGap, type MappingPage,
} from "@/lib/api/approver-mapping-service";
import { downloadBlob } from "@/lib/api/upload-audit-service";
import { UploadAuditHistoryButton } from "../upload-audit-history";
import { lastUpdated } from "./mapping-card";
import { MappingUpload } from "./mapping-upload";
import styles from "./mapping.module.css";

const cards = [
  ["activeEmployees", "Active employees"], ["BOTH", "L1 + L2 mapped"],
  ["L1_ONLY", "L1 only"], ["L2_ONLY", "L2 only"], ["NEITHER", "Neither mapped"],
] as const;
const filters = [["ALL", "All"], ["NO_L2", "No L2"], ["NO_L1", "No L1"], ["NEITHER", "Neither"]] as const;

export function CoverageCards({ coverage, exporting, onExport }: {
  coverage?: MappingCoverage; exporting?: MappingGap; onExport: (gap: MappingGap) => void;
}) {
  return (
    <section className={styles.cards} aria-label="Mapping coverage">
      {cards.map(([key, title]) => {
        const count = coverage?.[key];
        const outcomes = key === "activeEmployees" ? [] : Object.entries(coverage?.outcomes[key] ?? {});
        return (
          <div className={styles.metric} key={key}>
            <strong>{title}</strong>
            <b>{count?.toLocaleString("en-IN") ?? "—"}</b>
            <div>{key === "activeEmployees" ? "In claim configurations" :
              outcomes.map(([route, n]) => <div key={route}>{outcomes.length > 1 && n + " · "}{route}</div>)}</div>
            {key !== "activeEmployees" && key !== "BOTH" &&
              <button disabled={!count || !!exporting} onClick={() => onExport(key)}>
                <Download size={13} /> {exporting === key ? "Exporting…" : "Export list"}
              </button>}
          </div>
        );
      })}
    </section>
  );
}

export function MappingTable({ items }: Pick<MappingPage, "items">) {
  if (!items.length) return <p className={styles.empty}>No employees match this view.</p>;
  return (
    <div className={styles.scroll}>
      <table aria-label="Current mappings">
        <thead><tr>{["Employee", "Designation", "Configuration", "L1 · Reportee Map", "L2 · Approver Mapping", "Claims go", "Status"]
          .map(h => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{items.map(({ employee, designation, configuration, l1, l2, claimsGo, status }) => (
          <tr key={employee.id}>
            <td><strong>{employee.name}</strong><small>{employee.employeeCode}</small></td>
            <td>{designation || "—"}</td><td>{configuration ?? "—"}</td>
            <td>{l1?.name ?? "—"}</td><td>{l2?.name ?? "—"}</td><td>{claimsGo}</td>
            <td><span className={styles.status} data-state={status}>{status}</span></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

export function ApproverMapping({ projectId }: { projectId: string }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<MappingFilter>("ALL");
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [history, setHistory] = useState(0);
  const [result, setResult] = useState<MappingPage>();
  const requestKey = JSON.stringify([projectId, page, filter, query, revision]);
  const [loadedKey, setLoadedKey] = useState("");
  const loading = loadedKey !== requestKey;
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState<MappingGap>();
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      if (query !== search.trim()) {
        setQuery(search.trim());
        setPage(1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [search, query]);

  useEffect(() => {
    let active = true;
    approverMappingService.list(projectId, page, filter, query).then(data => {
      if (!active) return;
      const last = Math.max(1, data.pagination.totalPages);
      if (page > last) { setPage(last); return; }
      setError("");
      setResult(data);
      setLoadedKey(requestKey);
    }).catch(err => {
      if (!active) return;
      setError(formatApiError(err, "Could not load approver mappings."));
      setResult(undefined);
      setLoadedKey(requestKey);
    });
    return () => { active = false; };
  }, [projectId, page, filter, query, requestKey]);

  async function exportGap(gap: MappingGap) {
    setExporting(gap);
    setExportError("");
    try {
      downloadBlob(await approverMappingService.download(projectId, gap), "approver-mapping-" + gap + ".xlsx");
    } catch (err) {
      setExportError(formatApiError(err, "Could not export the list."));
    } finally {
      setExporting(undefined);
    }
  }

  const meta = result?.pagination;
  const updated = result?.coverage.updatedAt;
  return (
    <div className={styles.page}>
      <div className={styles.heading}>
        <div>
          <h1 className="pa-page-title">Approver Mapping</h1>
          <p>Map employees to approvers outside the reporting line. Levels set to Approver Mapping use this list. L1 comes from the Reportee Map.</p>
        </div>
        <div className="pa-actions">
          {updated && <span>Updated {lastUpdated(updated)}</span>}
          <UploadAuditHistoryButton projectId={projectId} kinds={["approver-mapping"]} refreshToken={history} />
          <button className="btn btn-secondary" disabled={loading} onClick={() => setRevision(n => n + 1)}>
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>
      {error && !loading && <div role="alert" className={styles.error}>{error} Use Refresh to retry.</div>}
      <CoverageCards coverage={result?.coverage} exporting={exporting} onExport={exportGap} />
      {exportError && <div role="alert" className={styles.error}>{exportError}</div>}
      <MappingUpload projectId={projectId} onComplete={saved => {
        setHistory(n => n + 1);
        if (saved) {
          setExportError("");
          setResult(undefined);
          setRevision(n => n + 1);
        }
      }} />
      <section className={styles.panel} aria-busy={loading}>
        <div className={styles.heading}>
          <h2>Current mappings {meta && <small>({meta.totalCount.toLocaleString("en-IN")})</small>}</h2>
          <label className={styles.search}>
            <Search size={16} />
            <input type="search" aria-label="Search by employee or code" placeholder="Employee name or code"
              value={search} onChange={e => setSearch(e.target.value)} />
          </label>
        </div>
        <div className={styles.filters} role="group" aria-label="Filter mappings">
          {filters.map(([key, label]) => <button key={key} aria-pressed={filter === key}
            onClick={() => { setFilter(key); setPage(1); }}>{label}</button>)}
        </div>
        <p>Coverage counts employees in claim configurations. The table also includes employees without a configuration. “Claims go” follows each configuration’s selected source.</p>
        {loading ? <p role="status">Loading mappings…</p> : result && <MappingTable items={result.items} />}
        {meta && meta.totalPages > 1 && (
          <div className={styles.pager}>
            <button className="btn btn-secondary" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            Page {page} of {meta.totalPages}
            <button className="btn btn-secondary" disabled={loading || page >= meta.totalPages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        )}
      </section>
    </div>
  );
}
