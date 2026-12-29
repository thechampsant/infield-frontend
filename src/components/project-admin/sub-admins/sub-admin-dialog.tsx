"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { formatApiError } from "@/lib/api";
import type { Designation } from "@/lib/api/designation-service";
import type {
  AccessProfile,
  CreateSubAdminInput,
  EmployeeScope,
  RbacModule,
  SubAdmin,
} from "@/lib/api/rbac-service";
import { actionNames, levelOf, moduleNames } from "@/lib/rbac/profile-rules";

function Frame({
  title,
  busy,
  onClose,
  footer,
  children,
}: {
  title: string;
  busy?: boolean;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="rbac-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="modal-header">
        <h2 className="modal-title" id={titleId}>{title}</h2>
        <button type="button" className="modal-close" aria-label="Close" onClick={onClose} disabled={busy}>
          <X />
        </button>
      </div>
      <div className="modal-body">{children}</div>
      <div className="modal-footer">{footer}</div>
    </dialog>
  );
}

/** A short question, or a message when there is nothing to confirm. */
export function Dialog({
  title,
  confirm,
  danger,
  busy,
  onClose,
  onConfirm,
  children,
}: {
  title: string;
  confirm?: string;
  danger?: boolean;
  busy?: boolean;
  onClose: () => void;
  onConfirm?: () => void;
  children: ReactNode;
}) {
  return (
    <Frame
      title={title}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            {confirm ? "Cancel" : "Close"}
          </button>
          {confirm ? (
            <button type="button" className={`btn ${danger ? "btn-danger" : "btn-primary"}`} onClick={onConfirm} disabled={busy}>
              {confirm}
            </button>
          ) : null}
        </>
      }
    >
      <p className="rbac-dialog-text">{children}</p>
    </Frame>
  );
}

type Errors = Partial<Record<"firstName" | "lastName" | "email" | "profile" | "scope" | "form", string>>;

