/**
 * Mapper functions to convert between API types (UdfField, ApiFormConfig)
 * and frontend types (FormField, FormConfiguration).
 *
 * Key differences from old implementation:
 * - Backend uses `fieldKey` (not `fieldId`)
 * - Backend uses UPPER_SNAKE_CASE `type` string (not `componentType`)
 * - Backend stores all config in a single `config` object (not flat properties)
 * - Backend `required` is a boolean; frontend uses "no" | "always" | "conditional"
 * - Config and fields are fetched separately; this mapper combines them
 */

import { calculationTokens } from "./calculation";
import { canvasFieldOrder, validateComponentSettings } from "./component-settings";
import { listViewColumns } from "./table-schema";
import { fileFieldConfigToPatch, loadFileFieldConfig } from "@/lib/udf/file-field-config";
import type { ApiFormConfig, ApiUdfField, UpdateFieldPayload } from "./form-builder-api";
import type {
  ComponentType,
  EditWindow,
  FormConfiguration,
  FormField,
  TypeSpecificConfig,
} from "./types";

/**
 * Canonical UDF FILE config ({ multiple, maxCount, maxFileSizeMB, allowedExtensions, accept? })
 * from any stored shape, including legacy `validation.*` keys. Same keys visit/claims save and
 * mobile reads. An empty `accept` is dropped.
 */
function toCanonicalFileConfig(source: Record<string, unknown> | undefined): Record<string, unknown> {
  const canonical = fileFieldConfigToPatch(loadFileFieldConfig(source), {});
  if (Array.isArray(canonical.accept) && canonical.accept.length === 0) {
    delete canonical.accept;
  }
  return canonical;
}

// ─── Component Type to UDF Type Mapping (for save-schema) ─────────────────

const COMPONENT_TO_UDF_TYPE: Record<string, string> = {
  "short-text": "STRING",
  "paragraph": "STRING",
  "alphanumeric": "STRING",
  "number": "NUMBER",
  "dropdown": "DROPDOWN",
  "multi-select": "SELECT",
  "radio": "DROPDOWN",
  "checkbox": "SELECT",
  "toggle": "BOOLEAN",
  "image-capture": "IMAGE",
  "date-picker": "DATE",
  "time-range": "STRING",
  "gps-location": "STRING",
  "geo-fencing": "STRING",
  "signature": "IMAGE",
  "rating": "NUMBER",
  "email": "STRING",
  "phone": "STRING",
  "barcode-qr": "STRING",
  "calculation": "NUMBER",
  "dependent-dropdown": "CASCADING_SELECT",
  "list-view": "API_SELECT",
  "file-upload": "FILE",
  "conditional-logic": "STRING",
  "section-group": "STRING",
  "add-more-block": "STRING",
  "divider": "STRING",
  "info-label": "STRING",
  "api-select": "API_SELECT",
  "cascading-select": "CASCADING_SELECT",
  "repeatable-group": "REPEATABLE_GROUP",
  "formula": "FORMULA",
};

// ─── Component Type Mapping ───────────────────────────────────────────────

const API_TYPE_TO_FRONTEND: Record<string, ComponentType> = {
  SHORT_TEXT: "short-text",
  PARAGRAPH: "paragraph",
  ALPHANUMERIC: "alphanumeric",
  NUMBER: "number",
  DROPDOWN: "dropdown",
  MULTI_SELECT: "multi-select",
  RADIO: "radio",
  CHECKBOX: "checkbox",
  TOGGLE: "toggle",
  IMAGE_CAPTURE: "image-capture",
  DATE_PICKER: "date-picker",
  TIME_RANGE: "time-range",
  GPS_LOCATION: "gps-location",
  GEO_FENCING: "geo-fencing",
  SIGNATURE: "signature",
  RATING: "rating",
  EMAIL: "email",
  PHONE: "phone",
  BARCODE_QR: "barcode-qr",
  CALCULATION: "calculation",
  DEPENDENT_DROPDOWN: "dependent-dropdown",
  LIST_VIEW: "list-view",
  FILE_UPLOAD: "file-upload",
  CONDITIONAL_LOGIC: "conditional-logic",
  SECTION_GROUP: "section-group",
  ADD_MORE_BLOCK: "add-more-block",
  DIVIDER: "divider",
  INFO_LABEL: "info-label",
  API_SELECT: "api-select",
  CASCADING_SELECT: "cascading-select",
  REPEATABLE_GROUP: "repeatable-group",
  FORMULA: "formula",
};

