"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Copy, Pencil, Plus, Power, FolderOpen, Trash2 } from "lucide-react";
import { If2Toast, type ToastState } from "@/components/accounts/if2-toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  ApiError,
  designationService,
  featureConfigService,
  formatApiError,
  type Designation,
} from "@/lib/api";

import { documentsConfigModuleKey, documentsConfigService, type DocumentsConfiguration } from "@/lib/api/documents-config-service";

import { useAuth } from "@/lib/auth/auth-context";
import { canManageModules } from "@/lib/auth/permissions";
import { subAdminAccess } from "@/lib/auth/sub-admin";

type View = "list" | "editor";

interface EditorState {
  id?: string;
  name: string;
  applicableDesignations: string[];
}

function emptyEditor(): EditorState {
  return { name: "", applicableDesignations: [] };
}

function toEditor(config: DocumentsConfiguration): EditorState {
  return {
    id: config.id,
    name: config.name,
    applicableDesignations: config.applicableDesignations,
  };
}

function designationNames(ids: string[], designations: Designation[]): string {
  if (!ids.length) return "No designations";
  const names = ids
    .map((id) => designations.find((designation) => designation.id === id)?.name)
    .filter(Boolean) as string[];
  if (!names.length) return `${ids.length} designation${ids.length === 1 ? "" : "s"}`;
  if (names.length <= 2) return names.join(", ");
  return `${names.slice(0, 2).join(", ")} +${names.length - 2}`;
}

function validate(editor: EditorState): string[] {
  const errors: string[] = [];
  if (!editor.name.trim()) errors.push("Configuration name is required.");
  if (editor.name.trim().length > 160) {
    errors.push("Configuration name must be 160 characters or fewer.");
  }
  if (!editor.applicableDesignations.length) {
    errors.push("Select at least one applicable designation.");
  }
  return errors;
}

interface DocumentsConfigPageProps {
  projectId: string;
  projectName?: string;
  accountCode?: string;
  projectCode?: string;
}

