"use client";

import { useRef, useState } from "react";
import { Download, UploadCloud } from "lucide-react";
import { formatApiError } from "@/lib/api";
import { approverMappingService, type MappingResult } from "@/lib/api/approver-mapping-service";
import { downloadBlob, uploadAuditService } from "@/lib/api/upload-audit-service";
import styles from "./mapping.module.css";

async function errorFile(projectId: string, result: MappingResult) {
  if (result.auditId && result.hasErrorLog) {
    try {
      return await uploadAuditService.downloadErrorLog(result.auditId, projectId);
    } catch {
      // A storage outage should not prevent the admin from correcting the file.
    }
  }
  const { default: ExcelJS } = await import("exceljs");
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Errors");
  sheet.columns = ["Row", "Employee Code", "Level", "Approver Code", "Error"].map((header, i) => ({
    header, width: [10, 25, 12, 25, 80][i],
  }));
  result.errors.forEach(r => sheet.addRow([r.row, r.employeeCode, r.level, r.approverCode, r.error]));
  return new Blob([await book.xlsx.writeBuffer()]);
}

export function UploadFeedback({ result }: { result: MappingResult }) {
  if (result.accepted) return (
    <div className={styles.success} role="status">
      <strong>{result.total} rows uploaded · {result.updatedCount} updated, {result.createdCount} new.</strong>{" "}
      Pending claims keep their original approvers.
    </div>
  );
  return (
    <>
      <div className={styles.error} role="alert">
        <strong>File rejected · {result.invalidCount} of {result.total} rows have errors.</strong>{" "}
        Nothing was saved. Fix these rows and upload the whole file again.
      </div>
      <div className={styles.scroll}>
        <table aria-label="Upload errors">
          <thead><tr>{["Row", "Employee Code", "Level", "Approver Code", "Error"].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{result.errors.map(r => (
            <tr key={r.row}><td>{r.row}</td><td>{r.employeeCode}</td><td>{r.level}</td><td>{r.approverCode}</td><td>{r.error}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </>
  );
}

export function MappingUpload({ projectId, onComplete }: { projectId: string; onComplete: (saved: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<MappingResult>();
  const [error, setError] = useState("");

  async function upload(files: FileList) {
    if (busy || !files.length) return;
    const file = files[0];
    setResult(undefined);
    if (files.length !== 1 || !/\.(xlsx|csv)$/i.test(file.name) || !file.size || file.size > 5 * 1024 * 1024) {
      setError("Select one non-empty .xlsx or .csv file up to 5 MB.");
      return;
    }
    setBusy("upload");
    setError("");
    try {
      const response = await approverMappingService.upload(projectId, file);
      setResult(response);
      onComplete(response.accepted);
    } catch (err) {
      setError(formatApiError(err, "Upload failed. Check the file and try again."));
    } finally {
      setBusy("");
    }
  }

  async function download(rejected?: MappingResult) {
    setBusy(rejected ? "errors" : "template");
    setError("");
    try {
      const blob = rejected ? await errorFile(projectId, rejected) : await approverMappingService.download(projectId);
      downloadBlob(blob, rejected ? "approver-mapping-errors.xlsx" : "approver-mapping.xlsx");
    } catch (err) {
      setError(formatApiError(err, "Download failed. Try again."));
    } finally {
      setBusy("");
    }
  }

  return (
    <section className={styles.panel}>
      <div className={styles.heading}>
        <h2>Upload L2 approvers</h2>
        <button className="btn btn-secondary" disabled={!!busy} onClick={() => download()}>
          <Download size={15} /> {busy === "template" ? "Downloading…" : "Download template"}
        </button>
      </div>
      <div className={styles.upload}>
        <div>
          <strong>Employee Code · Approver Level · Approver Code</strong>
          <ul>
            <li>Use one row per employee. Enter L2 in the level column.</li>
            <li>The approver must be active and in this project.</li>
            <li>Employees cannot approve their own claims. L2 must differ from L1.</li>
            <li>Any error rejects the whole file. Nothing is saved until all rows are valid.</li>
          </ul>
        </div>
        <div>
          <input hidden ref={input} type="file" accept=".xlsx,.csv" aria-label="Approver mapping file"
            onChange={e => { if (e.target.files) void upload(e.target.files); e.target.value = ""; }} />
          <button type="button" disabled={!!busy} className={styles.drop} data-dragging={dragging}
            onClick={() => input.current?.click()}
            onDragOver={e => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={e => { e.preventDefault(); setDragging(false); void upload(e.dataTransfer.files); }}>
            <UploadCloud size={23} aria-hidden />
            <strong>{busy === "upload" ? "Checking and uploading…" : "Drop .xlsx or .csv here or browse files"}</strong>
            <span>Up to 5 MB · 10,000 rows</span>
          </button>
          <p>Replaces mappings only for employees in the file. Pending claims keep their original approvers.</p>
        </div>
      </div>
      {error && <div role="alert" className={styles.error}>{error}</div>}
      {result && <UploadFeedback result={result} />}
      {result && !result.accepted && <button className="btn btn-secondary" disabled={!!busy} onClick={() => download(result)}>
        <Download size={15} /> {busy === "errors" ? "Downloading…" : "Download error file"}
      </button>}
    </section>
  );
}
