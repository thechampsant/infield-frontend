"use client";

import { useState } from "react";
import { formatApiError } from "@/lib/api";
import type { AccessProfile, AccessProfileInput, RbacModule } from "@/lib/api/rbac-service";
import type { PageAccess } from "@/lib/auth/sub-admin";
import {
  ACTIONS,
  UPLOADERS,
  actionAllowed,
  levelOf,
  profileErrors,
  withLevel,
} from "@/lib/rbac/profile-rules";

const HINTS: Record<string, string> = {
  reports:
    "Only for the modules set above. Reports on users, stores and products also need Uploaders.",
  dashboards: "They'll see every employee on a dashboard. Only Super Admins can change dashboards.",
  uploaders: "Roles and Designations stay view only.",
};
const SETUP_KEYS = new Set(["uploaders", "form-builder", "reports", "dashboards"]);
const LEVELS: Array<[PageAccess, string]> = [
  ["NONE", "No access"],
  ["VIEW", "View"],
  ["EDIT", "Edit"],
];

export function ProfileEditor({
  projectName,
  profile,
  modules,
  onCancel,
  onSave,
}: {
  projectName: string;
  /** null for a new profile. */
  profile: AccessProfile | null;
  modules: RbacModule[];
  onCancel: () => void;
  onSave: (input: AccessProfileInput) => Promise<void>;
}) {
  const [draft, setDraft] = useState<AccessProfileInput>({
    name: profile?.name ?? "",
    grants: profile?.grants ?? [],
    actions: profile?.actions ?? [],
    bulkUploaders: profile?.bulkUploaders ?? [],
  });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const errors = tried ? profileErrors(draft) : {};

  // Keep a module that is in the profile even if it was since turned off.
  const shown = modules.filter((module) => module.active || levelOf(draft, module.key) !== "NONE");
  const groups: Array<[string, RbacModule[]]> = [
    ["Modules", shown.filter((module) => !SETUP_KEYS.has(module.key))],
    ["Setup and reports", shown.filter((module) => SETUP_KEYS.has(module.key))],
  ];
  const menu = shown.filter((module) => levelOf(draft, module.key) !== "NONE");

  async function save() {
    setTried(true);
    if (Object.keys(profileErrors(draft)).length) return;
    setBusy(true);
    setFailure(null);
    try {
      await onSave({ ...draft, name: draft.name.trim() });
    } catch (err) {
      setFailure(formatApiError(err, "Couldn't save the profile. Try again."));
      setBusy(false);
    }
  }

  const toggle = <T,>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter((entry) => entry !== item) : [...list, item];

  return (
    <div className="rbac-page">
      <button type="button" className="rbac-back" onClick={onCancel}>‹ Access profiles</button>
      <div className="pa-page-header">
        <h1 className="pa-page-title">{profile ? profile.name : "New access profile"}</h1>
        <div className="pa-actions">
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={busy}>
            {busy ? "Saving…" : "Save profile"}
          </button>
        </div>
      </div>

      {failure ? <div className="if2-banner error" role="alert">{failure}</div> : null}
      {profile?.usedBy ? (
        <div className="pa-info-banner">
          {profile.usedBy === 1 ? "1 person uses" : `${profile.usedBy} people use`} this profile. Changes apply from their next click.
        </div>
      ) : null}

      <div className="rbac-editor">
        <div>
          <section className="rbac-card">
            <label className="form-label" htmlFor="rbac-profile-name">Profile name</label>
            <input
              id="rbac-profile-name"
              className={`form-input${errors.name ? " error" : ""}`}
              maxLength={60}
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
            {errors.name ? <div className="form-error" role="alert">{errors.name}</div> : null}
          </section>

          <section className="rbac-card">
            <p className="rbac-muted">
              View opens the module but nothing can be saved, uploaded or deleted.
            </p>
            {errors.grants ? <div className="form-error" role="alert">{errors.grants}</div> : null}
            {groups.map(([title, list]) =>
              list.length ? (
                <div key={title} className="rbac-group">
                  <h2>{title}</h2>
                  {list.map((module) => (
                    <fieldset key={module.key} className="rbac-level" disabled={!module.canGrant}>
                      <legend>
                        {module.label}
                        {!module.canGrant ? (
                          <span className="rbac-sub">You don&rsquo;t have this yourself, so you can&rsquo;t give it.</span>
                        ) : HINTS[module.key] ? (
                          <span className="rbac-sub">{HINTS[module.key]}</span>
                        ) : null}
                      </legend>
                      <div className="rbac-segments">
                        {LEVELS.filter(([level]) => level !== "EDIT" || !module.viewOnly).map(([level, label]) => (
                          <label key={level}>
                            <input
                              type="radio"
                              name={`level-${module.key}`}
                              checked={levelOf(draft, module.key) === level}
                              onChange={() => setDraft(withLevel(draft, module.key, level))}
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  ))}
                </div>
              ) : null,
            )}
          </section>

          <section className="rbac-card">
            <h2>Sensitive actions</h2>
            <p className="rbac-muted">These are never included in View or Edit. Tick each one on its own.</p>
            {ACTIONS.map(({ key, label, note }) => (
              <div key={key}>
                <label className="rbac-choice">
                  <input
                    type="checkbox"
                    checked={draft.actions.includes(key)}
                    disabled={!actionAllowed(draft, key)}
                    onChange={() => {
                      const actions = toggle(draft.actions, key);
                      setDraft({
                        ...draft,
                        actions,
                        bulkUploaders: actions.includes("BULK_UPLOAD") ? draft.bulkUploaders : [],
                      });
                    }}
                  />
                  <span>
                    {label} <span className="rbac-muted">{note}</span>
                  </span>
                </label>
                {key === "BULK_UPLOAD" && draft.actions.includes(key) ? (
                  <fieldset className="rbac-fieldset rbac-designations">
                    <legend className="form-label">Which uploaders?</legend>
                    {UPLOADERS.map((uploader) => (
                      <label key={uploader.key} className="rbac-choice">
                        <input
                          type="checkbox"
                          checked={draft.bulkUploaders.includes(uploader.key)}
                          onChange={() =>
                            setDraft({ ...draft, bulkUploaders: toggle(draft.bulkUploaders, uploader.key) })
                          }
                        />
                        {uploader.label}
                      </label>
                    ))}
                    {errors.uploaders ? <div className="form-error" role="alert">{errors.uploaders}</div> : null}
                  </fieldset>
                ) : null}
              </div>
            ))}
          </section>
        </div>

        <aside className="rbac-card rbac-preview" aria-live="polite">
          <h2>What they&rsquo;ll see</h2>
          <p className="rbac-muted">{projectName}</p>
          {menu.length ? (
            <ul>
              {menu.map((module) => (
                <li key={module.key}>
                  {module.label}
                  <span className="rbac-tag">{levelOf(draft, module.key) === "EDIT" ? "Edit" : "View"}</span>
                </li>
              ))}
              {draft.actions.includes("APPROVE_REQUESTS") ? (
                <li>
                  Inbox
                  <span className="rbac-tag">Approve</span>
                </li>
              ) : null}
            </ul>
          ) : (
            <p>Nothing yet. Set a module to View or Edit.</p>
          )}
          <p className="rbac-muted">Everything else is hidden from the menu and blocked if opened by link.</p>
        </aside>
      </div>
    </div>
  );
}