const FRONTEND_TO_API_TYPE: Record<ComponentType, string> = Object.fromEntries(
  Object.entries(API_TYPE_TO_FRONTEND).map(([api, fe]) => [fe, api])
) as Record<ComponentType, string>;

export function mapFieldsToSaveSchemaPayload(fields: FormField[]): any[] {
  const ordered = canvasFieldOrder(fields);
  return ordered.map((field, index) => {
    validateComponentSettings(field);
    const componentType = frontendComponentTypeToApi(field.type);
    let udfType = COMPONENT_TO_UDF_TYPE[field.type] ?? "STRING";

    const config: Record<string, any> = {
      componentType,
      visibilityMode: field.visibility,
      isReadOnly: field.readOnly,
    };

    if (field.helpText) config.helpText = field.helpText;
    if (field.toggleOnLabel && field.toggleOnLabel !== "Yes") config.onLabel = field.toggleOnLabel;
    if (field.toggleOffLabel && field.toggleOffLabel !== "No") config.offLabel = field.toggleOffLabel;
    if (field.parentId) config.parentFieldId = field.parentId;

    // Validation
    if (field.required !== "no" || Object.keys(field.typeConfig).length > 0) {
      config.validation = { ...field.typeConfig };
      config.validation.requiredMode = field.required === "no" ? "never" : field.required;
    }

    // Options
    if (field.optionsSource === "manual") config.options = field.manualOptions;
    if (field.nativeConfig) Object.assign(config, field.nativeConfig);
    if (field.optionsSource === "excel") {
      config.optionSource = "excel";
      config.options = field.excelOptions ?? field.manualOptions;
    }
    if (field.optionsSource === "from-master" || field.optionsSource === "from-mapping") {
      config.options = {
        source: field.optionsSource.replaceAll("-", "_"), masterType: field.masterEntity,
        ...(field.optionsSource === "from-mapping" && { mappingKey: field.masterEntity }),
        displayColumns: field.displayColumns ?? (field.masterField ? [field.masterField] : []),
      };
    }
    if (field.type === "geo-fencing") config.validation = { radiusMeters: 100, latLongSource: "store-master", ...config.validation };
    if (field.type === "time-range") config.validation = { timeFormat: "24h", ...config.validation };
    if (field.type === "rating") config.validation = { maxStars: 5, ...config.validation };
    if (field.type === "barcode-qr") config.validation = { codeType: "any", validateAgainstMaster: false, ...config.validation };
    if (field.type === "number") config.validation = { allowDecimals: field.typeConfig.decimals !== 0, ...config.validation };
    if (field.type === "checkbox") config.multiple = true;
    if (field.required === "conditional") config.validation.requiredRules = field.requiredRules;
    if (field.type === "alphanumeric") {
      config.validation = { ...config.validation, pattern: "^[A-Za-z0-9]+$" };
    }
    if (field.type === "email") config.validation = { ...config.validation, format: "email" };
    if (field.type === "info-label") config.content = field.content ?? "";
    if (field.type === "conditional-logic") {
      const next = ordered.slice(index + 1).find(f => f.parentId === field.parentId);
      config.conditionGroups = [{ action: field.conditionAction, targetFieldIds: next ? [next.id] : [],
        conditionRules: field.conditionRules.map(rule => ({ fieldId: rule.sourceFieldId, operator: rule.operator, value: rule.value })) }];
    }
    if (field.type === "calculation") {
      udfType = "FORMULA";
      config.scope = "row";
      config.expression = calculationTokens(field, fields);
      config.formula = { expression: field.formula, resultFormat: field.formulaResultFormat };
    }
    if (field.type === "dropdown" || field.type === "multi-select") {
      config.multiple = field.typeConfig.multiple ?? (field.type === "multi-select");
    }

    // Pre-fill
    if (field.prefillSource) {
      config.preFill = {
        sourceType: field.prefillSource,
        sourceField: field.prefillField,
      };
    }

    // Section/AddMore specific
    if (field.type === "section-group") config.sectionLabel = field.sectionLabel;
    if (field.type === "add-more-block") {
      config.buttonLabel = field.addMoreLabel;
      config.minEntries = field.addMoreMin;
      config.maxEntries = field.addMoreMax;
    }

    // Image-specific config (IMAGE_CAPTURE, SIGNATURE)
    if (field.type === "image-capture") {
      const captureMode = field.typeConfig.captureMode ?? "both";
      config.source = captureMode === "live" ? "Camera" : captureMode === "gallery" ? "Gallery" : "Both";
      config.multiple = (field.typeConfig.maxPhotos ?? 5) > 1;
      config.validation = { ...config.validation, enableWatermark: field.typeConfig.watermark ?? false };
      config.maxCount = field.typeConfig.maxPhotos ?? 5;
    }
    if (field.type === "signature") {
      config.signatureMode = true;
      config.format = field.typeConfig.signatureFormat ?? "png";
      config.source = "Camera";
      config.multiple = false;
      config.maxCount = 1;
    }

    // File Upload — canonical FILE config at the top level (what mobile reads and submit enforces).
    // validation keeps only requiredMode so legacy nested FILE keys are not written back.
    if (field.type === "file-upload") {
      Object.assign(config, toCanonicalFileConfig(field.typeConfig as Record<string, unknown>));
      config.validation = { requiredMode: field.required === "no" ? "never" : field.required,
        ...(field.required === "conditional" && { requiredRules: field.requiredRules }) };
    }

    const structuredSource = ["list-view", "dependent-dropdown"].includes(field.type) && field.dataSource && field.dataSource.mode !== "linked";
    if (structuredSource && field.dataSource) {
      const data = field.dataSource;
      const mode = field.type === "list-view" ? "table" : "hierarchy";
      config.dataSource = { ...data, mode, masterType: data.source.replaceAll("-", "_"),
        customMasterName: data.customName, filterLevels: data.filterColumns, displayColumns: data.readOnlyColumns };
      if (mode === "table") {
        udfType = "REPEATABLE_GROUP";
        config.fields = listViewColumns(field);
      } else {
        // The answer is the ordered path of selected values within this one component.
        udfType = "SELECT";
        config.multiple = true;
      }
    }

    // API Select config — save as flat config properties (same as Claims/Sales)
    if (field.type === "api-select" || (field.type === "list-view" && !structuredSource)) {
      const sourceKey = field.dataSource?.customName || "";
      if (sourceKey) {
        config.dataSource = sourceKey;
        config.sourceKey = sourceKey;
      }
      const labelField = field.dataSource?.filterColumns?.[0] || "";
      const valueField = field.dataSource?.filterColumns?.[1] || "";
      if (labelField) config.labelField = labelField;
      if (valueField) config.valueField = valueField;
      if (field.typeConfig.validateAgainstMaster) config.multiple = true;
      // Filter mode + context params (stored in readOnlyColumns[0] and editableColumns)
      const filterMode = field.dataSource?.readOnlyColumns?.[0] || "";
      if (filterMode) {
        const params: Record<string, string> = {};
        (field.dataSource?.editableColumns ?? []).forEach((col) => {
          if (col.name && col.options?.[0]) {
            params[col.name] = col.options[0];
          }
        });
        config.filters = Object.keys(params).length > 0
          ? { mode: filterMode, params }
          : { mode: filterMode };
      }
    }

    // Cascading Select config — save as flat config properties (same as Claims/Sales)
    if (field.type === "cascading-select" || (field.type === "dependent-dropdown" && !structuredSource)) {
      const dependsOn = field.dataSource?.chainLevels?.[0] || "";
      if (dependsOn) {
        config.dependsOn = dependsOn;
      }
      const sourceKey = field.dataSource?.customName || "";
      if (sourceKey) {
        config.sourceKey = sourceKey;
      }
      const valueField = field.dataSource?.filterColumns?.[0] || "";
      const parentField = field.dataSource?.filterColumns?.[1] || "";
      if (valueField) config.valueField = valueField;
      if (parentField) config.parentField = parentField;
      // Filter mode + context params (stored in readOnlyColumns[0] and editableColumns)
      const filterMode = field.dataSource?.readOnlyColumns?.[0] || "";
      if (filterMode) {
        const params: Record<string, string> = {};
        (field.dataSource?.editableColumns ?? []).forEach((col) => {
          if (col.name && col.options?.[0]) {
            params[col.name] = col.options[0];
          }
        });
        config.filters = Object.keys(params).length > 0
          ? { mode: filterMode, params }
          : { mode: filterMode };
      }
      // If no dynamic source and no static options, provide empty options array
      if (field.nativeConfig?.options && !sourceKey) config.options = field.nativeConfig.options;
      if (!sourceKey && !config.options) {
        config.options = [];
      }
    }

    // Repeatable Group config
    if (field.type === "repeatable-group") {
      config.minRows = field.addMoreMin ?? 1;
      config.maxRows = field.addMoreMax ?? 10;
      config.fields ??= [];
    }

    // Formula config
    if (field.type === "formula" && !field.nativeConfig?.expression && !field.nativeConfig?.scope) {
      config.scope = "row";
      config.expression = [];
      config.precision = 2;
    }

    // UDF-native visibility at field top-level (mobile/submit evaluate this shape only)
    const visibilityRules =
      field.visibility === "conditional"
        ? toUdfVisibilityRules(field.visibilityRules)
        : undefined;

    return {
      fieldKey: field.id,
      label: field.label,
      type: udfType,
      ...(field.type === "list-view" && structuredSource && { view_type: "table" }),
      config,
      required: field.required === "always",
      order: index,
      status: true,
      ...(visibilityRules && visibilityRules.length > 0
        ? { visibilityRules }
        : {}),
    };
  });
}

