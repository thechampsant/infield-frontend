import { File, ImageIcon, X } from "lucide-react";
import { useState, type RefObject } from "react";
import { apiClient } from "@/lib/api/api-client";
import type { ClaimTrackingDetails, ClaimTrackingRow } from "@/lib/api/orient-claim-tracking-service";
import { claimDate, expenseTrail } from "./expense-trail";
import css from "./expense-drawer.module.css";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });

function badge(status: string) {
  if (["Rejected", "Auto-rejected"].includes(status)) return css.red;
  if (["Approved", "Validated", "Settled"].includes(status)) return css.green;
  if (status === "Withdrawn") return css.grey;
  return status === "Pending Finance validation" ? css.blue : css.amber;
}

function Bills({ paths }: { paths: string[] }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function download(path: string, name: string) {
    setBusy(true);
    setFailed(false);
    try {
      const blob = await apiClient.getBlob("/api/v1/gcs/file?path=" + encodeURIComponent(path));
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return <section className={css.section}>
    <h3>Bills / Invoice</h3>
    <div className={css.files}>
      {paths.map(path => {
        const name = path.split("/").pop() || "Bill";
        const Icon = /\.(jpe?g|png|webp|gif|heic)$/i.test(name) ? ImageIcon : File;
        return <button key={path} type="button" disabled={busy} title={name} aria-label={`Download ${name}`}
          onClick={() => download(path, name)}>
          <Icon size={20} strokeWidth={1.35} aria-hidden />
          <span>{name}</span>
        </button>;
      })}
    </div>
    {failed && <p role="alert">Could not download the attachment. Please try again.</p>}
  </section>;
}

export function ExpenseDrawer({ dialog, row, detail, error, onClose }: {
  dialog: RefObject<HTMLDialogElement | null>;
  row: ClaimTrackingRow;
  detail?: ClaimTrackingDetails;
  error: string;
  onClose: () => void;
}) {
  const initials = row.employee.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  const trail = detail && expenseTrail(detail);
  const cap = detail?.capType === "no-cap" ? "No cap"
    : detail?.cap != null ? money.format(detail.cap) + " per claim" : null;
  const rules = detail?.approvalEnabled ? ["Approval levels", detail.rulesName].filter(Boolean).join(" · ") : null;
  const fields = [
    ["Date of claim", claimDate(row.claimDate)],
    ["Submitted", claimDate(row.submissionTime)],
    ...(detail?.transport ? [["Mode of transport", detail.transport]] : []),
    ["Cap", cap],
    ["Approval path", trail?.path],
    ["Rules", rules],
    row.payoutDate ? ["Payout date", claimDate(row.payoutDate)] : ["At Finance since", claimDate(trail?.financeSince, true)],
    ...(row.validatedAt ? [["Validated", claimDate(row.validatedAt)]] : []),
    ...(detail?.payoutReference ? [["Payout reference", detail.payoutReference]] : []),
    ...(detail?.rejectionStage ? [["Rejection stage", detail.rejectionStage]] : []),
    ...(detail?.remarks ? [["Remarks", detail.remarks]] : []),
  ];
  return <dialog ref={dialog} className={css.drawer} onClose={onClose} aria-labelledby="expense-title">
    <header>
      <span className={css.avatar} aria-hidden>{initials || "–"}</span>
      <div>
        <h2 id="expense-title">
          {row.claimId && <span>{row.claimId}</span>}
          {row.claimId && row.claimType && " · "}
          {row.claimType || (!row.claimId && "Claim details")}
        </h2>
        <p>{[row.employee, row.employeeId, row.designation].filter(Boolean).join(" · ")}</p>
      </div>
      <button type="button" aria-label="Close claim details" onClick={() => dialog.current?.close()}><X size={15}/></button>
    </header>
    <div className={css.body}>
      <div className={css.summary}>
        <strong>{row.amount == null ? "—" : money.format(row.amount)}</strong>
        <span className={badge(row.status)}>{row.status === "Under_Review" ? "Under review" : row.status}</span>
      </div>
      <dl className={css.grid}>
        {fields.map(([label, value]) => <div key={label} className={label === "Remarks" ? css.wide : undefined}>
          <dt>{label}</dt><dd>{value || "—"}</dd>
        </div>)}
      </dl>
      {!!detail?.attachments?.length && <Bills paths={detail.attachments}/>}
      <section className={css.section} aria-labelledby="expense-history">
        <h3 id="expense-history">Approval trail</h3>
        {error ? <p role="alert">{error}</p> : !trail ? <p role="status">Loading approval history…</p>
          : !trail.steps.length ? <p>No approval history</p>
          : <ol className={css.trail}>{trail.steps.map(({ title, note, tone }, i) =>
            <li key={i} className={css[tone]}><strong>{title}</strong>{note && <p>{note}</p>}</li>)}</ol>}
      </section>
    </div>
  </dialog>;
}
