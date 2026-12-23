"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { If2Toast, type ToastState } from "@/components/accounts/if2-toast";
import { formatApiError } from "@/lib/api";
import { designationService, type Designation } from "@/lib/api/designation-service";
import {
  rbacService,
  type AccessProfile,
  type HistoryEntry,
  type RbacModule,
  type SubAdmin,
} from "@/lib/api/rbac-service";
import { SUB_ADMINS_CHANGED } from "@/hooks/use-sub-admins-menu";
import { useProjectContext } from "@/lib/project-admin/project-context";
import { useAuth } from "@/lib/auth/auth-context";
import { actionNames, historyRows, moduleNames } from "@/lib/rbac/profile-rules";
import { ProfileEditor } from "./profile-editor";
import { Dialog, SubAdminDialog } from "./sub-admin-dialog";

type Tab = "people" | "profiles" | "history";
type Asking =
  | { kind: "on" | "off" }
  | { kind: "form"; person: SubAdmin | null }
  | { kind: "deactivate"; person: SubAdmin }
  | { kind: "delete" | "in-use"; profile: AccessProfile };

interface PageData {
  enabled: boolean;
  modules: RbacModule[];
  profiles: AccessProfile[];
  people: SubAdmin[];
  history: HistoryEntry[];
  designations: Designation[];
}