/** Group FE equals-rules into UDF { dependsOnField, showWhen[] }. */
export function toUdfVisibilityRules(
  rules: FormField["visibilityRules"],
): { dependsOnField: string; showWhen: string[] }[] {
  const byParent = new Map<string, Set<string>>();
  for (const rule of rules ?? []) {
    const parent = String(rule.sourceFieldId ?? "").trim();
    if (!parent) continue;
    if (!byParent.has(parent)) byParent.set(parent, new Set());
    const value = String(rule.value ?? "").trim();
    if (value) byParent.get(parent)!.add(value);
  }
  return Array.from(byParent.entries())
    .map(([dependsOnField, values]) => ({
      dependsOnField,
      showWhen: Array.from(values),
    }))
    .filter((rule) => rule.showWhen.length > 0);
}

/** Expand UDF (and legacy admin) rules into FE VisibilityRule[]. */
export function fromUdfVisibilityRules(
  udfRules: unknown,
  legacyConfigRules?: unknown,
): FormField["visibilityRules"] {
  const result: FormField["visibilityRules"] = [];

  const pushUdf = (rules: unknown) => {
    if (!Array.isArray(rules)) return;
    for (const raw of rules) {
      if (!raw || typeof raw !== "object") continue;
      const rule = raw as Record<string, unknown>;
      // Canonical UDF
      if (typeof rule.dependsOnField === "string") {
        const showWhen = Array.isArray(rule.showWhen) ? rule.showWhen : [];
        for (const value of showWhen) {
          result.push({
            id: crypto.randomUUID(),
            sourceFieldId: rule.dependsOnField,
            operator: "equals",
            value: String(value ?? ""),
          });
        }
        continue;
      }
      // Legacy form-builder admin shape
      const parent =
        typeof rule.dependsOnFieldId === "string"
          ? rule.dependsOnFieldId
          : typeof rule.sourceFieldId === "string"
            ? rule.sourceFieldId
            : "";
      if (!parent) continue;
      result.push({
        id: typeof rule.id === "string" ? rule.id : crypto.randomUUID(),
        sourceFieldId: parent,
        operator: (typeof rule.operator === "string"
          ? rule.operator
          : "equals") as FormField["visibilityRules"][number]["operator"],
        value: rule.value != null ? String(rule.value) : "",
      });
    }
  };

  pushUdf(udfRules);
  if (result.length === 0) pushUdf(legacyConfigRules);
  return result;
}

