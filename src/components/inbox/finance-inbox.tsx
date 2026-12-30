"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, Banknote, Check, Download, Filter, Search, X } from "lucide-react";
import { ClaimApprovalTrail, ClaimAttachments, ClaimDetailDrawer, ClaimDetailFields, ClaimVisitSummary, type ClaimDetailField } from "../reports/claim-tracking/claim-detail-drawer";
import { expenseTrail, claimDate } from "../reports/claim-tracking/expense-trail";
import pills from "../reports/claim-tracking/claim-pills.module.css";
import detailCss from "../reports/claim-tracking/expense-drawer.module.css";
import { InboxEmpty } from "./inbox-empty";
import { TriCheckbox, type CheckState } from "./tri-checkbox";
import {
  financeInboxService, type FinanceAction, type FinanceDetail, type FinanceFilters,
  type FinanceQueue, type FinanceRow, type FinanceTab, type FinanceTarget,
} from "@/lib/api/finance-inbox-service";
import css from "./finance-inbox.module.css";

const tabs: Record<FinanceTab, string> = {
  pending: "Pending validation", validated: "Validated", settled: "Settled", rejected: "Rejected by Finance",
};
const flow = [
  ["L1 and L2 approve", "In the app or on the web"],
  ["V5 Finance validates", "Here, on the web"],
  ["Client checks offline", "Export the Validated tab"],
  ["V5 Finance marks Settled", "By hand, with the payout date"],
];
const filterLabels: Record<string, string> = {
  module: "Module", type: "Claim type", designation: "Designation", from: "Claim date from", to: "Claim date to",
  min: "Minimum amount", max: "Maximum amount", path: "Approval path", age: "Age",
};
const amount = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const date = (value?: string) => value
  ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
  : "—";
const ordinal = (day: number) => `${day}${({ 1: "st", 2: "nd", 3: "rd", 21: "st", 22: "nd", 23: "rd", 31: "st" } as Record<number, string>)[day] ?? "th"}`;
const key = (row: FinanceTarget) => row.module + ":" + row.id;
const errorMessage = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;
const primaryAction = (tab: FinanceTab) => tab === "pending" ? "Validate" : "Mark Settled";
const actionFor = (tab: FinanceTab) => tab === "pending" ? "validate" : "settle";
const selectionBoxClass = `claim-control ${css.selectionBox}`;
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
type ActionDialog = { action: FinanceAction; rows: FinanceRow[] };

function broadcast(count: number) {
  window.dispatchEvent(new CustomEvent("inbox:pending-changed", { detail: { count } }));
}

