import { apiClient } from "@/lib/api/api-client";
import type { StockFieldMapping } from "@/lib/api/stock-config-service";
import type { UdfSchemaField } from "@/lib/api/udf-config-service";

export type FormConsumer = "sales" | "stock";
export interface ProjectFormLink {
  formId: string;
  name: string;
  publishedAt: string;
  revision: string;
}
export interface ProjectFormPreview extends ProjectFormLink {
  fields: UdfSchemaField[];
  issues: string[];
}

export type FormMappings = { product?: StockFieldMapping; quantity?: StockFieldMapping };

export function normalizeProjectForm(value: unknown): ProjectFormLink | undefined {
  if (!value || typeof value !== "object") return undefined;
  const { formId, name, publishedAt, revision } = value as Record<string, unknown>;
  if (typeof formId === "string" && typeof name === "string" &&
      typeof publishedAt === "string" && typeof revision === "string") {
    return { formId, name, publishedAt, revision };
  }
}

export function moduleFormApi(consumer: FormConsumer, configId: string, projectId: string) {
  const path = `/api/v1/project-form-links/${consumer}/${encodeURIComponent(configId)}`;
  const query = `?projectId=${encodeURIComponent(projectId)}`;
  return {
    preview: (formId: string) => apiClient.get<ProjectFormPreview>(`${path}/preview/${encodeURIComponent(formId)}${query}`),
    set: (change: {
      source: "module" | "project";
      expectedSchemaKey: string;
      formId?: string;
      revision?: string;
      fieldMappings?: FormMappings;
    }) => apiClient.put<void>(path + query, change),
  };
}

export function mappingChoices(fields: UdfSchemaField[]) {
  const options: { label: string; type: string; mapping: StockFieldMapping }[] = [];
  for (const field of fields) {
    if (field.type === "REPEATABLE_GROUP") {
      const children = (field.config as { fields?: UdfSchemaField[] })?.fields ?? [];
      for (const child of children) {
        options.push({ label: `${field.label} / ${child.label}`, type: child.type,
          mapping: { groupFieldKey: field.fieldKey, fieldKey: child.fieldKey } });
      }
    } else {
      options.push({ label: field.label, type: field.type, mapping: { fieldKey: field.fieldKey } });
    }
  }
  return options;
}