export function apiComponentTypeToFrontend(apiType: string): ComponentType {
  const result = API_TYPE_TO_FRONTEND[apiType];
  if (result) return result;
  // Fallback: convert UPPER_SNAKE_CASE to kebab-case
  return apiType.toLowerCase().replace(/_/g, "-") as ComponentType;
}

export function frontendComponentTypeToApi(type: ComponentType): string {
  const result = FRONTEND_TO_API_TYPE[type];
  if (result) return result;
  // Fallback: convert kebab-case to UPPER_SNAKE_CASE
  return type.toUpperCase().replace(/-/g, "_");
}

// ─── Edit Window Mapping ──────────────────────────────────────────────────

const API_TO_FRONTEND_EDIT_WINDOW: Record<string, EditWindow> = {
  until_checkout: "until-checkout",
  custom_hours: "custom-hours",
  manager_approval: "manager-approval",
};

const FRONTEND_TO_API_EDIT_WINDOW: Record<EditWindow, string> = {
  "until-checkout": "until_checkout",
  "custom-hours": "custom_hours",
  "manager-approval": "manager_approval",
};

function apiEditWindowToFrontend(apiWindow?: string): EditWindow {
  if (!apiWindow) return "custom-hours";
  return API_TO_FRONTEND_EDIT_WINDOW[apiWindow] ?? "custom-hours";
}

