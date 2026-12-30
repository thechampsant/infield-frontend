"use client";

import { ExpenseDrawer } from "./expense-drawer";
import pills from "./claim-pills.module.css";
import css from "./claim-tracking-page.module.css";
import Link from "next/link";
import { ChevronDown, Download } from "lucide-react";
import { useEffect, useState } from "react";
import {
  canRequestClaimTracking,
  CLAIM_REPORT_KINDS,
  ORIENT_CLAIM_REPORTS,
  orientClaimTrackingService,
  type ClaimReportKind,
  type ClaimTrackingDetails,
  type ClaimTrackingRow,
} from "@/lib/api/orient-claim-tracking-service";
import { useOptionalReportsShell } from "../reports-shell";

const PAGE_SIZE = 50;
const STATUSES = [
  ["", "All"],
  ["Submitted", "Submitted"],
  ["Under_Review", "Under review"],
  ["Pending L1", "Pending L1"],
  ["Pending L2", "Pending L2"],
  ["Moved to L2", "Moved to L2"],
  ["With Project Admin", "With Project Admin"],
  ["Pending Finance validation", "With Finance"],
  ["Approved", "Approved"],
  ["Validated", "Validated"],
  ["Settled", "Settled"],
  ["Rejected", "Rejected"],
  ["Auto-rejected", "Auto-rejected"],
  ["Withdrawn", "Withdrawn"],
] as const;

const MISSING = "—";
const DATE = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const SHORT_DATE = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const REPORT_YEAR = new Intl.DateTimeFormat("en-IN", { year: "numeric", timeZone: "Asia/Kolkata" });
const TIME = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
const MONEY = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const NUMBER = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

function displayDate(value?: string | null, withTime = false) {
  if (!value) return MISSING;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return MISSING;
  const calendarDate = REPORT_YEAR.format(date) === REPORT_YEAR.format(Date.now()) ? SHORT_DATE.format(date) : DATE.format(date);
  return withTime ? `${calendarDate}, ${TIME.format(date)}` : calendarDate;
}

function distance(value: number | null) {
  return value == null ? MISSING : `${NUMBER.format(value)} km`;
}

function statusTone(status: string) {
  switch (status) {
    case "Pending L1":
    case "Pending L2": return css.statusPending;
    case "Moved to L2":
    case "With Project Admin": return css.statusEscalated;
    case "Rejected":
    case "Auto-rejected": return css.statusRejected;
    case "Settled": return css.statusSettled;
    case "Validated": return css.statusValidated;
    case "Withdrawn": return css.statusWithdrawn;
    default: return css.statusFinance;
  }
}

function StatusChip({ status }: { status: string }) {
  return <span className={`${css.statusChip} ${statusTone(status)}`}>
    <span className={css.statusDot} aria-hidden="true" /><span>{status === "Under_Review" ? "Under review" : status}</span>
  </span>;
}

function Payout({ row }: { row: ClaimTrackingRow }) {
  return <div className={css.payout}>
    {row.validatedAt ? <span>{displayDate(row.validatedAt)}</span> : row.payoutDate ? null : MISSING}
    {row.validatedAt && row.payoutDate && <span aria-hidden="true">·</span>}
    {row.payoutDate && <strong className="text-emerald-800">paid {displayDate(row.payoutDate)}</strong>}
  </div>;
}

