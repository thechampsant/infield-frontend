"use client";

import { File, ImageIcon, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { apiClient } from "@/lib/api/api-client";
import type { ClaimApprovalStep } from "./expense-trail";
import css from "./expense-drawer.module.css";

export type ClaimDetailField = [label: string, value: ReactNode];

function statusStyle(status: string) {
  if (["Rejected", "Auto-rejected"].includes(status)) return css.red;
  if (["Approved", "Settled"].includes(status)) return css.green;
  if (status === "Withdrawn") return css.grey;
  return ["Pending Finance validation", "Validated"].includes(status) ? css.blue : css.amber;
}

export function ClaimDetailDrawer({ claimId, type, employee, employeeCode, designation, status, amount, fields, children, footer, hidden = false, onClose }: {
  claimId?: string | null;
  type?: string | null;
  employee: string;
  employeeCode?: string | null;
  designation?: string | null;
  status: string;
  amount: string;
  fields: ClaimDetailField[];
  children?: ReactNode;
  footer?: ReactNode;
  hidden?: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const initials = employee.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (hidden) element.close();
    else if (!element.open) element.showModal();
  }, [hidden]);

  return <dialog ref={dialog} className={css.drawer} aria-labelledby={title}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right) onClose();
    }}>
    <header>
      <span className={css.avatar} aria-hidden="true">{initials || "–"}</span>
      <div>
        <h2 id={title}>
          {claimId && <span className={css.claimId} title={claimId}>{claimId}</span>}
          {claimId && type && " · "}
          {type || (!claimId && "Claim details")}
        </h2>
        <p>{[employee, employeeCode, designation].filter(Boolean).join(" · ")}</p>
      </div>
      <button type="button" className="claim-control" aria-label="Close claim details" onClick={onClose}><X size={15} /></button>
    </header>
    <div className={css.body}>
      <div className={css.summary}>
        <strong>{amount}</strong>
        <span className={statusStyle(status)}>{status === "Under_Review" ? "Under review" : status}</span>
      </div>
      <ClaimDetailFields fields={fields} />
      {children}
    </div>
    {footer && <footer className={css.footer}>{footer}</footer>}
  </dialog>;
}

export function ClaimDetailFields({ fields }: { fields: ClaimDetailField[] }) {
  return <dl className={css.grid}>
    {fields.map(([label, value], index) => <div key={index} className={label === "Remarks" ? css.wide : undefined}>
      <dt>{label}</dt><dd>{value ?? "—"}</dd>
    </div>)}
  </dl>;
}

export function ClaimApprovalTrail({ steps, error }: { steps?: ClaimApprovalStep[]; error: string }) {
  return <section className={css.section}>
    <h3>Approval trail</h3>
    {error ? <p role="alert">{error}</p> : !steps ? <p role="status">Loading approval history…</p>
      : !steps.length ? <p>No approval history</p>
      : <ol className={css.trail}>{steps.map(({ title, note, tone }, index) =>
        <li key={index} className={css[tone]}><strong>{title}</strong>{note && <p>{note}</p>}</li>)}</ol>}
  </section>;
}

export function ClaimVisitSummary({ legs, warning, total }: {
  legs?: { fromLabel?: string; fromVisitLabel?: string; toLabel?: string; toVisitLabel?: string; distanceKm: number }[];
  warning?: string;
  total?: ReactNode;
}) {
  if (!legs?.length && !warning) return null;
  return <section className={css.section}>
    <h3>Visit day summary</h3>
    {warning && <p className={css.warning}>{warning}</p>}
    {!!legs?.length && <table className={css.legs}>
      <thead><tr><th scope="col">#</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Distance</th></tr></thead>
      <tbody>{legs.map((leg, index) => <tr key={index}><td>{index + 1}</td><td>{leg.fromLabel || leg.fromVisitLabel}</td>
        <td>{leg.toLabel || leg.toVisitLabel}</td><td>{leg.distanceKm} km</td></tr>)}</tbody>
    </table>}
    {total && <div className={css.claimable}>{total}</div>}
  </section>;
}

export function ClaimAttachments({ paths }: { paths: string[] }) {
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
        return <button key={path} className="claim-control" type="button" disabled={busy} title={name} aria-label={`Download ${name}`}
          onClick={() => download(path, name)}>
          <Icon size={20} strokeWidth={1.35} aria-hidden="true" />
          <span>{name}</span>
        </button>;
      })}
    </div>
    {failed && <p role="alert">Could not download the attachment. Please try again.</p>}
  </section>;
}