export function SubAdminDialog({
  person,
  profiles,
  modules,
  designations,
  onClose,
  onSave,
}: {
  /** null when adding someone new. */
  person: SubAdmin | null;
  profiles: AccessProfile[];
  modules: RbacModule[];
  designations: Designation[];
  onClose: () => void;
  /** Resolves to the temporary password for a new sub-admin. */
  onSave: (input: CreateSubAdminInput) => Promise<string | null>;
}) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [profileId, setProfileId] = useState(person?.accessProfileId ?? "");
  const [scope, setScope] = useState<EmployeeScope | "">(person?.employeeScope ?? "");
  const [picked, setPicked] = useState<string[]>(person?.designationIds ?? []);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  /** Updates a field and drops the message under it. */
  function edit<T>(key: keyof Errors, set: (value: T) => void) {
    return (value: T) => {
      set(value);
      setErrors((current) => ({ ...current, [key]: undefined }));
    };
  }
  const chooseScope = edit("scope", setScope);

  const profile = profiles.find((item) => item.id === profileId);
  const summary = profile
    ? [
        ["View", moduleNames(profile, "VIEW", modules)],
        ["Edit", moduleNames(profile, "EDIT", modules)],
        ["Also", actionNames(profile)],
      ]
        .filter(([, text]) => text)
        .map(([label, text]) => `${label}: ${text}`)
        .join(". ")
    : "";

  async function save() {
    const next: Errors = {};
    if (!person) {
      if (!firstName.trim()) next.firstName = "Enter a first name";
      if (!lastName.trim()) next.lastName = "Enter a last name";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = "Enter a valid email address";
    }
    if (!profile) next.profile = "Choose an access profile";
    if (!scope) next.scope = "Choose which employees they can see";
    else if (scope === "DESIGNATIONS" && !picked.length) next.scope = "Choose at least one designation";
    setErrors(next);
    if (Object.keys(next).length || !scope) return;

    setBusy(true);
    try {
      const access = {
        accessProfileId: profileId,
        employeeScope: scope,
        ...(scope === "DESIGNATIONS" ? { designationIds: picked } : {}),
      };
      const created = await onSave(
        (person
          ? access
          : { ...access, firstName: firstName.trim(), lastName: lastName.trim(), email: email.trim() }) as CreateSubAdminInput,
      );
      if (created) setPassword(created);
    } catch (err) {
      setErrors({ form: formatApiError(err, "Couldn't save. Try again.") });
    } finally {
      setBusy(false);
    }
  }

  if (password) {
    return (
      <Frame
        title="Sub-admin added"
        onClose={onClose}
        footer={<button type="button" className="btn btn-primary" onClick={onClose}>Done</button>}
      >
        <p className="rbac-dialog-text">
          Share this temporary password with {firstName.trim()}. It is shown only once.
        </p>
        <label className="form-label" htmlFor="rbac-password">Temporary password</label>
        <div className="rbac-password">
          <input id="rbac-password" className="form-input" readOnly value={password} />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              navigator.clipboard.writeText(password).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      </Frame>
    );
  }

  return (
    <Frame
      title={person ? `Change access for ${person.firstName} ${person.lastName}` : "Add sub-admin"}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy}>
            {busy ? "Saving…" : person ? "Save access" : "Add sub-admin"}
          </button>
        </>
      }
    >
      {errors.form ? <div className="if2-banner error" role="alert">{errors.form}</div> : null}
      {!person ? (
        <div className="rbac-fields">
          <Field label="First name" value={firstName} onChange={edit("firstName", setFirstName)} error={errors.firstName} />
          <Field label="Last name" value={lastName} onChange={edit("lastName", setLastName)} error={errors.lastName} />
          <Field label="Email" type="email" value={email} onChange={edit("email", setEmail)} error={errors.email} wide />
        </div>
      ) : null}

      <div className="form-group">
        <label className="form-label" htmlFor="rbac-profile">Access profile</label>
        <select
          id="rbac-profile"
          className={`form-input${errors.profile ? " error" : ""}`}
          value={profileId}
          onChange={(event) => edit("profile", setProfileId)(event.target.value)}
        >
          <option value="">Choose a profile</option>
          {profiles.map((item) => (
            <option key={item.id} value={item.id} disabled={!item.editable}>
              {item.name}
              {item.editable ? "" : " (more access than you have)"}
            </option>
          ))}
        </select>
        {summary ? <p className="rbac-hint">{summary}.</p> : null}
        {errors.profile ? <div className="form-error" role="alert">{errors.profile}</div> : null}
      </div>

      <fieldset className="rbac-fieldset">
        <legend className="form-label">Employees they can see</legend>
        <label className="rbac-choice">
          <input type="radio" name="rbac-scope" checked={scope === "ALL"} onChange={() => chooseScope("ALL")} />
          Everyone in the project
        </label>
        <label className="rbac-choice">
          <input type="radio" name="rbac-scope" checked={scope === "DESIGNATIONS"} onChange={() => chooseScope("DESIGNATIONS")} />
          Only some designations
        </label>
        {scope === "DESIGNATIONS" ? (
          <div className="rbac-designations">
            {designations.map((item) => (
              <label key={item.id} className="rbac-choice">
                <input
                  type="checkbox"
                  checked={picked.includes(item.id)}
                  onChange={() =>
                    edit("scope", setPicked)(
                      picked.includes(item.id) ? picked.filter((id) => id !== item.id) : [...picked, item.id],
                    )
                  }
                />
                {item.name}
              </label>
            ))}
            {!designations.length ? <p className="rbac-hint">This project has no designations yet.</p> : null}
          </div>
        ) : null}
        {errors.scope ? <div className="form-error" role="alert">{errors.scope}</div> : null}
        {scope === "DESIGNATIONS" ? (
          <p className="rbac-note">
            {profile && levelOf(profile, "dashboards") !== "NONE"
              ? "Dashboards still show every employee. "
              : ""}
            Pages, reports and files that can&rsquo;t be limited this way won&rsquo;t open for them.
          </p>
        ) : null}
      </fieldset>
    </Frame>
  );
}

function Field({
  label,
  value,
  onChange,
  error,
  type = "text",
  wide,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  wide?: boolean;
}) {
  const id = useId();
  return (
    <div className={`form-group${wide ? " rbac-wide" : ""}`}>
      <label className="form-label" htmlFor={id}>{label}</label>
      <input
        id={id}
        type={type}
        className={`form-input${error ? " error" : ""}`}
        value={value}
        aria-invalid={Boolean(error)}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? <div className="form-error" role="alert">{error}</div> : null}
    </div>
  );
}
