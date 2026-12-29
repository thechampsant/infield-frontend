"use client";

import { useRef, useState, type FormEvent } from "react";
import { Activity, ArrowRight, Check, ChevronLeft, ChevronRight, Code2, LogIn, LogOut, RefreshCw, ShieldCheck, UserRound, X } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import { apiClient } from "@/lib/api/api-client";
import { normalizeRejectionReasonLookup, resolveRejectRules, type RejectionReasonLookup } from "@/lib/approval/rejection-reasons";
import {
  canDecide, checkSession, fieldValue, findInbox, flowWarning, getReport, message, nameOf, request,
  type ClaimType, type Decision, type Envelope, type Field, type Inbox, type Report,
  type Role, type Schema, type Session, type Sessions,
} from "./flow";
import s from "./lab.module.css";

const roles: Role[] = ["Employee", "L1", "L2"];
type Row = { item?: Inbox; error?: string };
type Review = { role: Role; action: Decision; item: Inbox; lookup?: RejectionReasonLookup };

function DynamicInput({ field }: { field: Field }) {
  const options = field.type === "BOOLEAN" ? ["true", "false"] : field.config?.options;
  const attrs = { name: "udf-" + field.fieldKey, required: field.required };
  if (Array.isArray(options) && options.length) return (
    <select {...attrs}><option value="">Choose…</option>{options.map((entry, i) => (
      <option key={i} value={typeof entry === "string" ? entry : entry.value}>
        {typeof entry === "string" ? entry : entry.label}
      </option>
    ))}</select>
  );
  if (["CASCADING_SELECT", "API_SELECT", "REPEATABLE_GROUP"].includes(field.type))
    return <textarea {...attrs} placeholder={field.type + " · JSON value"} />;
  return <input {...attrs} type={field.type === "NUMBER" ? "number" : field.type === "DATE" ? "date" : "text"}
    step="any" placeholder={["IMAGE", "FILE"].includes(field.type) ? "Existing file URL or JSON array" : field.type} />;
}

function Json({ label, value }: { label: string; value: unknown }) {
  return <details><summary><Code2 size={15} />{label}</summary><pre>{JSON.stringify(value, null, 2)}</pre></details>;
}

function localDate() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format(new Date());
}