function frontendEditWindowToApi(window: EditWindow): string {
  return FRONTEND_TO_API_EDIT_WINDOW[window] ?? "custom_hours";
}

// ─── UdfField → FormField ─────────────────────────────────────────────────

/**
 * Maps a backend UdfField to frontend FormField.
 * The backend `config` object is unpacked into the frontend's flat structure.
 */
function nativeFieldConfig(field: ApiUdfField) {
  const cfg = field.config ?? {};
  // Keep native-only properties that have no corresponding form-builder editor.
  if (field.type === "CASCADING_SELECT" && !cfg.sourceKey && Array.isArray(cfg.options)) return { options: cfg.options };
  if ((cfg.componentType ?? field.type) === "FORMULA") {
    return { scope: cfg.scope, expression: cfg.expression, precision: cfg.precision, source: cfg.source, operation: cfg.operation };
  }
  if ((cfg.componentType ?? field.type) === "REPEATABLE_GROUP") return { fields: cfg.fields };
}

function optionText(value: string | { value?: string; label?: string }): string {
  return typeof value === "string" ? value : value.value ?? value.label ?? "";
}

export function mapUdfFieldToFrontend(udf: ApiUdfField): FormField {
  const cfg = udf.config ?? {};

  // Determine required mode from boolean + config
  let required: "no" | "always" | "conditional" = "no";
  if (cfg.validation?.requiredMode === "conditional") required = "conditional";
  else if (udf.required) {
    required = cfg.validation?.conditionalRequired ? "conditional" : "always";
  }

  // Map visibility rules — prefer UDF top-level; fall back to legacy config shape
  const visibilityRules = fromUdfVisibilityRules(
    udf.visibilityRules,
    cfg.visibilityRules,
  );

  const visibility: "always" | "conditional" =
    cfg.visibilityMode === "conditional" || visibilityRules.length > 0
      ? "conditional"
      : "always";

  // Use config.componentType (the original form builder type like TOGGLE, IMAGE_CAPTURE)
  // rather than udf.type (generic UDF type like STRING, BOOLEAN, NUMBER)
  const componentType = cfg.componentType ?? udf.type;

  return {
    id: udf.fieldKey,
    nativeConfig: nativeFieldConfig(udf),
    type: apiComponentTypeToFrontend(componentType),
    label: udf.label,
    helpText: cfg.helpText ?? "",
    parentId: cfg.parentFieldId ?? null,
    order: udf.order,

    // Visibility
    visibility,
    visibilityRules,

    // Read-only & prefill
    readOnly: cfg.isReadOnly ?? false,
    prefillSource: cfg.preFill?.sourceType ?? null,
    prefillField: cfg.preFill?.sourceField ?? "",
    prefillCustomValue: cfg.preFill?.customValue ?? "",

    // Validation
    required,
    requiredRules: (cfg.validation?.requiredRules ?? (cfg.validation?.conditionalRequired ? [cfg.validation.conditionalRequired] : [])).map((r: any) => ({
      id: r.id ?? crypto.randomUUID(),
      sourceFieldId: r.sourceFieldId ?? r.dependsOnFieldId ?? r.fieldId ?? "",
      operator: r.operator ?? "equals",
      value: r.value ?? "",
    })),
    typeConfig:
      apiComponentTypeToFrontend(componentType) === "file-upload"
        ? (toCanonicalFileConfig(cfg) as TypeSpecificConfig)
        : {
            ...(cfg.validation?.typeConfig ?? cfg.validation ?? {}),
            ...(componentType === "NUMBER" && { allowDecimals: cfg.validation?.allowDecimals ?? (cfg.validation?.decimals !== 0) }),
            ...(componentType === "IMAGE_CAPTURE" && { watermark: cfg.validation?.enableWatermark ?? cfg.validation?.watermark }),
            ...(componentType === "SIGNATURE" && { signatureFormat: cfg.format ?? cfg.validation?.signatureFormat }),
            ...((apiComponentTypeToFrontend(componentType) === "dropdown" ||
              apiComponentTypeToFrontend(componentType) === "multi-select") &&
            typeof cfg.multiple === "boolean"
              ? { multiple: cfg.multiple }
              : {}),
          },

    // Options
    optionsSource: cfg.optionSource ?? (Array.isArray(cfg.options) ? "manual" : cfg.options?.source?.replaceAll("_", "-") ?? null),
    manualOptions: Array.isArray(cfg.options) ? (cfg.optionSource === "excel" ? [] : cfg.options.map(optionText)) :
      (cfg.values ?? cfg.options?.manualOptions ?? []).map(optionText),
    excelOptions: cfg.optionSource === "excel" ? cfg.options?.map(optionText) : undefined,
    excelOptionsCount: cfg.optionSource === "excel" ? cfg.options?.length ?? 0 : cfg.options?.excelOptionsCount ?? 0,
    masterEntity: cfg.options?.mappingKey ?? cfg.options?.masterType ?? cfg.options?.masterEntity ?? "",
    displayColumns: cfg.options?.displayColumns,
    masterField: cfg.options?.displayColumns?.[0] ?? cfg.options?.masterField ?? "",
    mappingParentField: cfg.options?.mappingParentField ?? "",

    // Data source — rebuild DataSourceConfig from flat config properties
    dataSource: (() => {
      const componentFe = apiComponentTypeToFrontend(componentType);
      if (cfg.dataSource?.mode === "hierarchy" || cfg.dataSource?.mode === "table") return cfg.dataSource;
      const stored = cfg.dataSource;
      if ((componentFe === "list-view" || componentFe === "dependent-dropdown") && stored &&
          typeof stored === "object" && !cfg.dependsOn && !cfg.sourceKey) {
        return {
          mode: componentFe === "list-view" ? "table" : "hierarchy",
          source: (stored.masterType ?? stored.source ?? "custom").replaceAll("_", "-"),
          customName: stored.customMasterName ?? stored.customName ?? "",
          headers: stored.headers, rows: stored.rows, chainLevels: stored.chainLevels ?? [],
          filterColumns: stored.filterLevels ?? stored.filterColumns ?? [], readOnlyColumns: stored.readOnlyColumns ?? [],
          editableColumns: (stored.editableColumns ?? []).map((col: Record<string, unknown>) => ({
            ...col, name: col.name ?? col.columnName, type: col.type ?? col.columnType ?? "text", required: col.required ?? false,
          })),
        };
      }
      if (componentFe === "api-select" || componentFe === "list-view") {
        const srcKey = typeof cfg.dataSource === 'string' ? cfg.dataSource : (cfg.sourceKey ?? "");
        const filterMode = cfg.filters?.mode ?? "";
        const filterParams = cfg.filters?.params ?? {};
        const editableColumns = Object.entries(filterParams)
          .filter(([, v]) => typeof v === 'string' && v)
          .map(([k, v]) => ({ name: k, type: "text" as const, required: false, options: [v as string] }));
        return {
          mode: "linked" as const,
          source: "custom" as const,
          customName: srcKey,
          chainLevels: [],
          filterColumns: [cfg.labelField ?? "", cfg.valueField ?? ""],
          readOnlyColumns: filterMode ? [filterMode] : [],
          editableColumns,
        };
      }
      if (componentFe === "cascading-select" || componentFe === "dependent-dropdown") {
        const filterMode = cfg.filters?.mode ?? "";
        const filterParams = cfg.filters?.params ?? {};
        const editableColumns = Object.entries(filterParams)
          .filter(([, v]) => typeof v === 'string' && v)
          .map(([k, v]) => ({ name: k, type: "text" as const, required: false, options: [v as string] }));
        return {
          mode: "linked" as const,
          source: "custom" as const,
          customName: cfg.sourceKey ?? "",
          chainLevels: [cfg.dependsOn ?? ""],
          filterColumns: [cfg.valueField ?? "", cfg.parentField ?? ""],
          readOnlyColumns: filterMode ? [filterMode] : [],
          editableColumns,
        };
      }
      return cfg.dataSource && typeof cfg.dataSource === 'object' ? cfg.dataSource : null;
    })(),

    // Formula
    formula: cfg.formula?.expression ?? "",
    formulaResultFormat: cfg.formula?.resultFormat ?? "number",

    // Layout
    content: cfg.content ?? "",
    sectionLabel: cfg.sectionLabel ?? udf.label,
    addMoreLabel: cfg.buttonLabel ?? "",
    addMoreMin: cfg.minEntries ?? cfg.minRows ?? 1,
    addMoreMax: cfg.maxEntries ?? cfg.maxRows ?? 5,

    // Toggle
    toggleOnLabel: cfg.onLabel ?? "Yes",
    toggleOffLabel: cfg.offLabel ?? "No",

    // Conditional logic
    conditionAction: cfg.conditionGroups?.[0]?.action ?? "show",
    conditionRules: (cfg.conditionGroups ?? []).flatMap((group: any) =>
      (group.conditionRules ?? group.conditions ?? []).map((c: any) => ({
        id: c.id ?? crypto.randomUUID(),
        sourceFieldId: c.fieldId ?? c.sourceFieldId ?? c.dependsOnFieldId ?? "",
        operator: c.operator ?? "equals",
        value: c.value ?? "",
      }))
    ),
  };
}