function ClaimDetail({ row, projectId, kind, onClose }: {
  row: ClaimTrackingRow;
  projectId: string;
  kind: ClaimReportKind;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<ClaimTrackingDetails>();
  const [error, setError] = useState("");

  useEffect(() => {
    const request = new AbortController();
    orientClaimTrackingService.detail(projectId, kind, row.id, request.signal)
      .then(setDetail)
      .catch(() => { if (!request.signal.aborted) setError("Could not load approval history."); });
    return () => request.abort();
  }, [projectId, kind, row.id]);

  return <ExpenseDrawer row={detail ?? row} detail={detail} kind={kind} error={error} onClose={onClose} />;
}

export function ClaimTrackingPage({ kind }: { kind: ClaimReportKind }) {
  const shell = useOptionalReportsShell();
  if (!shell?.projectId) return <p role="status">Loading project…</p>;
  if (!canRequestClaimTracking(shell.projectId)) return <p role="alert">This report is available for Orient.</p>;
  return <ClaimTrackingReport key={`${shell.projectId}/${kind}`} projectId={shell.projectId} kind={kind} base={shell.baseUrl} />;
}

function ClaimTrackingReport({ projectId, kind, base }: { projectId: string; kind: ClaimReportKind; base: string }) {
  const visit = kind === "visit-claims";
  const [designationId, setDesignation] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState<Awaited<ReturnType<typeof orientClaimTrackingService.list>>>();
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<ClaimTrackingRow>();

  useEffect(() => {
    const request = new AbortController();
    orientClaimTrackingService.list(projectId, kind, { designationId, status }, page, request.signal)
      .then((result) => { if (!request.signal.aborted) setData(result); })
      .catch((err: unknown) => {
        if (!request.signal.aborted) setError(err instanceof Error ? err.message : "Could not load the report.");
      })
      .finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [projectId, kind, designationId, status, page, reload]);

  function changePage(nextPage: number) {
    setError("");
    setLoading(true);
    setPage(nextPage);
  }

  async function download() {
    setExporting(true);
    setExportError("");
    try {
      const blob = await orientClaimTrackingService.download(projectId, kind, { designationId, status });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `orient-${kind}-report.xlsx`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch {
      setExportError("Could not download Excel. Try again.");
    } finally {
      setExporting(false);
    }
  }

  const columns = [
    { label: "Claim ID", width: visit ? 13 : 14 },
    { label: "Employee", width: visit ? 19 : 20 },
    ...(!visit ? [{ label: "Type", width: 11 }] : []),
    { label: "Claim Date", width: 7 },
    { label: "Submission Time", width: visit ? 10 : 11 },
    ...(visit ? [{ label: "Distance", width: 7 }, { label: "Claimable Distance", width: 9 }] : []),
    { label: "Amount", width: 7 },
    { label: "Status", width: 14 },
    { label: "With", width: visit ? 7 : 8 },
    { label: "Validated · Payout", width: visit ? 7 : 8 },
  ];
  const totalCount = data?.totalCount ?? 0;
  const pageCount = Math.ceil(totalCount / PAGE_SIZE);
  return (
    <section className={css.report} aria-label={ORIENT_CLAIM_REPORTS[kind].title}>
      <header className={css.heading}>
        <div>
          <p className={css.eyebrow}>Reports</p>
          <h1>{visit ? "Visit Claims Report" : "Claims Report"}</h1>
          <p className={css.description}>{ORIENT_CLAIM_REPORTS[kind].description}</p>
        </div>
        <button type="button" onClick={download} disabled={loading || exporting || Boolean(error)}
          className={`claim-control ${css.download}`}>
          <Download size={15} aria-hidden="true" />{exporting ? "Preparing Excel…" : "Download Excel"}
        </button>
      </header>
      {exportError && <p role="alert" className="mb-4 text-sm text-red-800">{exportError}</p>}
      <nav aria-label="Claim reports" className={css.reportTabs}>
        {CLAIM_REPORT_KINDS.map((report) => <Link key={report} href={`${base}/${report}`}
          aria-current={report === kind ? "page" : undefined}
          className={css.reportTab}>
          {ORIENT_CLAIM_REPORTS[report].title}
        </Link>)}
      </nav>
      {data && <div role="group" aria-label="Claim status" className={css.statuses}>
        {STATUSES.filter(([value]) => {
          if (value === "With Project Admin") return data.showProjectAdmin;
          if (value === "Submitted" || value === "Under_Review" || value === "Approved") {
            return status === value || Boolean(data.counts[value]);
          }
          return true;
        }).map(([value, label]) => (
          <button key={label} type="button" aria-pressed={status === value}
            className={`claim-control ${pills.pill}`}
            onClick={() => { if (status !== value) { changePage(1); setStatus(value); } }}>
            {label}<span className={pills.count}>{data.counts[value || "all"] ?? 0}</span>
          </button>
        ))}
      </div>}
      {data && <div className={css.filters}>
        <label htmlFor="claim-report-designation">Designation</label>
        <div className={css.selectWrap}><select id="claim-report-designation" value={designationId}
          onChange={(event) => { changePage(1); setDesignation(event.target.value); }}
          className={css.select}>
          <option value="">All designations</option>
          {data.designations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select><ChevronDown size={13} aria-hidden="true" /></div>
      </div>}
      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        {error} <button type="button" className="claim-control ml-2 cursor-pointer font-bold underline" onClick={() => { changePage(page); setReload(reload + 1); }}>Retry</button>
      </div> : <div role="region" aria-label={`${ORIENT_CLAIM_REPORTS[kind].title} table`} tabIndex={0} aria-busy={loading} className={css.tableWrap}>
        <table className={`${css.table} ${visit ? css.visitTable : ""}`} aria-label={ORIENT_CLAIM_REPORTS[kind].title}>
          <colgroup>{columns.map(({ label, width }) => <col key={label} style={{ width: `${width}%` }} />)}</colgroup>
          <thead>
            <tr>{columns.map(({ label }) => <th key={label} scope="col" className={label === "Amount" ? css.amount : undefined}>{label}</th>)}</tr>
          </thead>
          <tbody>
            {loading ? <tr><td colSpan={columns.length} className="p-8 text-center" role="status">Loading claims…</td></tr>
              : data?.rows.length ? data.rows.map((row) => <tr key={row.id} className={css.row} onClick={() => setSelected(row)}>
                <td><button type="button" className={`claim-control ${css.claimLink}`}
                  title={row.claimId ?? undefined}
                  aria-label={`View claim ${row.claimId ?? row.employee}`}
                  onClick={(event) => { event.stopPropagation(); setSelected(row); }}>{row.claimId ?? MISSING}</button></td>
                <td><div className={css.employee}>
                  <span aria-hidden="true" className={css.avatar}>{row.employee.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() || MISSING}</span>
                  <div><strong>{row.employee || MISSING}</strong>
                    {[row.employeeId, row.designation].some(Boolean) && <small>{[row.employeeId, row.designation].filter(Boolean).join(" · ")}</small>}</div>
                </div></td>
                {!visit && <td>{row.claimType ?? MISSING}</td>}
                <td className="font-semibold">{displayDate(row.claimDate)}</td>
                <td>{displayDate(row.submissionTime, true)}</td>
                {visit && <><td>{distance(row.distanceKm)}</td><td>{distance(row.claimableDistanceKm)}</td></>}
                <td className={css.amount}><strong>{row.amount == null ? MISSING : MONEY.format(row.amount)}</strong></td>
                <td><StatusChip status={row.status} /></td>
                <td>{row.holder ?? MISSING}</td>
                <td><Payout row={row} /></td>
              </tr>) : <tr><td colSpan={columns.length} className="p-8 text-center text-[#3a5272]">No claims with this status</td></tr>}
          </tbody>
        </table>
      </div>}
      {!error && pageCount > 1 && <nav aria-label="Report pages" className="mt-3 flex items-center justify-end gap-3 text-sm">
        <button className={`claim-control ${css.reportTab}`} type="button" disabled={loading || page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
        <span>Page {page} of {pageCount}</span>
        <button className={`claim-control ${css.reportTab}`} type="button" disabled={loading || page >= pageCount} onClick={() => changePage(page + 1)}>Next</button>
      </nav>}
      {selected && <ClaimDetail key={selected.id} row={selected} projectId={projectId} kind={kind} onClose={() => setSelected(undefined)} />}
    </section>
  );
}