export default function ApprovalLab({ backend }: { backend: string }) {
  const { user } = useAuth();
  const [sessions, setSessions] = useState<Sessions>({});
  const [login, setLogin] = useState<Role>();
  const [types, setTypes] = useState<Envelope<ClaimType[]>>();
  const [typeId, setTypeId] = useState("");
  const [schema, setSchema] = useState<Schema>();
  const [report, setReport] = useState<Report>();
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState("");
  const [rows, setRows] = useState<Partial<Record<Role, Row>>>({});
  const [review, setReview] = useState<Review>();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updated, setUpdated] = useState("");
  const employee = sessions.Employee;
  const claim = report?.claims.find(c => c.static.claimId === selected);
  const raised = rows.Employee?.item;
  const preview = types?.approvalWorkflow;
  const route = claim?.approvalWorkflow ?? raised?.approvalWorkflow;
  const fields = (schema?.udfFields ?? []).filter(f => f.status !== false && f.type !== "FORMULA");
  const rate = schema?.perKmRateConfig;
  const rules = review?.lookup && resolveRejectRules(review.lookup, reason, [review.item.inboxItemId]);

  async function run(label: string, task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(label); setError(""); setNotice("");
    try { await task(); }
    catch (e) { setError(message(e)); }
    finally { lock.current = false; setBusy(""); }
  }

  async function loadInboxes(active: Sessions, id: string) {
    setRows({});
    if (id) {
      const results = await Promise.all(roles.map(async role => {
        const session = active[role];
        if (!session) return [role, {}] as const;
        try {
          const item = await findInbox(session, role === "Employee" ? "raised-by-me" : "assigned-to-me", id);
          return [role, { item }] as const;
        } catch (e) { return [role, { error: message(e) }] as const; }
      }));
      setRows(Object.fromEntries(results));
    }
    setUpdated(new Date().toLocaleTimeString());
  }

  async function refresh(active = sessions, id = selected, target = page, reloadTypes = false) {
    if (!active.Employee) return;
    const account = active.Employee;
    setRows({}); setReport(undefined); setUpdated("");
    if (reloadTypes) {
      setTypes(undefined); setTypeId(""); setSchema(undefined);
      try { setTypes(await request<ClaimType[]>("/claims/types", account)); }
      catch (e) { setError("Claim types · " + message(e)); }
    }
    const { data } = await getReport(account, target);
    const next = id || data.claims[0]?.static.claimId || "";
    setReport(data); setPage(target); setSelected(next);
    await loadInboxes(active, next);
  }

  async function connect(role: Role, session: Session) {
    checkSession(sessions, role, session);
    const next = { ...sessions, [role]: session };
    setSessions(next); setLogin(undefined);
    if (role === "Employee") await refresh(next, "", 1, true);
    else if (employee) await refresh(next);
  }

  function signIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const role = login!;
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    e.currentTarget.reset();
    void run("Signing in", async () => {
      const { data } = await request<Session>("/auth/login", undefined, { email, password });
      await connect(role, data);
    });
  }

  function disconnect(role: Role) {
    const next = { ...sessions };
    delete next[role];
    setSessions(next); setError(""); setNotice(""); setUpdated("");
    setRows({ ...rows, [role]: undefined });
    if (role === "Employee") {
      setTypes(undefined); setSchema(undefined); setTypeId(""); setReport(undefined);
      setSelected(""); setRows({}); setPage(1);
    }
  }

  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!employee || !schema || !typeId) return;
    const form = new FormData(e.currentTarget);
    const formNode = e.currentTarget;
    void run("Submitting claim", async () => {
      const udfFields: Record<string, unknown> = {};
      for (const field of fields) {
        const raw = String(form.get("udf-" + field.fieldKey) ?? "").trim();
        if (raw) udfFields[field.fieldKey] = fieldValue(field, raw);
      }
      const submittedValue = rate?.isEnabled
        ? Math.round(Number(udfFields[rate.kmFieldKey]) * rate.ratePerKm * 100) / 100
        : Number(form.get("amount"));
      if (!Number.isFinite(submittedValue) || submittedValue <= 0) throw new Error("Enter a positive amount or distance.");
      if (!window.confirm(`Submit a real ₹${submittedValue} claim as ${nameOf(employee.user)} to the configured database?`)) return;
      const { data } = await request<{ _id: string; claimNumber: string }>("/claims", employee, {
        claimTypeId: typeId, submittedValue, claimDate: form.get("date"), udfFields,
      });
      formNode.reset(); setTypeId(""); setSchema(undefined);
      setNotice("Submitted " + (data.claimNumber || data._id) + ". Check the assigned reviewer below.");
      setSelected(data._id);
      await refresh(sessions, data._id, 1);
    });
  }

  async function startReview(role: Role, action: Decision, item: Inbox) {
    if (!canDecide(item, selected, role, action)) return;
    const lookup = action === "reject" ? normalizeRejectionReasonLookup((await request<unknown>(
      "/inbox/rejection-reasons", sessions[role], { inboxItemIds: [item.inboxItemId] },
    )).data) : undefined;
    setReason(""); setReview({ role, action, item, lookup });
  }

  function decide(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!review || rules?.blockedMessage) return;
    const { item, action, role } = review;
    const remarks = String(new FormData(e.currentTarget).get("remarks") ?? "").trim();
    if (!canDecide(item, selected, role, action)) return;
    void run("Saving decision", async () => {
      setReview(undefined);
      try {
        await request(`/inbox/${item.inboxItemId}/${action}`, sessions[role],
          { remarks, ...(reason && { rejectionReasonKey: reason }) }, "PATCH");
        setNotice(`${role} ${action === "approve" ? "approved" : "rejected"} this step. Check the refreshed claim status.`);
      } finally { await refresh(); }
    });
  }

  const warning = claim && !busy && rows.Employee && flowWarning(claim, {
    Employee: raised,
    ...(sessions.L1 && { L1: rows.L1?.item }),
    ...(sessions.L2 && { L2: rows.L2?.item }),
  });
  const status = claim?.workflowStatusLabel || claim?.static.workflowStatusLabel || claim?.static.status || raised?.workflowStatusLabel;
  return <main className={s.lab}>
    <div className={s.container} inert={!!login || !!review}>
      <header className={s.head}>
        <div><div className={s.eyebrow}><Activity size={16} /> INFIELD  /  LOCAL TESTING</div>
          <h1>Claim approval test</h1><p>Submit as an employee, then check each reviewer’s actual Inbox.</p></div>
        <button className={s.light} disabled={!employee || !!busy} onClick={() => run("Refreshing", () => refresh())}>
          <RefreshCw size={16} />Refresh lists</button>
      </header>
      <div className={s.banner}><ShieldCheck size={17} /><span><strong>{backend}</strong> · Submissions and decisions change real records. Use test accounts only.</span></div>
      <div className={s.accounts}>
        {roles.map(role => {
          const session = sessions[role];
          return <section key={role} className={s.account}>
            <div className={s.badge}>{role === "Employee" ? <UserRound size={20}/> : role}</div>
            <div className={s.grow}><small>{role === "Employee" ? "Employee" : role + " reviewer"}</small>
              <strong>{session ? nameOf(session.user) : "Not connected"}</strong>
              {session && <small>{session.user.projectCode || session.user.projectId}</small>}</div>
            <button disabled={!!busy} aria-label={(session ? "Disconnect " : "Connect ") + role} className={s.light}
              onClick={() => session ? disconnect(role) : (setError(""), setLogin(role))}>
              {session ? <LogOut size={16}/> : <><LogIn size={15}/> Sign in</>}</button>
          </section>;
        })}
      </div>
      <div aria-live="polite" className={s.feedback}>
        {busy ? busy + "…" : notice || (updated ? "Last checked " + updated : employee ? "Refresh lists to check the latest status." : "Connect the employee first. Test sessions clear when you reload this tab.")}
      </div>
      {error && !login && <div role="alert" className={s.error}>{error}</div>}
      <div className={s.grid}>
        <section className={s.panel}>
          <h2>New claim</h2><p>Employee · GET /claims/types</p>
          {!employee ? <button className={s.primary} onClick={() => setLogin("Employee")}>Connect employee <ArrowRight size={16}/></button> :
            <>
              <button disabled={!!busy} className={s.link} onClick={() => run("Loading types", () => refresh(sessions, selected, page, true))}>Reload types and route</button>
              {preview?.isEnabled && <div className={s.route}><small>APPROVAL PREVIEW</small>
                {preview.levels.map(l => <div key={l.level}><b>L{l.level}</b> {l.approverName} · {l.timeLimitDays} days</div>)}
                {!!preview.skippedLevels.length && <p>Skipped {preview.skippedLevels.map(n => "L" + n).join(", ")}</p>}
                {preview.routesToProjectAdmin && <div>Project Admin</div>}
              </div>}
              {types && !types.data.length && <p>No active claim types.</p>}
              <form onSubmit={create}><fieldset disabled={!!busy}>
                <label>Claim type<select required value={typeId} onChange={e => {
                  const id = e.target.value;
                  setTypeId(id); setSchema(undefined);
                  if (id) void run("Loading form", async () => {
                    const result = await request<Schema>("/claims/form/" + encodeURIComponent(id), employee);
                    setSchema(result.data);
                  });
                }}><option value="">Choose a claim type</option>{types?.data.map(t => <option value={t.claimTypeId} key={t.claimTypeId}>{t.name}</option>)}</select></label>
                {schema && <>
                  <label>Claim date<input name="date" type="date" defaultValue={localDate()} max={localDate()} required /></label>
                  {rate?.isEnabled ? <p>Calculated at ₹{rate.ratePerKm} per km from {rate.kmFieldKey}.</p> :
                    <label>Amount (₹)<input type="number" step="0.01" min="0.01" name="amount" required /></label>}
                  {fields.map(field => <label key={field.fieldKey}>{field.label}{field.required && " *"}<DynamicInput field={field}/></label>)}
                  <button className={s.primary}>Submit claim <ArrowRight size={16}/></button>
                </>}
              </fieldset></form>
              {types && <Json label="Claim types response" value={types}/>}
              {schema && <Json label="Form schema" value={schema}/>}
            </>}
        </section>
        <section className={s.panel}>
          <div className={s.between}><h2>Track a claim</h2>{status && <b className={s.status}>{status}</b>}</div>
          {!employee ? <div className={s.empty}><Activity size={32}/><h3>Waiting for an employee</h3>
            <p>Select an existing claim or submit a new one. This panel compares the report, Raised by Me and both reviewer Inboxes.</p></div> :
          <>
            <label>Employee report<select disabled={!!busy || !report?.claims.length} value={selected} onChange={e => {
              const id = e.target.value; setSelected(id);
              void run("Checking Inboxes", () => loadInboxes(sessions, id));
            }}>
              {!claim && <option value={selected}>{selected ? "Claim outside this page · " + selected : "No claims on this page"}</option>}
              {report?.claims.map(c => <option key={c.static.claimId} value={c.static.claimId}>
                {c.static.claimNumber} · {c.static.claimTypeName} · ₹{c.static.amount} · {c.workflowStatusLabel || c.static.status}
              </option>)}
            </select></label>
            <div className={s.between}><small>{selected || "No selection"}</small>
              <div className={s.actions}>
                <button className={s.light} aria-label="Previous page" disabled={!!busy || page <= 1} onClick={() => run("Loading report", () => refresh(sessions, "", page - 1))}><ChevronLeft size={16}/></button>
                <small>{page} / {report?.pagination?.totalPages || 1}</small>
                <button className={s.light} aria-label="Next page" disabled={!!busy || page >= (report?.pagination?.totalPages || 1)} onClick={() => run("Loading report", () => refresh(sessions, "", page + 1))}><ChevronRight size={16}/></button>
              </div>
            </div>
            {selected && <>
              {warning && <div role="alert" className={s.error}>{warning}</div>}
              <h3>Saved approval route</h3>
              <div className={s.route}>
                {route?.levels.map(l => <div key={l.level}><b>L{l.level}</b>{l.approverName} · {l.timeLimitDays} days</div>)}
                {!!route?.skippedLevels.length && <p>Skipped {route.skippedLevels.map(n => "L" + n).join(", ")}</p>}
                {route?.routesToProjectAdmin && <div>Project Admin</div>}
                {!route && <p>No saved manager preview on this claim.</p>}
              </div>
              <h3>List responses</h3>
              <div className={s.row}>
                <strong>Claim report</strong><small>GET /claims/my-report</small>
                {claim && <><p>{claim.static.status} · {claim.workflowStatusLabel} {claim.pendingApproverName && " · " + claim.pendingApproverName}</p>
                  <Json label="Report card JSON" value={claim}/></>}
              </div>
              {roles.map(role => {
                const row = rows[role];
                const item = row?.item;
                const assigned = role !== "Employee";
                return <div className={s.row} key={role}>
                  <strong>{assigned ? role + " · Assigned to Me" : "Employee · Raised by Me"}</strong>
                  <small>GET /inbox/{assigned ? "assigned-to-me" : "raised-by-me"}</small>
                  {row?.error ? <p role="alert">{row.error}</p> : !sessions[role] ? <p>Sign in to check this list.</p> :
                    !item ? <p>{busy ? "Checking…" : "No matching item in this list."}</p> : <>
                      <p>{item.currentStatus} · {item.workflowStatusLabel} {item.pendingApproverName && " · " + item.pendingApproverName}</p>
                      {assigned && !item.pendingProjectAdminApproval && role !== "L" + item.currentLevel && <p role="alert">This user is assigned at L{item.currentLevel}. Connect them in the correct reviewer slot.</p>}
                      {assigned && <div className={s.actions}>{(["approve", "reject"] as const).map(action =>
                        <button key={action} disabled={!!busy || !canDecide(item, selected, role, action)}
                          className={action === "approve" ? s.primary : s.danger}
                          onClick={() => run("Loading decision", () => startReview(role, action, item))}>
                          {action === "approve" ? <><Check size={16}/>Approve</> : <><X size={16}/>Reject</>}
                        </button>)}</div>}
                      <Json label="Inbox item JSON" value={item}/>
                    </>}
                </div>;
              })}
              <h3>Decision history</h3>
              {claim?.approvalHistorySummary?.map((h,i) => <div key={i} className={s.history}>
                <strong>{h.level ? "L" + h.level + " · " : ""}{h.action}</strong><span>{h.approverName}</span>
                <small>{h.actionDate && new Date(h.actionDate).toLocaleString()}</small></div>)}
              {!claim?.approvalHistorySummary?.length && <p>No recorded decisions.</p>}
            </>}
          </>}
        </section>
      </div>
    </div>
    {(login || review) && <div className={s.overlay}><div className={s.dialog} role="dialog" aria-modal="true" aria-label="Test session action">
        {login && <form onSubmit={signIn}>
          <h2>Connect {login}</h2><p>Use a test account in the same project. Credentials are sent to local Infield Core. Sessions stay in this tab’s memory.</p>
          {error && <p role="alert">{error}</p>}
          <fieldset disabled={!!busy}>
            <label>Email or phone<input required name="email" autoComplete="off" /></label>
            <label>Password<input required name="password" type="password" autoComplete="off" /></label>
            <button className={s.primary}>Sign in</button>
            {user?.projectId && <button type="button" className={s.light} onClick={() => run("Connecting", async () => {
              const accessToken = apiClient.getAccessToken();
              if (!accessToken) throw new Error("Sign in with a test account instead.");
              await connect(login, { user, accessToken });
            })}>Use portal session · {nameOf(user)}</button>}
          </fieldset>
        </form>}
        {review && <form onSubmit={decide}>
          <h2>{review.action === "approve" ? "Approve" : "Reject"} {claim?.static.claimNumber || selected}?</h2>
          <p>{review.role} · {nameOf(sessions[review.role]!.user)} · This saves a real decision.</p>
          {rules?.blockedMessage && <p role="alert">{rules.blockedMessage}</p>}
          {rules?.showDropdown && <label>Reason<select value={reason} required={rules.reasonRequired} onChange={e => setReason(e.target.value)}>
            <option value="">Choose reason</option>{rules.options.map(o => <option value={o.key} key={o.key}>{o.label}</option>)}
          </select></label>}
          <label>Remarks<textarea name="remarks" required={rules?.remarksRequired ?? review.item.availableActions?.find(a => a.actionKey === review.action)?.remarksRequired} /></label>
          <button disabled={!!busy || !!rules?.blockedMessage} className={review.action === "approve" ? s.primary : s.danger}>Confirm {review.action === "approve" ? "approval" : "rejection"}</button>
        </form>}
        <button disabled={!!busy} className={s.link} onClick={() => { setLogin(undefined); setReview(undefined); setError(""); }}>Cancel</button>
    </div></div>}
  </main>;
}