// ─── FormField changes → UpdateFieldPayload ───────────────────────────────

/**
 * Maps partial frontend FormField changes to the API UpdateFieldPayload.
 * Only includes fields that are actually changing.
 */
export function mapFrontendFieldToUpdatePayload(changes: Partial<FormField>): UpdateFieldPayload {
  const payload: UpdateFieldPayload = {};

  if (changes.label !== undefined) payload.label = changes.label;
  if (changes.helpText !== undefined) payload.helpText = changes.helpText;

  // Toggle labels
  if (changes.toggleOnLabel !== undefined) payload.onLabel = changes.toggleOnLabel;
  if (changes.toggleOffLabel !== undefined) payload.offLabel = changes.toggleOffLabel;

  // Visibility — UDF-native top-level shape for submit-time evaluation
  if (changes.visibility !== undefined) payload.visibilityMode = changes.visibility;
  if (changes.visibilityRules !== undefined) {
    payload.visibilityRules = toUdfVisibilityRules(changes.visibilityRules);
  }

  // Prefill
  if (changes.prefillSource !== undefined || changes.prefillField !== undefined) {
    if (changes.prefillSource === null) {
      payload.preFill = null;
    } else {
      payload.preFill = {
        sourceType: changes.prefillSource ?? "system",
        sourceField: changes.prefillField ?? "",
      };
    }
  }

  // Read-only
  if (changes.readOnly !== undefined) payload.isReadOnly = changes.readOnly;

  // Validation
  if (
    changes.required !== undefined ||
    changes.requiredRules !== undefined ||
    changes.typeConfig !== undefined
  ) {
    const validation: Record<string, any> = {};
    if (changes.required !== undefined) {
      validation.requiredMode = changes.required === "no" ? "never" : changes.required;
    }
    if (changes.requiredRules !== undefined) {
      validation.requiredRules = changes.requiredRules;
    }
    if (changes.typeConfig !== undefined) {
      validation.typeConfig = changes.typeConfig;
    }
    payload.validation = validation;
    if (typeof changes.typeConfig?.multiple === "boolean") {
      payload.multiple = changes.typeConfig.multiple;
    }
  }

  // Options
  if (
    changes.optionsSource !== undefined ||
    changes.manualOptions !== undefined ||
    changes.masterEntity !== undefined ||
    changes.masterField !== undefined ||
    changes.mappingParentField !== undefined
  ) {
    if (changes.manualOptions !== undefined) {
      payload.options = changes.manualOptions;
    }
  }

  // Data source
  if (changes.dataSource !== undefined) {
    payload.dataSource = changes.dataSource ?? undefined;
  }

  // Formula
  if (changes.formula !== undefined || changes.formulaResultFormat !== undefined) {
    const formula: Record<string, any> = {};
    if (changes.formula !== undefined) formula.expression = changes.formula;
    if (changes.formulaResultFormat !== undefined) formula.resultFormat = changes.formulaResultFormat;
    payload.formula = formula;
  }

  // Conditional logic
  if (changes.conditionAction !== undefined || changes.conditionRules !== undefined) {
    const conditionGroups: Record<string, any>[] = [];
    if (changes.conditionRules && changes.conditionRules.length > 0) {
      conditionGroups.push({
        action: changes.conditionAction ?? "show",
        conditions: changes.conditionRules.map((rule) => ({
          id: rule.id,
          sourceFieldId: rule.sourceFieldId,
          operator: rule.operator,
          value: rule.value,
        })),
      });
    }
    payload.conditionGroups = conditionGroups;
  }

  // Add More Block
  if (changes.addMoreLabel !== undefined) payload.buttonLabel = changes.addMoreLabel;
  if (changes.addMoreMin !== undefined) payload.minEntries = changes.addMoreMin;
  if (changes.addMoreMax !== undefined) payload.maxEntries = changes.addMoreMax;

  return payload;
}