export function FinanceInbox() {
  const [tab, setTab] = useState<FinanceTab>("pending");
  const [queue, setQueue] = useState<FinanceQueue>();
  const [filters, setFilters] = useState<FinanceFilters>({});
  const [draft, setDraft] = useState<FinanceFilters>();
  const [search, setSearch] = useState("");
  const [querySearch, setQuerySearch] = useState("");
  const [page, setPage] = useState(1);
  const [version, refresh] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [detailRow, setDetailRow] = useState<FinanceRow>();
  const [action, setAction] = useState<ActionDialog>();
  const [busy, setBusy] = useState(false);
  const [loadedKey, setLoadedKey] = useState("");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const requestKey = JSON.stringify([tab, filters, querySearch, page, version]);

  useEffect(() => {
    const timer = window.setTimeout(() => { setQuerySearch(search); setPage(1); }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const request = new AbortController();
    financeInboxService.list(tab, { ...filters, search: querySearch }, page, request.signal).then(result => {
      if (request.signal.aborted) return;
      if (page > 1 && !result.rows.length) {
        setPage(Math.max(1, Math.ceil(result.total / result.pageSize)));
        return;
      }
      setQueue(result);
      setError("");
      broadcast(result.counts.pending);
    }).catch(cause => {
      if (!request.signal.aborted) setError(errorMessage(cause, "Could not load claims."));
    }).finally(() => {
      if (!request.signal.aborted) setLoadedKey(requestKey);
    });
    return () => request.abort();
  }, [tab, filters, querySearch, page, requestKey]);

  const pendingResults = loadedKey !== requestKey || search !== querySearch;
  const rows = queue?.rows ?? [];
  const actionable = tab === "pending" || tab === "validated";
  const selection = rows.filter(row => selected.includes(key(row)));
  const selectState: CheckState = !selection.length ? "unchecked" : selection.length === rows.length ? "checked" : "partial";
  const toggleAll = () => setSelected(selectState === "checked" ? [] : rows.map(key));
  const filterValues = Object.entries(filters).filter(([, value]) => value);
  const updateFilters = (next: FinanceFilters) => {
    setFilters(next);
    setPage(1);
    setSelected([]);
  };
  const openAction = (action: FinanceAction, rows: FinanceRow[]) => {
    setActionError("");
    setAction({ action, rows });
  };

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy) return;
    const fields = new FormData(event.currentTarget);
    const reason = String(fields.get("reason") ?? "").trim();
    const payoutDate = String(fields.get("payoutDate") ?? "");
    if (action.action === "settle" && !payoutDate) {
      setActionError("Enter the payout date.");
      return;
    }
    if (action.action === "reject" && !reason) {
      setActionError("Enter a rejection reason.");
      return;
    }
    setBusy(true);
    setActionError("");
    try {
      const { applied, skipped } = await financeInboxService.act(action.action, action.rows[0].tab,
        action.rows.map(({ id, module }) => ({ id, module })),
        { reason, payoutDate, reference: String(fields.get("reference") ?? "") });
      const verb = action.action === "settle" ? "marked Settled" : action.action === "validate" ? "validated"
        : action.rows[0].tab === "validated" ? "rejected after validation" : "rejected";
      const done = applied.length ? `${applied.length === 1
        ? action.rows.find(row => key(row) === key(applied[0]))?.number
        : applied.length + " claims"} ${verb}.` : "";
      setNotice([done, skipped.length ? `${skipped.length === 1 ? "A claim changed and was skipped." : skipped.length + " claims changed and were skipped."}` : ""].filter(Boolean).join(" "));
      setAction(undefined);
      setDetailRow(undefined);
      setSelected([]);
      refresh(current => current + 1);
    } catch (cause) {
      setActionError(errorMessage(cause, "Could not update claims."));
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setExporting(true);
    setNotice("");
    try {
      const file = await financeInboxService.export({ ...filters, search });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "validated-claims.xlsx";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setNotice(errorMessage(cause, "Could not export claims."));
    } finally {
      setExporting(false);
    }
  }

  const rowActions = (row: FinanceRow, inDrawer = false) => {
    const Icon = row.tab === "validated" ? Banknote : Check;
    const primary = <button key="primary" type="button" className={`claim-control ${css.action} ${row.tab === "validated" ? css.settle : css.validate}`}
      onClick={() => openAction(actionFor(row.tab), [row])}><Icon size={13} aria-hidden="true" />{primaryAction(row.tab)}</button>;
    const reject = (row.tab === "pending" || row.canReject) && <button key="reject" type="button" className={`claim-control ${css.action} ${css.reject}`}
      onClick={() => openAction("reject", [row])}><X size={13} aria-hidden="true" />Reject</button>;
    return <div className={css.actions}>{inDrawer ? [reject, primary] : [primary, reject]}</div>;
  };

  return (
    <section className={css.inbox} aria-label="V5 Finance Inbox">
      <div className={css.heading}>
        <h1>Inbox</h1>
        {queue && <span className={css.badge}>{queue.counts.pending} to validate</span>}
      </div>
      <ol className={css.flow} aria-label="Claim payout flow">
        {flow.map(([title, subtitle], index) => <li key={title}>
          {index > 0 && <ArrowRight size={14} aria-hidden="true" />}
          <div><strong>{title}</strong><small>{subtitle}</small></div>
        </li>)}
      </ol>
      {queue && <div className={css.cards}>
        <div><small>Pending validation</small><strong>{queue.counts.pending}</strong><span>{amount.format(queue.pendingAmount)} · oldest {queue.oldestDays} days</span></div>
        <div><small>Validated, awaiting payout</small><strong>{queue.counts.validated}</strong><span>{amount.format(queue.validatedAmount)}</span></div>
        <div><small>Next payout run</small><strong>{date(queue.nextPayoutDate)}</strong><span>Runs on the {queue.payoutDays.map(ordinal).join(" and ")}</span></div>
      </div>}
      <div className={css.tabs} role="tablist" aria-label="Finance claim status">
        {(Object.keys(tabs) as FinanceTab[]).map(item => <button key={item} type="button" role="tab" className={`claim-control ${pills.pill}`} aria-selected={tab === item}
          onClick={() => { setTab(item); updateFilters({}); setDraft(undefined); }}>
          {tabs[item]} <span className={pills.count}>{queue?.counts[item] ?? "—"}</span>
        </button>)}
      </div>
      <div className={css.toolbar}>
        <label className={css.search}><Search size={16} /><input aria-label="Search claims" placeholder="Search Claim ID or employee" value={search}
          onChange={event => { setSearch(event.target.value); setSelected([]); }} /></label>
        <button className={`claim-control ${css.action} ${css.outline}`} type="button" aria-expanded={Boolean(draft)}
          onClick={() => setDraft(draft ? undefined : { ...filters })}><Filter size={15} /> Filters{filterValues.length ? ` (${filterValues.length})` : ""}</button>
        {tab === "validated" && <button type="button" className={`claim-control ${css.action} ${css.validate}`} disabled={exporting || pendingResults || Boolean(error)} onClick={download}>
          <Download size={16} /> {exporting ? "Exporting…" : "Export for client check"}</button>}
        <span className={css.total}>{queue && !pendingResults && !error ? `${queue.total} claims · ${amount.format(queue.amount)}` : ""}</span>
      </div>
      {draft && <FinanceFilterPanel tab={tab} queue={queue} values={draft} onChange={setDraft}
        onClear={() => { setDraft({}); updateFilters({}); }}
        onDone={() => { updateFilters(draft); setDraft(undefined); }} />}
      {filterValues.length > 0 && <div className={css.chips}>{filterValues.map(([field, value]) =>
        <button type="button" className="claim-control" key={field} aria-label={`Remove ${filterLabels[field]} filter`} onClick={() => {
          const next = { ...filters };
          delete next[field];
          updateFilters(next);
          if (draft) setDraft(next);
        }}>{filterLabels[field]} · {field === "designation" ? queue?.designations.find(([id]) => id === value)?.[1] ?? value
          : field === "module" ? value === "visits" ? "Visit claims" : "Claims"
          : field === "age" ? `${value} days` : value}<X size={12} /></button>)}</div>}
      {notice && <p className={css.notice} role="status">{notice}</p>}
      {error && !pendingResults && <p className={css.error} role="alert">{error} <button type="button" onClick={() => refresh(current => current + 1)}>Retry</button></p>}
      {pendingResults && <p role="status">Loading claims…</p>}
      {!pendingResults && !error && <>
        {actionable && selection.length > 0 && <div className={css.bulkBar} role="group" aria-label="Selected claim actions">
          <div className={css.bulkSummary} role="status">
            <strong>{selection.length} selected</strong>
            <span>{amount.format(selection.reduce((sum, row) => sum + row.amount, 0))}</span>
          </div>
          <div className={css.bulkActions}>
            <button type="button" className={`claim-control ${css.action} ${css.clear}`} onClick={() => setSelected([])}>Clear</button>
            {tab === "pending" && <button type="button" className={`claim-control ${css.action} ${css.reject}`}
              aria-label="Reject selected claims" onClick={() => openAction("reject", selection)}><X size={13} aria-hidden="true" />Reject</button>}
            <button type="button" className={`claim-control ${css.action} ${tab === "pending" ? css.validate : css.settle}`}
              aria-label={`${primaryAction(tab)} selected claims`} onClick={() => openAction(actionFor(tab), selection)}>
              {tab === "pending" ? <Check size={13} aria-hidden="true" /> : <Banknote size={13} aria-hidden="true" />}{primaryAction(tab)}
            </button>
          </div>
        </div>}
        {rows.length === 0 ? <InboxEmpty /> : <div className={css.tableWrap}>
          <table className={css.table}>
            <thead><tr>
              {actionable && <th className={css.selectCell} scope="col"><TriCheckbox className={selectionBoxClass}
                state={selectState} onToggle={toggleAll} label="Select all claims on this page" /></th>}
              <th scope="col">Claim ID</th><th scope="col">Employee</th><th scope="col">Type</th>
              {tab !== "rejected" && <th scope="col">Date of claim</th>}<th className={css.amountCell} scope="col">Amount</th>
              {actionable && <th scope="col">Approval trail</th>}
              {tab === "pending" && <th scope="col">With Finance</th>}
              {(tab === "validated" || tab === "settled") && <th scope="col">Validated</th>}
              {tab === "validated" && <th scope="col">Waiting</th>}
              {tab === "settled" && <th scope="col">Payout date</th>}
              {tab === "rejected" && <><th scope="col">Rejected</th><th scope="col">Stage</th><th scope="col">Reason</th></>}
              {actionable && <th scope="col" aria-label="Actions" />}
            </tr></thead>
            <tbody>{rows.map(row => <tr key={key(row)} className={css.claimRow} data-selected={actionable && selected.includes(key(row))} onClick={event => {
              if (event.target instanceof Element && event.target.closest("button, a, input, select")) return;
              setDetailRow(row);
            }}>
              {actionable && <td className={css.selectCell}><TriCheckbox className={selectionBoxClass}
                state={selected.includes(key(row)) ? "checked" : "unchecked"} label={`Select ${row.number}`}
                onToggle={() => setSelected(current => current.includes(key(row)) ? current.filter(item => item !== key(row)) : [...current, key(row)])} /></td>}
              <td><button className={`claim-control ${css.link}`} type="button" aria-label={`View claim ${row.number}`} onClick={() => setDetailRow(row)}>{row.number}</button></td>
              <td><div className={css.employee}>
                <span className={css.avatar} aria-hidden="true">{initials(row.employee)}</span>
                <div><strong>{row.employee}</strong><small>{[row.employeeCode, row.designation].filter(Boolean).join(" · ")}</small></div>
              </div></td>
              <td>{row.module === "visits" ? <><span className={css.tag}>Visit</span><small>{row.distance ?? "—"} km · {row.legs} legs</small></> : <>{row.type}{row.mode && <small>{row.mode}</small>}</>}</td>
              {tab !== "rejected" && <td><strong>{date(row.date)}</strong><small>Submitted {date(row.submitted)}</small></td>}
              <td className={css.amountCell}><strong>{amount.format(row.amount)}</strong>{row.capped && <small className={css.cap}>{row.distance} km → {row.claimableDistance} km</small>}</td>
              {actionable && <td><div className={css.trail}>{row.chips.map(chip => <span key={chip.label}
                className={chip.label.includes("✓") ? css.approved : chip.label.endsWith("not mapped") ? css.unmapped : chip.label.endsWith("inactive") ? css.inactive : css.moved}
                title={[chip.actor, chip.date && date(chip.date)].filter(Boolean).join(" · ")}>{chip.label}</span>)}</div></td>}
              {tab === "pending" && <td className={row.days > 15 ? css.overdue : css.age}>{row.days} {row.days === 1 ? "day" : "days"}</td>}
              {(tab === "validated" || tab === "settled") && <td>{date(row.validatedAt)}</td>}
              {tab === "validated" && <td>{row.days} days</td>}
              {tab === "settled" && <td>{date(row.payoutDate)}</td>}
              {tab === "rejected" && <><td>{date(row.rejectedAt)}</td><td>{row.rejectionStage}</td><td>{row.reason}</td></>}
              {actionable && <td>{rowActions(row)}</td>}
            </tr>)}</tbody>
          </table>
        </div>}
        {queue && queue.total > queue.pageSize && <div className={css.pagination}>
          <button type="button" className="ibx-btn" disabled={page === 1} onClick={() => { setPage(page - 1); setSelected([]); }}>Previous</button>
          <span>Page {page} of {Math.ceil(queue.total / queue.pageSize)}</span>
          <button type="button" className="ibx-btn" disabled={page * queue.pageSize >= queue.total} onClick={() => { setPage(page + 1); setSelected([]); }}>Next</button>
        </div>}
      </>}
      {tab === "pending" && <p className={css.note}>V5 Finance has no time limit. Visit claims arrive capped at the daily maximum distance. Open a visit claim to see its legs.</p>}
      {tab === "validated" && <p className={css.note}>Validated claims stay here until Finance records the payout date or rejects them with the client’s reason when Payout Tracking allows it.</p>}
      {detailRow && <FinanceDrawer row={detailRow} onClose={() => setDetailRow(undefined)} actions={rowActions} actionOpen={Boolean(action)} />}
      {action && <FinanceActionModal data={action} busy={busy} error={actionError}
        onClose={() => { if (!busy) setAction(undefined); }} onSubmit={confirm} />}
    </section>
  );
}

