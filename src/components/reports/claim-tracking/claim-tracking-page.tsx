"use client";

import { ExpenseDrawer } from "./expense-drawer";
import Link from "next/link";
import { Download, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
const TIME = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
const MONEY = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const NUMBER = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });

function displayDate(value?: string | null, withTime = false) {
  if (!value) return MISSING;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return MISSING;
  return withTime ? `${DATE.format(date)}, ${TIME.format(date)}` : DATE.format(date);
}

function distance(value: number | null) {
  return value == null ? MISSING : `${NUMBER.format(value)} km`;
}

function statusTone(status: string) {
  switch (status) {
    case "Pending L1":
    case "Pending L2": return "border-amber-200 bg-amber-50 text-amber-900";
    case "Moved to L2":
    case "With Project Admin": return "border-orange-200 bg-orange-50 text-orange-900";
    case "Rejected":
    case "Auto-rejected": return "border-red-200 bg-red-50 text-red-800";
    case "Settled": return "border-emerald-200 bg-emerald-50 text-emerald-900";
    case "Withdrawn": return "border-slate-200 bg-slate-100 text-slate-700";
    default: return "border-blue-200 bg-blue-50 text-blue-900";
  }
}

function StatusChip({ status }: { status: string }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-semibold ${statusTone(status)}`}>
    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />{status === "Under_Review" ? "Under review" : status}
  </span>;
}

function Payout({ row }: { row: ClaimTrackingRow }) {
  return <>{row.validatedAt ? displayDate(row.validatedAt) : row.payoutDate ? null : MISSING}
    {row.payoutDate && <>{row.validatedAt && " · "}<strong className="text-emerald-800">paid {displayDate(row.payoutDate)}</strong></>}
  </>;
}

function ClaimDetail({ row, projectId, kind, onClose }: {
  row: ClaimTrackingRow;
  projectId: string;
  kind: ClaimReportKind;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [detail, setDetail] = useState<ClaimTrackingDetails>();
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    const request = new AbortController();
    orientClaimTrackingService.detail(projectId, kind, row.id, request.signal)
      .then(setDetail)
      .catch(() => { if (!request.signal.aborted) setError("Could not load approval history."); });
    return () => request.abort();
  }, [projectId, kind, row.id]);

  if (kind === "claims") {
    return <ExpenseDrawer dialog={dialog} row={detail ?? row} detail={detail} error={error} onClose={onClose} />;
  }

  const fields = [
    ["Designation", row.designation ?? MISSING],
    ["Claim Date", displayDate(row.claimDate)],
    ["Submission Time", displayDate(row.submissionTime, true)],
    ["Amount", row.amount == null ? MISSING : MONEY.format(row.amount)],
    ["With", row.holder ?? MISSING],
    ["Validated · Payout", <Payout key="payout" row={row} />],
    ...(kind === "visit-claims" ? [
      ["Distance", distance(row.distanceKm)],
      ["Claimable Distance", distance(row.claimableDistanceKm)],
    ] : []),
    ...(detail?.payoutReference ? [["Payout Reference", detail.payoutReference]] : []),
    ...(detail?.rejectionStage ? [["Rejection Stage", detail.rejectionStage]] : []),
  ];
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="claim-report-detail-title"
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-none w-full max-w-xl border-l border-slate-200 bg-white p-0 text-[#0c1929] shadow-xl backdrop:bg-slate-900/40"
    >
      <header className="sticky top-0 flex items-start justify-between gap-4 border-b border-slate-200 bg-white p-6">
        <div>
          <h2 id="claim-report-detail-title" className="text-xl font-bold">{row.claimId || row.claimType || "Claim details"}</h2>
          <p className="mt-1 text-sm text-slate-600">{[row.employee, row.employeeId].filter(Boolean).join(" · ")}</p>
        </div>
        <button type="button" aria-label="Close claim details" autoFocus onClick={() => dialog.current?.close()} className="rounded-md p-2 hover:bg-slate-100">
          <X className="h-5 w-5" />
        </button>
      </header>
      <div className="space-y-6 p-6">
        <StatusChip status={row.status} />
        <dl className="grid grid-cols-2 gap-4 text-sm">
          {fields.map(([label, value]) => <div key={String(label)}><dt className="text-slate-600">{label}</dt><dd className="font-medium">{value}</dd></div>)}
        </dl>
        <section aria-labelledby="claim-report-history">
          <h3 id="claim-report-history" className="mb-3 font-bold">Approval history</h3>
          {error ? <p role="alert" className="text-sm text-red-800">{error}</p>
            : !detail ? <p role="status" className="text-sm text-slate-600">Loading approval history…</p>
            : !detail.history.length ? <p className="text-sm text-slate-600">No approval history</p>
            : <ol className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                {detail.history.map((entry, index) => <li key={index} className="p-3 text-sm">
                  <p className="font-semibold">{[entry.stage, entry.action].filter(Boolean).join(" · ")}</p>
                  <p className="mt-1 text-slate-600">{[entry.actor, displayDate(entry.timestamp, true)].filter(Boolean).join(" · ")}</p>
                  {entry.remarks && <p className="mt-1 whitespace-pre-wrap">{entry.remarks}</p>}
                </li>)}
              </ol>}
        </section>
      </div>
    </dialog>
  );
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

  const headers = [
    "Claim ID", "Employee", ...(!visit ? ["Type"] : []), "Claim Date", "Submission Time",
    ...(visit ? ["Distance", "Claimable Distance"] : []), "Amount", "Status", "With", "Validated · Payout",
  ];
  const totalCount = data?.totalCount ?? 0;
  const pageCount = Math.ceil(totalCount / PAGE_SIZE);
  return (
    <div className="mx-auto max-w-screen-2xl text-[#0c1929]">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[#3a5272]">{ORIENT_CLAIM_REPORTS[kind].description}</p>
        <button type="button" onClick={download} disabled={loading || exporting || Boolean(error)}
          className="inline-flex items-center gap-2 rounded-lg bg-[#1e5fa8] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#174d88] disabled:opacity-50">
          <Download className="h-4 w-4" />{exporting ? "Preparing Excel…" : "Download Excel"}
        </button>
      </div>
      {exportError && <p role="alert" className="mb-4 text-sm text-red-800">{exportError}</p>}
      <nav aria-label="Claim reports" className="mb-3 flex flex-wrap gap-2 border-b border-[#dde6f0] pb-3">
        {CLAIM_REPORT_KINDS.map((report) => <Link key={report} href={`${base}/${report}`}
          aria-current={report === kind ? "page" : undefined}
          className={`rounded-lg border px-3 py-2 text-sm font-semibold ${report === kind ? "border-[#1e5fa8] bg-blue-50 text-[#1e5fa8]" : "border-[#dde6f0] bg-white text-[#3a5272]"}`}>
          {ORIENT_CLAIM_REPORTS[report].title}
        </Link>)}
      </nav>
      {data && <div role="group" aria-label="Claim status" className="mb-3 flex flex-wrap gap-2">
        {STATUSES.filter(([value]) => value !== "With Project Admin" || data.showProjectAdmin).map(([value, label]) => (
          <button key={label} type="button" aria-pressed={status === value}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold ${status === value ? "border-[#1e5fa8] bg-[#1e5fa8] text-white" : "border-[#dde6f0] bg-white text-[#3a5272]"}`}
            onClick={() => { if (status !== value) { changePage(1); setStatus(value); } }}>
            {label}<span className="rounded-full bg-current/10 px-1.5 text-xs">{data.counts[value || "all"] ?? 0}</span>
          </button>
        ))}
      </div>}
      {data && <div className="mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-[#dde6f0] bg-white p-3">
        <label htmlFor="claim-report-designation" className="text-sm font-semibold text-[#3a5272]">Designation</label>
        <select id="claim-report-designation" value={designationId}
          onChange={(event) => { changePage(1); setDesignation(event.target.value); }}
          className="min-w-48 rounded-md border border-[#dde6f0] bg-white px-3 py-2 text-sm">
          <option value="">All designations</option>
          {data.designations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>}
      {error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
        {error} <button type="button" className="ml-2 font-bold underline" onClick={() => { changePage(page); setReload(reload + 1); }}>Retry</button>
      </div> : <div aria-busy={loading} className="overflow-x-auto rounded-xl border border-[#dde6f0] bg-white shadow-sm">
        <table className="w-full min-w-max text-left text-sm">
          <thead className="bg-[#f4f7fb] text-xs font-bold uppercase tracking-wide text-[#3a5272]">
            <tr>{headers.map((header) => <th key={header} scope="col" className="px-4 py-3">{header}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-[#dde6f0]">
            {loading ? <tr><td colSpan={headers.length} className="p-8 text-center" role="status">Loading claims…</td></tr>
              : data?.rows.length ? data.rows.map((row) => <tr key={row.id} className="cursor-pointer hover:bg-blue-50/60" onClick={() => setSelected(row)}>
                <td className="px-4 py-3"><button type="button" className="max-w-36 break-all text-left font-bold text-[#1e5fa8] hover:underline"
                  aria-label={`View claim ${row.claimId ?? row.employee}`}
                  onClick={(event) => { event.stopPropagation(); setSelected(row); }}>{row.claimId ?? MISSING}</button></td>
                <td className="px-4 py-3"><p className="font-semibold">{row.employee || MISSING}</p>
                  {[row.employeeId, row.designation].some(Boolean) && <p className="text-xs text-[#3a5272]">{[row.employeeId, row.designation].filter(Boolean).join(" · ")}</p>}</td>
                {!visit && <td className="px-4 py-3">{row.claimType ?? MISSING}</td>}
                <td className="px-4 py-3 whitespace-nowrap">{displayDate(row.claimDate)}</td>
                <td className="px-4 py-3 whitespace-nowrap">{displayDate(row.submissionTime, true)}</td>
                {visit && <><td className="px-4 py-3 whitespace-nowrap">{distance(row.distanceKm)}</td><td className="px-4 py-3 whitespace-nowrap">{distance(row.claimableDistanceKm)}</td></>}
                <td className="px-4 py-3 font-bold">{row.amount == null ? MISSING : MONEY.format(row.amount)}</td>
                <td className="px-4 py-3"><StatusChip status={row.status} /></td>
                <td className="px-4 py-3">{row.holder ?? MISSING}</td>
                <td className="px-4 py-3 whitespace-nowrap"><Payout row={row} /></td>
              </tr>) : <tr><td colSpan={headers.length} className="p-8 text-center text-[#3a5272]">No claims with this status</td></tr>}
          </tbody>
        </table>
      </div>}
      {!error && pageCount > 1 && <nav aria-label="Report pages" className="mt-3 flex items-center justify-end gap-3 text-sm">
        <button className="rounded border border-[#dde6f0] bg-white px-3 py-2 disabled:opacity-50" type="button" disabled={loading || page <= 1} onClick={() => changePage(page - 1)}>Previous</button>
        <span>Page {page} of {pageCount}</span>
        <button className="rounded border border-[#dde6f0] bg-white px-3 py-2 disabled:opacity-50" type="button" disabled={loading || page >= pageCount} onClick={() => changePage(page + 1)}>Next</button>
      </nav>}
      {selected && <ClaimDetail key={selected.id} row={selected} projectId={projectId} kind={kind} onClose={() => setSelected(undefined)} />}
    </div>
  );
}