// ─── ApiFormConfig + UdfField[] → FormConfiguration ───────────────────────

/**
 * Combines a config (without fields) and a separate fields array
 * into the frontend's unified FormConfiguration.
 */
export function mapApiConfigToFrontend(
  apiConfig: ApiFormConfig,
  fields: ApiUdfField[]
): FormConfiguration {
  return {
    id: apiConfig._id,
    name: apiConfig.name,
    designations: apiConfig.applicableDesignations ?? [],
    editPermission: apiConfig.editPermission,
    editWindow: apiEditWindowToFrontend(apiConfig.editWindow),
    editWindowHours: apiConfig.editWindowHours ?? 24,
    fields: fields.map(mapUdfFieldToFrontend),
    status: apiConfig.status === "archived" ? "draft" : apiConfig.status,
    createdAt: apiConfig.createdAt,
    updatedAt: apiConfig.updatedAt,
  };
}

/**
 * Maps a list-endpoint config to a FormConfiguration.
 * Uses embedded fields when the list response includes them (needed for the
 * card's field count); otherwise fields stay empty.
 */
export function mapApiConfigToFrontendListItem(apiConfig: ApiFormConfig): FormConfiguration {
  return mapApiConfigToFrontend(apiConfig, apiConfig.fields ?? []);
}