function FinanceFilterPanel({ tab, queue, values, onChange, onClear, onDone }: {
  tab: FinanceTab; queue?: FinanceQueue; values: FinanceFilters;
  onChange: (values: FinanceFilters) => void; onClear: () => void; onDone: () => void;
}) {
  const change = (name: string, value: string) => onChange({ ...values, [name]: value });
  const options = (field: string, items: [string, string][], label = filterLabels[field]) => <label>
    {label}<select value={values[field] ?? ""} onChange={event => change(field, event.target.value)}>
      <option value="">Any</option>{items.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
    </select>
  </label>;
  const field = (name: string, type: string) => <label>{filterLabels[name]}<input type={type} min={type === "number" ? 0 : undefined}
    step={type === "number" ? "0.01" : undefined} value={values[name] ?? ""} onChange={event => change(name, event.target.value)} /></label>;
  return <div className={css.filters}>
    {options("module", [["claims", "Claims"], ["visits", "Visit claims"]])}
    {options("type", (queue?.types ?? []).map(item => [item, item]))}
    {options("designation", queue?.designations ?? [])}
    {field("from", "date")}{field("to", "date")}{field("min", "number")}{field("max", "number")}
    {options("path", (queue?.paths ?? []).map(item => [item, item]))}
    {(tab === "pending" || tab === "validated") && options("age", [["7", "7 days"], ["15", "15 days (one run)"]],
      tab === "pending" ? "With Finance more than" : "Validated more than")}
    <div className={css.filterActions}>
      <button type="button" className={`claim-control ${css.action} ${css.outline}`} onClick={onClear}>Clear all</button>
      <button type="button" className={`claim-control ${css.action} ${css.validate}`} onClick={onDone}>Done</button>
    </div>
  </div>;
}

function FinanceActionModal({ data, busy, error, onClose, onSubmit }: {
  data: ActionDialog; busy: boolean; error: string; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const { action, rows } = data;
  const dialog = useRef<HTMLDialogElement>(null);
  const reason = useRef<HTMLTextAreaElement>(null);
  const titleId = useId();
  const errorId = useId();
  const row = rows[0];
  const bulk = rows.length > 1;
  const subject = bulk ? `${rows.length} claims` : row.number;
  const afterValidation = row.tab === "validated";
  const title = action === "validate" ? `Validate ${subject}?` : action === "settle" ? `Mark ${subject} Settled`
    : `Reject ${subject}${afterValidation ? " after validation" : ""}?`;
  const actionText = action === "settle" ? "Mark Settled" : action === "validate" ? "Validate" : "Reject";
  const reasonMissing = error === "Enter a rejection reason.";

  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    panel.showModal();
    reason.current?.focus();
    return () => panel.close();
  }, []);

  return <dialog ref={dialog} className={css.actionDialog} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <form className={css.actionForm} onSubmit={onSubmit} noValidate aria-busy={busy}>
      <header className={css.dialogHeader}>
        <h2 id={titleId}>{title}</h2>
        <button type="button" className={`claim-control ${css.dialogClose}`} onClick={onClose} disabled={busy} aria-label="Close">
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <div className={css.dialogBody}>
        <p>{amount.format(rows.reduce((sum, item) => sum + item.amount, 0))} in total.</p>
        {bulk && action !== "settle" && <ul className={css.claimSummary} aria-label="Selected claims">
          {rows.slice(0, 4).map(item => <li key={key(item)}>
            <strong>{item.number}</strong><span>{item.employee}</span><strong>{amount.format(item.amount)}</strong>
          </li>)}
          {rows.length > 4 && <li>+ {rows.length - 4} more</li>}
        </ul>}
        {action === "validate" && <p>{bulk ? "They move" : "The claim moves"} to Validated and {bulk ? "wait" : "waits"} for the client’s check and the payout run. {bulk ? "Employees can no longer withdraw them." : "The employee can no longer withdraw it."}</p>}
        {action === "settle" && <>
          <label><span>Payout date <span className={css.requiredMark}>*</span></span>
            <input name="payoutDate" type="date" required aria-invalid={error === "Enter the payout date."} /></label>
          <label>Payment reference (optional)<input name="reference" placeholder="e.g. NEFT batch number" maxLength={250} /></label>
          <p>Settled claims lock. Employees see the payout date in the app.</p>
        </>}
        {action === "reject" && <>
          <label><span>{afterValidation ? "Reason from the client’s check" : "Reason"} <span className={css.requiredMark}>*</span></span>
            <textarea ref={reason} name="reason" required maxLength={2000} rows={2} aria-invalid={reasonMissing}
              aria-describedby={reasonMissing ? errorId : undefined} placeholder={afterValidation
                ? "e.g. Not cleared in the client’s offline check: duplicate bill" : "e.g. Bill amount doesn’t match the invoice"} /></label>
          {rows.some(item => item.module === "claims") && <p>Rejected expense claims are closed and can’t be resubmitted.</p>}
          {rows.some(item => item.module === "visits") && <p>Employees can resubmit a rejected visit claim if attempts are left.</p>}
        </>}
        {error && <p id={errorId} role="alert" className={css.error}>{error}</p>}
      </div>
      <footer className={css.dialogFooter}>
        <button type="button" className={`claim-control ${css.action} ${css.outline}`} onClick={onClose} disabled={busy}>Cancel</button>
        <button type="submit" className={`claim-control ${css.action} ${action === "reject" ? css.confirmReject : action === "settle" ? css.settle : css.validate}`} disabled={busy}>
          {busy ? "Saving…" : actionText}</button>
      </footer>
    </form>
  </dialog>;
}

