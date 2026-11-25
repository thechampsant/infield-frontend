"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { formatApiError } from "@/lib/api";
import type { UdfSchemaField } from "@/lib/api/udf-config-service";
import { formBuilderApi, type ApiFormConfig } from "@/lib/form-builder/form-builder-api";
import { moduleFormApi, mappingChoices, type FormConsumer, type FormMappings, type ProjectFormLink, type ProjectFormPreview } from "@/lib/form-builder/module-form-link";
import styles from "./module-form-source.module.css";

const mappingTypes = {
  product: ["STRING", "SELECT", "DROPDOWN", "API_SELECT", "CASCADING_SELECT"],
  quantity: ["NUMBER", "SELECT", "DROPDOWN"],
};

interface Props {
  consumer: FormConsumer;
  projectId: string;
  configId: string;
  schemaKey: string;
  base: string;
  linked?: ProjectFormLink;
  mappings?: FormMappings;
  fields: UdfSchemaField[];
  dirty: boolean;
  busy: boolean;
  onBusy: (busy: boolean) => void;
  onSaved: () => Promise<void>;
  onBack: () => void;
}

export function ModuleFormSource({ consumer, projectId, configId, schemaKey, base, linked,
  mappings, fields, dirty, busy, onBusy, onSaved, onBack }: Props) {
  const api = useMemo(() => moduleFormApi(consumer, configId, projectId), [consumer, configId, projectId]);
  const [choosing, setChoosing] = useState(false);
  const [forms, setForms] = useState<ApiFormConfig[] | null>(null);
  const [selected, setSelected] = useState("");
  const [preview, setPreview] = useState<ProjectFormPreview | null>(null);
  const [pendingMappings, setPendingMappings] = useState<FormMappings>({});
  const [error, setError] = useState("");
  useEffect(() => {
    if (!choosing) return;
    let active = true;
    formBuilderApi.listConfigs(projectId).then(list => {
      if (active) setForms(list.filter(form => form.status === "published" && form.projectId === projectId));
    }).catch(err => { if (active) setError(formatApiError(err, "Could not load project forms.")); });
    return () => { active = false; };
  }, [projectId, choosing]);
  useEffect(() => {
    if (!choosing || !selected) return;
    let active = true;
    api.preview(selected).then(result => {
      if (active) setPreview(result);
    }).catch(err => { if (active) setError(formatApiError(err, "Could not preview this form.")); });
    return () => { active = false; };
  }, [api, selected, choosing]);

  function choose() {
    setForms(null);
    setSelected("");
    setPreview(null);
    setError("");
    setChoosing(true);
  }

  async function apply(source: "project" | "module") {
    if (busy || dirty || (source === "project" && !preview)) return;
    onBusy(true);
    setError("");
    try {
      await api.set({ source, expectedSchemaKey: schemaKey,
        ...(source === "project" && preview ? {
          formId: preview.formId, revision: preview.revision,
          ...(consumer === "stock" ? { fieldMappings: pendingMappings } : {}),
        } : {}),
      });
      setChoosing(false);
      await onSaved();
    } catch (err) {
      setError(formatApiError(err, "Could not switch the form source."));
    } finally {
      onBusy(false);
    }
  }

  const choices = mappingChoices(preview?.fields ?? []);
  const compatible = preview && !preview.issues.length;
  const missingMapping = (["product", "quantity"] as const).some(key => {
    const mapped = pendingMappings[key];
    return mapped && !choices.some(({ mapping, type }) => mapped.fieldKey === mapping.fieldKey &&
      mapped.groupFieldKey === mapping.groupFieldKey && mappingTypes[key].includes(type));
  });
  return (
    <section className={styles.panel} aria-label="Form source">
      <div className={styles.row}>
        {linked && <button type="button" onClick={onBack}>Back to configurations</button>}
        <strong>{linked ? linked.name : "Module form"}</strong>
        {linked && <><span>{linked.publishedAt ? `Published ${new Date(linked.publishedAt).toLocaleString()}` : "Published form"}</span>
          <Link href={`${base}/form-builder/${encodeURIComponent(linked.formId)}`}>Open in Form Builder</Link></>}
        {!choosing && <button type="button" disabled={busy || dirty} onClick={choose}>
          {linked ? "Choose a publication" : "Use a project form"}
        </button>}
        {linked && <button type="button" disabled={busy} onClick={() => void apply("module")}>Use module form</button>}
      </div>
      {dirty && <small>Save your field changes before switching forms.</small>}
      {linked && !choosing && <details><summary>View linked fields ({fields.length})</summary>
        <ul>{fields.map(field => <li key={field.fieldKey}>{field.label} · {field.type}</li>)}</ul></details>}
      {choosing && <fieldset disabled={busy || dirty}>
        <label>Published project form
          <select value={selected} onChange={event => {
            setPreview(null); setSelected(event.target.value); setPendingMappings(mappings ?? {}); setError("");
          }}>
            <option value="">{forms === null ? "Loading forms…" : forms.length ? "Choose a form" : "No published forms"}</option>
            {forms?.map(form => <option key={form._id} value={form._id}>{form.name}</option>)}
          </select>
        </label>
        {selected && !preview && !error && <p>Loading preview…</p>}
        {preview && <>
          {preview.publishedAt && <p>Published {new Date(preview.publishedAt).toLocaleString()}</p>}
          <ul>{preview.fields.map(field => <li key={field.fieldKey}>{field.label} · {field.type}</li>)}</ul>
          {preview.issues.map(issue => <p role="alert" key={issue}>{issue}</p>)}
        </>}
        {compatible && consumer === "stock" && (["product", "quantity"] as const).map(key => {
          const options = choices.filter(item => mappingTypes[key].includes(item.type));
          const current = pendingMappings[key];
          const index = options.findIndex(({ mapping }) => current && current.fieldKey === mapping.fieldKey && current.groupFieldKey === mapping.groupFieldKey);
          return <label key={key}>{key === "quantity" ? "Movement quantity field" : "Product field"}
            <select value={index} onChange={event => setPendingMappings({ ...pendingMappings, [key]: options[Number(event.target.value)]?.mapping })}>
              <option value={-1}>{current ? "Select a replacement field" : "Choose a field"}</option>
              {options.map((choice, i) => <option key={i} value={i}>{choice.label}</option>)}
            </select></label>;
        })}
        <div className={styles.row}>
          <button type="button" disabled={!compatible || missingMapping || preview?.revision === linked?.revision} onClick={() => void apply("project")}>Apply project form</button>
          <button type="button" onClick={() => { setChoosing(false); setError(""); }}>Cancel</button>
        </div>
      </fieldset>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