const EMPTY: Omit<PageData, "enabled"> = {
  modules: [],
  profiles: [],
  people: [],
  history: [],
  designations: [],
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function fetchPage(projectId: string): Promise<PageData> {
  const { enabled } = await rbacService.getSettings(projectId);
  if (!enabled) return { enabled, ...EMPTY };
  const [modules, profiles, people, history, designations] = await Promise.all([
    rbacService.listModules(projectId),
    rbacService.listProfiles(projectId),
    rbacService.listSubAdmins(projectId),
    rbacService.listHistory(projectId),
    designationService.listByProject(projectId),
  ]);
  return { enabled, modules, profiles, people, history, designations };
}

export function SubAdminsPage() {
  const { projectId, projectName, loading: projectLoading } = useProjectContext();
  const { user } = useAuth();
  const isSuperAdmin = (user?.role ?? "").toUpperCase() === "SUPER_ADMIN";

  const [data, setData] = useState<PageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("people");
  const [asking, setAsking] = useState<Asking | null>(null);
  const [editing, setEditing] = useState<AccessProfile | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const load = useCallback(async () => {
    if (!projectId) return;
    try {
      setData(await fetchPage(projectId));
      setError(null);
    } catch (err) {
      setError(formatApiError(err, "Couldn't load sub-admins"));
    }
  }, [projectId]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const designationNames = useMemo(
    () => new Map((data?.designations ?? []).map((item) => [item.id, item.name])),
    [data?.designations],
  );

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      setAsking(null);
      setToast({ type: "success", message: done });
    } catch (err) {
      setAsking(null);
      setToast({ type: "error", message: formatApiError(err, "That didn't work. Try again.") });
    } finally {
      setBusy(false);
      await load();
    }
  }

  const setEnabled = (enabled: boolean) =>
    run(async () => {
      await rbacService.setEnabled(projectId, enabled);
      window.dispatchEvent(new Event(SUB_ADMINS_CHANGED));
      if (enabled) setTab("profiles");
    }, enabled ? "Sub-admins turned on" : "Sub-admins turned off");

  if (error) {
    return <div className="if2-banner error" role="alert">{error}</div>;
  }
  if (projectLoading || !data) {
    return <div className="pa-loading">Loading sub-admins…</div>;
  }

  if (editing) {
    return (
      <ProfileEditor
        projectName={projectName}
        profile={editing === "new" ? null : editing}
        modules={data.modules}
        onCancel={() => setEditing(null)}
        onSave={async (input) => {
          if (editing === "new") await rbacService.createProfile(projectId, input);
          else await rbacService.updateProfile(projectId, editing.id, input);
          setEditing(null);
          setToast({ type: "success", message: "Access profile saved" });
          await load();
        }}
      />
    );
  }

  const { enabled, modules, profiles, people, designations } = data;
  const seenBy = (person: SubAdmin) =>
    person.employeeScope === "ALL"
      ? "Everyone"
      : person.designationIds.map((id) => designationNames.get(id) ?? "Removed designation").join(", ");
  const locked = (item: { beyondYourAccess: string[] }) => (
    <span className="rbac-muted">
      Has {item.beyondYourAccess.join(", ")}. Only a Super Admin can change this
    </span>
  );
  const history = historyRows(data.history, modules, designationNames);

  return (
    <div className="rbac-page">
      <div className="pa-page-header">
        <div>
          <div className="pa-eyebrow">Setup</div>
          <h1 className="pa-page-title">Sub-admins</h1>
          <div className="pa-page-desc">
            Give someone part of the portal, without a full Project Admin login.
          </div>
        </div>
        {enabled && isSuperAdmin ? (
          <div className="pa-actions">
            <span className="status-pill status-active">
              <span className="status-dot" aria-hidden="true" />
              Sub-admins on
            </span>
            <button type="button" className="btn btn-secondary" onClick={() => setAsking({ kind: "off" })}>
              Turn off
            </button>
          </div>
        ) : null}
      </div>

      {!enabled ? (
        <section className="rbac-card rbac-off">
          <h2>Sub-admins are off for this project</h2>
          {isSuperAdmin ? (
            <>
              <p>
                Turn this on so you and this project&rsquo;s Project Admins can add people who open
                only the modules you choose.
              </p>
              <button type="button" className="btn btn-primary" onClick={() => setAsking({ kind: "on" })}>
                Turn on sub-admins
              </button>
              <h3>What stays the same</h3>
              <ul>
                <li>Project Admins, managers and employees keep the access they have today</li>
                <li>Attendance, leave and claim requests go to the same people</li>
                <li>Reports and the mobile app don&rsquo;t change</li>
              </ul>
            </>
          ) : (
            <p>Ask a Super Admin to turn this on.</p>
          )}
        </section>
      ) : (
        <>
          <div className="tab-bar" role="tablist" aria-label="Sub-admins">
            {([
              ["people", "Sub-admins"],
              ["profiles", "Access profiles"],
              ["history", "History"],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                className={`tab-btn${tab === key ? " active" : ""}`}
                onClick={() => setTab(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "people" ? (
            <section className="data-table-wrap">
              <div className="data-table-toolbar">
                <span className="dt-count">{count(people.length, "sub-admin")}</span>
                {profiles.length ? (
                  <button type="button" className="btn btn-primary" onClick={() => setAsking({ kind: "form", person: null })}>
                    Add sub-admin
                  </button>
                ) : null}
              </div>
              {!profiles.length ? (
                <Empty
                  title="Create an access profile first"
                  text="A profile says which modules someone can open. Then you can add people to it."
                  button="New access profile"
                  onClick={() => setEditing("new")}
                />
              ) : !people.length ? (
                <Empty title="No sub-admins yet" text="Add the first person and choose what they can open." />
              ) : (
                <Table head={["Name", "Access profile", "Employees they see", "Action"]}>
                  {people.map((person) => {
                    const name = `${person.firstName} ${person.lastName}`.trim();
                    return (
                      <tr key={person.id}>
                        <th scope="row">
                          {name}
                          <span className="rbac-sub">{person.email}</span>
                        </th>
                        <td>{person.accessProfileName ?? "Removed profile"}</td>
                        <td>{seenBy(person)}</td>
                        <td>
                          {person.editable ? (
                            <div className="rbac-row-actions">
                              <button type="button" className="btn btn-secondary btn-sm" aria-label={`Change access for ${name}`} onClick={() => setAsking({ kind: "form", person })}>
                                Change access
                              </button>
                              <button type="button" className="btn btn-danger btn-sm" aria-label={`Deactivate ${name}`} onClick={() => setAsking({ kind: "deactivate", person })}>
                                Deactivate
                              </button>
                            </div>
                          ) : (
                            locked(person)
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </Table>
              )}
            </section>
          ) : null}

          {tab === "profiles" ? (
            <section className="data-table-wrap">
              <div className="data-table-toolbar">
                <span className="dt-count">{count(profiles.length, "access profile")}</span>
                <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
                  New access profile
                </button>
              </div>
              {profiles.length ? (
                <Table head={["Profile", "Can view", "Can edit", "Sensitive actions", "Used by", "Action"]}>
                  {profiles.map((profile) => (
                    <tr key={profile.id}>
                      <th scope="row">{profile.name}</th>
                      <td>{moduleNames(profile, "VIEW", modules) || "—"}</td>
                      <td>{moduleNames(profile, "EDIT", modules) || "—"}</td>
                      <td>{actionNames(profile) || "None"}</td>
                      <td>{profile.usedBy ? count(profile.usedBy, "person", "people") : "No one"}</td>
                      <td>
                        {profile.editable ? (
                          <div className="rbac-row-actions">
                            <button type="button" className="btn btn-secondary btn-sm" aria-label={`Edit ${profile.name}`} onClick={() => setEditing(profile)}>
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              aria-label={`Delete ${profile.name}`}
                              onClick={() => setAsking({ kind: profile.usedBy ? "in-use" : "delete", profile })}
                            >
                              Delete
                            </button>
                          </div>
                        ) : (
                          locked(profile)
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
              ) : (
                <Empty title="No access profiles yet" text="Create one for each kind of person, for example Claims team." />
              )}
            </section>
          ) : null}

          {tab === "history" ? (
            <section className="data-table-wrap">
              <div className="data-table-toolbar">
                <span className="dt-count">{count(history.length, "change")}</span>
              </div>
              <Table head={["When", "Changed by", "What changed", "Before", "After"]}>
                {history.map((row) => (
                  <tr key={row.id}>
                    <td className="rbac-when">
                      {new Date(row.at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                    </td>
                    <td>{row.by}</td>
                    <th scope="row">{row.what}</th>
                    <td>{row.before}</td>
                    <td>{row.after}</td>
                  </tr>
                ))}
              </Table>
            </section>
          ) : null}
        </>
      )}

      {asking?.kind === "form" ? (
        <SubAdminDialog
          person={asking.person}
          profiles={profiles}
          modules={modules}
          designations={designations}
          onClose={() => {
            setAsking(null);
            void load();
          }}
          onSave={async (input) => {
            if (asking.person) {
              await rbacService.updateSubAdmin(projectId, asking.person.id, input);
              setAsking(null);
              setToast({ type: "success", message: "Access changed" });
              await load();
              return null;
            }
            return (await rbacService.createSubAdmin(projectId, input)).tempPassword;
          }}
        />
      ) : null}

      {asking?.kind === "on" ? (
        <Dialog title="Turn on sub-admins?" confirm="Turn on" busy={busy} onClose={() => setAsking(null)} onConfirm={() => void setEnabled(true)}>
          This project&rsquo;s Project Admins will be able to add sub-admins too. Everyone else&rsquo;s access stays the same.
        </Dialog>
      ) : null}
      {asking?.kind === "off" ? (
        <Dialog title="Turn off sub-admins?" confirm="Turn off" danger busy={busy} onClose={() => setAsking(null)} onConfirm={() => void setEnabled(false)}>
          {people.length ? `${count(people.length, "sub-admin")} will lose access straight away. ` : ""}
          Access profiles are kept, so you can turn this on again later.
        </Dialog>
      ) : null}
      {asking?.kind === "deactivate" ? (
        <Dialog
          title={`Deactivate ${asking.person.firstName} ${asking.person.lastName}?`}
          confirm="Deactivate"
          danger
          busy={busy}
          onClose={() => setAsking(null)}
          onConfirm={() => void run(() => rbacService.deactivateSubAdmin(projectId, asking.person.id), "Sub-admin deactivated")}
        >
          They lose access straight away and can&rsquo;t sign in. Their past activity stays in the history.
        </Dialog>
      ) : null}
      {asking?.kind === "delete" ? (
        <Dialog
          title={`Delete ${asking.profile.name}?`}
          confirm="Delete profile"
          danger
          busy={busy}
          onClose={() => setAsking(null)}
          onConfirm={() => void run(() => rbacService.deleteProfile(projectId, asking.profile.id), "Access profile deleted")}
        >
          No sub-admin uses this profile. This can&rsquo;t be undone.
        </Dialog>
      ) : null}
      {asking?.kind === "in-use" ? (
        <Dialog title={`${asking.profile.name} is in use`} onClose={() => setAsking(null)}>
          {count(asking.profile.usedBy, "sub-admin uses", "sub-admins use")} this profile. Give them another profile first, then delete this one.
        </Dialog>
      ) : null}

      <If2Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

function Table({ head, children }: { head: string[]; children: React.ReactNode }) {
  return (
    <div className="rbac-table-scroll">
      <table className="rbac-table">
        <thead>
          <tr>
            {head.map((label) => (
              <th key={label} scope="col">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function Empty({ title, text, button, onClick }: { title: string; text: string; button?: string; onClick?: () => void }) {
  return (
    <div className="rbac-empty">
      <h2>{title}</h2>
      <p>{text}</p>
      {button ? (
        <button type="button" className="btn btn-primary" onClick={onClick}>{button}</button>
      ) : null}
    </div>
  );
}