const detailStatuses: Record<FinanceTab, string> = {
  pending: "Pending Finance validation", validated: "Validated", settled: "Settled", rejected: "Rejected",
};

function FinanceDrawer({ row, onClose, actions, actionOpen }: {
  row: FinanceRow; onClose: () => void; actions: (row: FinanceRow, inDrawer?: boolean) => ReactNode; actionOpen: boolean;
}) {
  const [detail, setDetail] = useState<FinanceDetail>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    financeInboxService.detail(row).then(result => { if (active) setDetail(result); })
      .catch(cause => { if (active) setError(errorMessage(cause, "Could not load claim details.")); });
    return () => { active = false; };
  }, [row]);

  const current = detail ?? row;
  const visit = current.module === "visits";
  const status = detailStatuses[current.tab];
  const trail = detail && expenseTrail({
    status,
    history: detail.history.map(event => ({
      action: event.action,
      stage: event.stage ?? (event.level ? `L${event.level}` : null),
      actor: event.stage === "V5 Finance" && event.action === "Validated" ? "V5 Finance" : event.actor ?? "",
      timestamp: event.date ?? null,
      remarks: event.remarks ?? null,
    })),
    employee: current.employee,
    holder: null,
    payoutDate: current.payoutDate ?? null,
    validatedAt: current.validatedAt ?? null,
    submissionTime: current.submitted ?? null,
    financeSince: current.financeSince,
  });
  const fields: ClaimDetailField[] = [
    [visit ? "Date of claim (visit date)" : "Date of claim", date(current.date)],
    ["Submitted", date(current.submitted)],
  ];
  if (visit) {
    fields.push(
      ["Distance", current.distance == null ? "—" : `${current.distance} km${current.capped ? ` · claimed for ${current.claimableDistance} km` : ""}`],
      ["Rate", detail?.rate != null ? `${amount.format(detail.rate)} per km` : "—"],
    );
  } else if (current.mode) {
    fields.push(["Mode of transport", current.mode]);
  }
  const cap = visit && detail?.maxDistance != null
    ? `${detail.maxDistance} km a day${detail.rate != null ? ` · ${amount.format(detail.maxDistance * detail.rate)}` : ""}`
    : detail?.cap != null ? `${amount.format(detail.cap)} per claim` : detail ? "No cap" : "—";
  const path = current.chips.length && current.chips.every(chip => chip.label.endsWith(" ✓"))
    ? current.chips.map(chip => chip.label.slice(0, -2)).join(" and ") + " approved"
    : current.approvalPath || trail?.path;
  fields.push(
    ["Cap", cap],
    ["Approval path", path || "—"],
    ["Rules", visit ? "Visit claims · Visits › Claims" : detail?.rules?.replace(/^Rules:\s*/, "") || "—"],
    current.payoutDate ? ["Payout date", date(current.payoutDate)] : ["At Finance since", claimDate(current.financeSince, true) || "—"],
  );
  if (detail?.remarks) fields.push(["Remarks", detail.remarks]);
  if (current.reference) fields.push(["Payment reference", current.reference]);
  if (current.rejectionStage) fields.push(["Rejection stage", current.rejectionStage]);
  if (current.reason && !detail?.history.some(event => event.action === "Rejected" && event.remarks === current.reason)) {
    fields.push(["Reason", current.reason]);
  }

  return <ClaimDetailDrawer claimId={current.number} type={visit ? "Visit claim" : current.type}
    employee={current.employee} employeeCode={current.employeeCode} designation={current.designation}
    status={status} amount={amount.format(current.amount)} fields={fields} onClose={onClose} hidden={actionOpen}
    footer={detail && (detail.tab === "pending" || detail.tab === "validated") ? actions(detail, true) : undefined}>
    {!!detail?.fields?.length && <section className={detailCss.section}>
      <h3>Request details</h3><ClaimDetailFields fields={detail.fields.map(field => [field.label, field.value])} />
    </section>}
    {!!detail?.attachments?.length && <ClaimAttachments paths={detail.attachments} />}
    {visit && <ClaimVisitSummary legs={detail?.travelLegs}
      warning={current.capped ? `Above the ${detail?.maxDistance ?? current.claimableDistance} km daily maximum. The employee was warned and the claim is processed for ${current.claimableDistance} km.` : undefined}
      total={detail?.rate != null ? `Claimable · ${current.claimableDistance ?? current.distance} km × ${amount.format(detail.rate)} = ${amount.format(current.amount)}` : undefined} />}
    <ClaimApprovalTrail steps={trail?.steps} error={error} />
  </ClaimDetailDrawer>;
}