export function DocumentsConfigPage({ projectId }: DocumentsConfigPageProps) {
  const { user } = useAuth();
  const canManage = canManageModules(user, "resources");
  const canView = canManage || Boolean(subAdminAccess(user)?.modules.resources);
  const [view, setView] = useState<View>("list");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [configs, setConfigs] = useState<DocumentsConfiguration[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [activeConfigIds, setActiveConfigIds] = useState<Set<string>>(new Set());
  const [togglingConfigId, setTogglingConfigId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<DocumentsConfiguration | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const [editor, setEditor] = useState<EditorState>(emptyEditor());
  const [errors, setErrors] = useState<string[]>([]);
  const [conflictDesignationIds, setConflictDesignationIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!canView) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [configList, designationList, featureConfig] = await Promise.all([
        documentsConfigService.list(projectId),
        designationService.listByProject(projectId),
        featureConfigService.getRawByProject(projectId),
      ]);
      const activeKeys = new Set(
        (featureConfig?.modules ?? [])
          .filter((module) => module.isActive)
          .map((module) => module.key),
      );
      setConfigs(configList);
      setDesignations(designationList);
      setActiveConfigIds(
        new Set(
          configList
            .filter((config) => activeKeys.has(documentsConfigModuleKey(config.id)))
            .map((config) => config.id),
        ),
      );
    } catch (err) {
      setLoadError(formatApiError(err, "Failed to load Documents configurations"));
    } finally {
      setLoading(false);
    }
  }, [projectId, canView]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  const startCreate = useCallback(() => {
    setEditor(emptyEditor());
    setErrors([]);
    setConflictDesignationIds([]);
    setView("editor");
  }, []);

  const startEdit = useCallback(
    (config: DocumentsConfiguration) => {
      setEditor(toEditor(config));
      setErrors([]);
      setConflictDesignationIds([]);
      setView("editor");
    },
    [],
  );

  /** Designations claimed by OTHER configs — no extra fetch needed. */
  const usedDesignations = useMemo(() => {
    const used = new Map<string, string>();
    configs.forEach((config, index) => {
      if (editor.id && config.id === editor.id) return;
      const label = config.name?.trim() || `Configuration ${index + 1}`;
      config.applicableDesignations.forEach((id) => used.set(id, label));
    });
    return used;
  }, [configs, editor.id]);

  const toggleDesignation = useCallback((id: string) => {
    setConflictDesignationIds([]);
    setEditor((current) => ({
      ...current,
      applicableDesignations: current.applicableDesignations.includes(id)
        ? current.applicableDesignations.filter((value) => value !== id)
        : [...current.applicableDesignations, id],
    }));
  }, []);

  const saveConfig = useCallback(async () => {
    const validationErrors = validate(editor);
    setErrors(validationErrors);
    if (validationErrors.length > 0) return;

    setSaving(true);
    try {
      const input = {
        name: editor.name,
        applicableDesignations: editor.applicableDesignations,
      };
      if (editor.id) {
        await documentsConfigService.update(editor.id, projectId, input);
      } else {
        await documentsConfigService.create({ ...input, projectId });
      }
      await load();
      setToast({ type: "success", message: "Documents configuration saved." });
      setView("list");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const details = (err.details ?? {}) as Record<string, unknown>;
        const ids = Array.isArray(details.conflictingDesignationIds)
          ? details.conflictingDesignationIds.map(String).filter(Boolean)
          : [];
        if (ids.length) setConflictDesignationIds(ids);
      }
      setToast({ type: "error", message: formatApiError(err, "Failed to save Documents configuration") });
    } finally {
      setSaving(false);
    }
  }, [editor, load, projectId]);

  const cloneConfig = useCallback(
    async (config: DocumentsConfiguration) => {
      try {
        await documentsConfigService.clone(config.id, projectId);
        await load();
        setToast({ type: "success", message: `Cloned "${config.name}". Assign designations to the copy.` });
      } catch (err) {
        setToast({ type: "error", message: formatApiError(err, "Failed to clone configuration") });
      }
    },
    [load, projectId],
  );

  const deleteConfig = useCallback(async () => {
    if (!confirmDelete) return;
    try {
      await documentsConfigService.remove(confirmDelete.id, projectId);
      await load();
      setToast({ type: "success", message: `Deleted "${confirmDelete.name}".` });
    } catch (err) {
      setToast({ type: "error", message: formatApiError(err, "Failed to delete configuration") });
    } finally {
      setConfirmDelete(null);
    }
  }, [confirmDelete, load, projectId]);

  const toggleConfigActivation = useCallback(
    async (config: DocumentsConfiguration, enabled: boolean) => {
      setTogglingConfigId(config.id);
      try {
        if (enabled) {
          await documentsConfigService.activateConfiguration(config.id, projectId);
        } else {
          await documentsConfigService.deactivateConfiguration(config.id, projectId);
        }
        await load();
        setToast({
          type: "success",
          message: `${config.name} ${enabled ? "enabled" : "disabled"}.`,
        });
      } catch (err) {
        setToast({ type: "error", message: formatApiError(err, "Failed to update configuration status") });
      } finally {
        setTogglingConfigId(null);
      }
    },
    [load, projectId],
  );

  if (!canView) return <div className="pa-info-banner">You do not have permission to manage Documents configurations.</div>;

  if (loading) {
    return (
      <div className="sp-config-page">
        <div className="edit-skeleton">
          <div className="skeleton-section" />
          <div className="skeleton-section" />
        </div>
      </div>
    );
  }

  // ── Editor ────────────────────────────────────────────────────────────────
  if (loadError) return (
    <div className="sp-config-page" role="alert">
      <p>{loadError}</p>
      <button type="button" className="btn btn-secondary" onClick={() => void load()}>Retry</button>
    </div>
  );

  if (view === "editor") {
    return (
      <div className="sp-config-page">
        <header className="sp-page-head">
          <button type="button" className="sp-back" onClick={() => setView("list")}>
            <ArrowLeft size={16} /> All configurations
          </button>
          <h1>{editor.id ? "Edit Documents configuration" : "New Documents configuration"}</h1>
          <p>Choose which designations can access official letters in the app.</p>
        </header>

        {errors.length > 0 ? (
          <ul className="sp-errors">
            {errors.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        ) : null}


        <section className="sp-section-card">
          <h2>Configuration name</h2>
          <input
            className="form-input"
            value={editor.name}
            maxLength={160}
            placeholder="e.g. Apple iPRO Documents"
            aria-label="Configuration name"
            onChange={(event) => setEditor((current) => ({ ...current, name: event.target.value }))}
          />
        </section>

        <section className="sp-section-card">
          <h2>Applicable designations</h2>
          <p className="sp-section-hint">
            One configuration per designation. Designations already assigned elsewhere cannot be picked.
          </p>
          <div className="sp-designation-grid">
            {designations.map((designation) => {
              const selected = editor.applicableDesignations.includes(designation.id);
              const usedBy = usedDesignations.get(designation.id);
              const blocked = Boolean(usedBy && !selected);
              const conflict = conflictDesignationIds.includes(designation.id);
              return (
                <label
                  key={designation.id}
                  className={`sp-designation-option${selected ? " selected" : ""}${
                    blocked ? " disabled" : ""
                  }${conflict ? " conflict" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={selected}
                    disabled={blocked || saving}
                    onChange={() => toggleDesignation(designation.id)}
                  />
                  <span>{designation.name}</span>
                  {usedBy ? <small>Assigned to {usedBy}</small> : null}
                </label>
              );
            })}
          </div>
        </section>

        <footer className="sp-editor-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setView("list")} disabled={saving}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void saveConfig()}
            disabled={saving}
          >
            {saving ? "Saving..." : "Submit"}
          </button>
        </footer>

        {toast ? <If2Toast toast={toast} onDismiss={() => setToast(null)} /> : null}
      </div>
    );
  }

  // ── List ──────────────────────────────────────────────────────────────────
  return (
    <div className="sp-config-page">
      <header className="sp-page-head">
        <h1>Documents</h1>
        <p>
          Manage access to official letters in the Documents tab on the app Profile screen.
        </p>
      </header>

      {configs.length === 0 ? (
        <div className="sp-empty">
          <FolderOpen size={28} aria-hidden="true" />
          <h2>No Documents configurations yet</h2>
          {canManage ? (
            <>
              <p>Create the first configuration and select the applicable designations.</p>
              <button type="button" className="btn btn-primary" onClick={startCreate}>
                <Plus size={15} /> Create configuration
              </button>
            </>
          ) : null}
        </div>
      ) : (
        <div className="sp-config-grid">
          {configs.map((config, index) => {
            const enabled = activeConfigIds.has(config.id);
            return (
              <article key={config.id} className="sp-config-card">
                <span className="sp-config-index">{index + 1}</span>
                <h2>{config.name}</h2>
                <span className={`sp-status${enabled ? " active" : ""}`}>
                  {enabled ? "Enabled" : "Disabled"}
                </span>
                <p className="sp-config-designations">
                  {designationNames(config.applicableDesignations, designations)}
                </p>
                {canManage ? (
                  <div className="sp-card-actions">
                    <button
                      type="button"
                      disabled={togglingConfigId === config.id}
                      onClick={() => void toggleConfigActivation(config, !enabled)}
                    >
                      <Power size={15} /> {togglingConfigId === config.id ? "Saving..." : enabled ? "Disable" : "Enable"}
                    </button>
                    <button type="button" onClick={() => startEdit(config)}>
                      <Pencil size={15} /> Edit
                    </button>
                    <button type="button" onClick={() => void cloneConfig(config)}>
                      <Copy size={15} /> Clone
                    </button>
                    <button type="button" className="danger" onClick={() => setConfirmDelete(config)}>
                      <Trash2 size={15} /> Delete
                    </button>
                  </div>
                ) : null}
              </article>
            );
          })}

          {canManage ? (
            <button type="button" className="sp-add-config" onClick={startCreate}>
              <Plus size={18} /> Add new configuration
            </button>
          ) : null}
        </div>
      )}

      {confirmDelete ? (
        <ConfirmDialog
          isOpen
          variant="danger"
          title="Delete configuration"
          message={`Delete "${confirmDelete.name}"? The Documents tab will disappear for its designations.`}
          confirmLabel="Delete"
          onConfirm={() => void deleteConfig()}
          onClose={() => setConfirmDelete(null)}
        />
      ) : null}

      {toast ? <If2Toast toast={toast} onDismiss={() => setToast(null)} /> : null}
    </div>
  );
}