// ─── Settings Payload Builder ─────────────────────────────────────────────

export function mapSettingsToApiPayload(
  data: Partial<FormConfiguration>
): Record<string, any> {
  const payload: Record<string, any> = {};

  if (data.name !== undefined) payload.name = data.name;
  if (data.designations !== undefined) payload.applicableDesignations = data.designations;
  if (data.editPermission !== undefined) payload.editPermission = data.editPermission;
  if (data.editWindow !== undefined) payload.editWindow = frontendEditWindowToApi(data.editWindow);
  if (data.editWindowHours !== undefined) payload.editWindowHours = data.editWindowHours;

  return payload;
}

// ─── Draft Payload Builder ────────────────────────────────────────────────

export function mapConfigToDraftPayload(
  data: Partial<FormConfiguration>
): Record<string, any> {
  const payload: Record<string, any> = {};

  if (data.name !== undefined) payload.name = data.name;
  if (data.designations !== undefined) payload.applicableDesignations = data.designations;
  if (data.editPermission !== undefined) payload.editPermission = data.editPermission;
  if (data.editWindow !== undefined) payload.editWindow = frontendEditWindowToApi(data.editWindow);
  if (data.editWindowHours !== undefined) payload.editWindowHours = data.editWindowHours;

  return payload;
}
