"use client";
import { VisitClaimSummary } from "./visit-claim-summary";
import { ManagerEditor } from "@/components/approval/manager-editor";
import {
  cleanLevel,
  disableAdmin,
  loadRules,
  newRules,
  readLevel,
  settings,
  validateRules,
  type Rules,
} from "@/lib/approval/manager-rules";
import { ManagerCoverage } from "@/components/approval/manager-coverage";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  GitBranch,
  Lock,
  Info,
  Pencil,
  Plus,
  Trash2,
  ChevronDown,
} from "lucide-react";
import {
  claimsConfigService,
  designationService,
  featureWizardService,
  formatApiError,
  getWizardFlow,
  type ApprovalAutoAction,
  type ClaimApprovalMode,
  type ClaimApprovalWorkflow,
  type ClaimConditionalCapCondition,
  type ClaimsTemplateDocument,
  type Designation,
  type FeatureWizardDocument,
  type UdfSchemaField,
} from "@/lib/api";
import { If2Toast, type ToastState } from "@/components/accounts/if2-toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { projectAdminBase } from "@/lib/nav/nav";
import { ClaimsFormBuilderV2 } from "./claims-form-builder-v2";
import { ClaimsConfigSettingsCard } from "./claims-config-settings-card";
import { ClaimsTimeWindowCard } from "./claims-time-window-card";
import {
  ClaimsProjectAdminEscalationCard,
  type ProjectAdminTimeoutAction,
} from "./claims-project-admin-escalation-card";
import { ClaimsEmployeeActionsCard } from "./claims-employee-actions-card";
import type { ClaimWithdrawPolicy } from "@/lib/api/claims-config-service";
import { ClaimsPayoutTrackingCard } from "./claims-payout-tracking-card";
import { AddClaimTypeModal, type AddClaimTypePayload } from "./add-claim-type-modal";
import { RejectionReasonsSection } from "@/components/approval/rejection-reasons-section";
import {
  markRejectionReasonsSaved,
  rejectionReasonsToDto,
  rejectionReasonsToForm,
  validateRejectionReasons,
  type RejectionReasonsForm,
} from "@/lib/approval/rejection-reasons";

type ViewMode = "list" | "editor" | "builder";
type ConfigType = "template" | "direct";

type EditorCondition = {
  id: string;
  conditionField: string;
  operator: ClaimConditionalCapCondition["operator"];
  conditionValue: string;
  capAmount: string;
  order: string;
};

type EditorApprovalLevel = {
  id: string;
  order: string;
  designationId: string;
  mode: ClaimApprovalMode;
  autoAction: ApprovalAutoAction;
  autoActionDays: string;
};

type EditorClaimType = {
  id: string;
  serverClaimTypeId?: string; // Backend ID after save
  udfSchemaKey?: string; // Backend-generated schema key
  name: string;
  active: boolean;
  capType: "fixed" | "conditional" | "no-cap";
  fixedCap: string;
  conditionalDefaultCap: string;
  conditionalField: string;
  conditions: EditorCondition[];
  iconUrl: string;
  expanded: boolean;
  approvalWorkflow?: {
    levels: EditorApprovalLevel[];
    notifyApproverOnRoute?: boolean;
  };
  /** Kept outside approvalWorkflow so turning approval off and on keeps the list. Undefined = untouched draft. */
  rejectionReasons?: RejectionReasonsForm;
  perKmRateEnabled: boolean;
  perKmRatePerKm: string;
  perKmFieldKey: string;
};

type EditorTemplate = {
  rules?: Rules;
  savedRules?: boolean;
  approvalEnabled?: boolean;
  id: string;
  configType: ConfigType;
  templateName: string;
  designationIds: string[];
  designationId?: string;
  isModuleEnabled: boolean;
  backdateEnabled: boolean;
  backdateDays: string;
  projectAdminEscalationEnabled: boolean;
  projectAdminTimeoutDays: string;
  projectAdminTimeoutAction: ProjectAdminTimeoutAction;
  projectAdminAttachmentRequired: boolean;
  withdrawPolicy: ClaimWithdrawPolicy;
  payoutTrackingEnabled: boolean;
  payoutFinanceDesignationId: string;
  payoutAllowRejectValidated: boolean;
  claimTypes: EditorClaimType[];
};

const CLAIMS_DRAFT_STORAGE_PREFIX = "claims-template-draft";
function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function createEmptyCondition(index: number): EditorCondition {
  return {
    id: makeId("cond"),
    conditionField: "",
    operator: "eq",
    conditionValue: "",
    capAmount: "",
    order: String(index + 1),
  };
}

function createEmptyApprovalLevel(index: number): EditorApprovalLevel {
  return {
    id: makeId("approval"),
    order: String(index + 1),
    designationId: "",
    mode: "Both",
    autoAction: "None",
    autoActionDays: "0",
  };
}

function createEmptyClaimType(): EditorClaimType {
  return {
    id: makeId("claim_type"),
    name: "",
    active: true,
    capType: "fixed",
    fixedCap: "1000",
    conditionalDefaultCap: "1000",
    conditionalField: "",
    conditions: [],
    iconUrl: "",
    expanded: true,
    perKmRateEnabled: false,
    perKmRatePerKm: "",
    perKmFieldKey: "",
  };
}

function createEmptyTemplate(): EditorTemplate {
  return {
    id: "",
    configType: "template",
    templateName: "",
    designationIds: [],
    designationId: "",
    isModuleEnabled: true,
    backdateEnabled: true,
    backdateDays: "7",
    rules: newRules(),
    projectAdminEscalationEnabled: true,
    projectAdminTimeoutDays: "7",
    projectAdminTimeoutAction: "AUTO_REJECT",
    projectAdminAttachmentRequired: true,
    withdrawPolicy: "NOT_ALLOWED",
    payoutTrackingEnabled: false,
    payoutFinanceDesignationId: "",
    payoutAllowRejectValidated: false,
    claimTypes: [createEmptyClaimType()],
  };
}

export function toEditorTemplate(template: ClaimsTemplateDocument | null): EditorTemplate {
  if (!template) return createEmptyTemplate();
  const configType: ConfigType = template.isTemplate ? "template" : "direct";
  const directDesignationId = template.designationId ?? template.applicableDesignations[0] ?? "";
  return {
    rules: loadRules(template, template.approvalWorkflow?.levels.flatMap(level => readLevel({ ...level }, "claims") ?? []) ?? [], template.approvalWorkflow?.notifyApproverOnRoute),
    approvalEnabled: template.approvalWorkflow?.isEnabled,
    savedRules: Boolean(template.approvalWorkflow?.levels.some(level => level.approverType)),
    id: template.id,
    configType,
    templateName: template.templateName,
    designationIds: template.isTemplate ? template.applicableDesignations : [],
    designationId: directDesignationId,
    isModuleEnabled: template.isModuleEnabled,
    backdateEnabled: template.backdateConfig?.isEnabled ?? false,
    backdateDays:
      typeof template.backdateConfig?.allowedDays === "number" && template.backdateConfig.allowedDays > 0
        ? String(template.backdateConfig.allowedDays)
        : "7",
    projectAdminEscalationEnabled: template.projectAdminEscalationEnabled !== false,
    projectAdminTimeoutDays: "7",
    projectAdminTimeoutAction: "AUTO_REJECT",
    projectAdminAttachmentRequired: true,
    withdrawPolicy: template.withdrawalPolicy ?? "NOT_ALLOWED",
    payoutTrackingEnabled: template.payoutTrackingEnabled ?? false,
    payoutFinanceDesignationId: template.payoutFinanceDesignationId ?? "",
    payoutAllowRejectValidated: template.payoutAllowRejectValidated === true,
    claimTypes:
      template.claimTypes.length > 0
        ? template.claimTypes.map((claimType) => ({
            id: claimType.id,
            serverClaimTypeId: claimType.id, // Already saved to backend
            udfSchemaKey: claimType.udfSchemaKey, // Backend-generated
            name: claimType.name,
            active: claimType.isActive,
            capType: claimType.capType,
            fixedCap:
              typeof claimType.fixedCap === "number" ? String(claimType.fixedCap) : "1000",
            conditionalDefaultCap:
              typeof claimType.conditionalCap?.defaultCap === "number"
                ? String(claimType.conditionalCap.defaultCap)
                : "1000",
            conditionalField: claimType.conditionalCap?.conditions[0]?.conditionField ?? "",
            conditions:
              claimType.conditionalCap?.conditions.map((condition, index) => ({
                id: makeId("cond"),
                conditionField: condition.conditionField,
                operator: condition.operator,
                conditionValue: condition.conditionValue,
                capAmount: String(condition.capAmount),
                order: String(condition.order ?? index + 1),
              })) ?? [],
            iconUrl: claimType.iconUrl ?? "",
            expanded: false,
            approvalWorkflow: claimType.approvalWorkflow?.isEnabled
              ? {
                  notifyApproverOnRoute: Boolean(claimType.approvalWorkflow.notifyApproverOnRoute),
                  levels: claimType.approvalWorkflow.levels.map((level, index) => ({
                    id: makeId("approval"),
                    order: String(level.order ?? index + 1),
                    designationId: level.designationId ?? "",
                    mode: level.mode,
                    autoAction: level.autoAction ?? "None",
                    autoActionDays:
                      (level.autoAction ?? "None") === "None"
                        ? "0"
                        : String(level.autoActionDays || 1),
                  })),
                }
              : undefined,
            rejectionReasons: rejectionReasonsToForm(claimType.approvalWorkflow?.rejectionReasons),
            perKmRateEnabled: claimType.perKmRateConfig?.isEnabled ?? false,
            perKmRatePerKm: typeof claimType.perKmRateConfig?.ratePerKm === "number"
              ? String(claimType.perKmRateConfig.ratePerKm)
              : "",
            perKmFieldKey: claimType.perKmRateConfig?.kmFieldKey ?? "",
          }))
        : [],
  };
}

function normalizeClaimTypeSchemaKey(projectId: string, templateId: string, claimTypeId: string): string {
  return `${projectId}_${templateId}_${claimTypeId}`;
}

function storageKey(projectId: string, templateId: string): string {
  return `${CLAIMS_DRAFT_STORAGE_PREFIX}:${projectId}:${templateId}`;
}

function loadDraftClaimTypes(projectId: string, templateId: string): EditorClaimType[] | null {
  if (typeof window === "undefined" || !templateId) return null;
  const raw = window.localStorage.getItem(storageKey(projectId, templateId));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { claimTypes?: EditorClaimType[] } | null;
    return Array.isArray(parsed?.claimTypes) ? parsed!.claimTypes : null;
  } catch {
    return null;
  }
}

function persistDraftClaimTypes(projectId: string, templateId: string, claimTypes: EditorClaimType[]) {
  if (typeof window === "undefined" || !templateId) return;
  window.localStorage.setItem(storageKey(projectId, templateId), JSON.stringify({ claimTypes }));
}

function removeDraftClaimTypes(projectId: string, templateId: string) {
  if (typeof window === "undefined" || !templateId) return;
  window.localStorage.removeItem(storageKey(projectId, templateId));
}

function patchApprovalAutoAction(
  action: ApprovalAutoAction,
  currentDays: string,
): Pick<EditorApprovalLevel, "autoAction" | "autoActionDays"> {
  return {
    autoAction: action,
    autoActionDays: action === "None" ? "0" : currentDays === "0" ? "1" : currentDays || "1",
  };
}

function withSavedRejectionReasons(claimType: EditorClaimType): EditorClaimType {
  return claimType.rejectionReasons
    ? { ...claimType, rejectionReasons: markRejectionReasonsSaved(claimType.rejectionReasons) }
    : claimType;
}

export function claimsApprovalPayload(template: Pick<EditorTemplate, "rules" | "approvalEnabled" | "withdrawPolicy">) {
  return {
    ...sharedPayload(template.rules, template.approvalEnabled),
    withdrawalPolicy: template.withdrawPolicy,
  };
}

export function sharedPayload(rules?: Rules, enabled = true): Pick<ClaimsTemplateDocument, "approvalWorkflow" | "projectAdminEscalationEnabled" | "allLevelsSkippedAction" | "blockMessage"> {
  if (!rules) return {};
  const approvalWorkflow: ClaimApprovalWorkflow = {
    isEnabled: enabled,
    notifyApproverOnRoute: rules.notifyApproverOnRoute,
    levels: rules.levels.map((level, index) => ({
      ...cleanLevel(level), order: index + 1, autoAction: "None", autoActionDays: 0,
    })),
  };
  return { ...settings(rules), approvalWorkflow };
}

function buildApprovalWorkflow(claimType: EditorClaimType): ClaimApprovalWorkflow | undefined {
  if (!claimType.approvalWorkflow?.levels.length) return undefined;
  return {
    isEnabled: true,
    notifyApproverOnRoute: Boolean(claimType.approvalWorkflow.notifyApproverOnRoute),
    levels: claimType.approvalWorkflow.levels.map((level, i) => ({
      order: Number(level.order) || i + 1,
      designationId: level.designationId,
      mode: level.mode,
      autoAction: level.autoAction ?? "None",
      autoActionDays: (level.autoAction ?? "None") === "None" ? 0 : Number(level.autoActionDays) || 0,
    })),
    // Omitted for drafts that never loaded the list, so the stored setting is kept.
    ...(claimType.rejectionReasons ? { rejectionReasons: rejectionReasonsToDto(claimType.rejectionReasons) } : {}),
  };
}

function formatRupeeAmount(value: string): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return value || "0";
  return num.toLocaleString("en-IN");
}

export function getApprovalFlowSummary(
  rules: Rules | undefined,
  legacyWorkflow: EditorClaimType["approvalWorkflow"],
  finance?: string,
): string | null {
  if (rules?.levels.length) {
    const parts = rules.levels.map((_, index) => `L${index + 1}`);
    if (finance) {
      parts.push("V5 Finance");
    }
    return parts.join(" → ");
  }
  if (legacyWorkflow?.levels.length) {
    return legacyWorkflow.levels.map((_, index) => `L${index + 1}`).join(" → ");
  }
  return null;
}

function flowCompletion(flow: FeatureWizardDocument["flows"][number] | null): {
  completed: number;
  total: number;
} {
  if (!flow) return { completed: 0, total: 0 };
  return {
    completed: flow.steps.filter((step) => step.status === "COMPLETED").length,
    total: flow.steps.length,
  };
}

export function payoutChanges(current: EditorTemplate, saved: EditorTemplate) {
  if (current.payoutTrackingEnabled === saved.payoutTrackingEnabled &&
      current.payoutFinanceDesignationId === saved.payoutFinanceDesignationId &&
      current.payoutAllowRejectValidated === saved.payoutAllowRejectValidated) return {};
  return {
    payoutTrackingEnabled: current.payoutTrackingEnabled,
    payoutFinanceDesignationId: current.payoutFinanceDesignationId || null,
    payoutAllowRejectValidated: current.payoutAllowRejectValidated,
  };
}

export function payoutErrors(
  current: EditorTemplate, employeeIds: string[], configs: ClaimsTemplateDocument[], names: Map<string, string>,
) {
  const errors: string[] = [];
  const finance = current.payoutFinanceDesignationId;
  const others = configs.filter(c => c.id !== current.id);
  const reserved = new Set(others.filter(c => c.payoutTrackingEnabled).map(c => c.payoutFinanceDesignationId));
  if (current.payoutTrackingEnabled) {
    if (!finance || !names.has(finance)) errors.push("Payout Tracking: pick a Finance designation.");
    if (!current.rules?.levels.length || current.approvalEnabled === false) {
      errors.push("Payout Tracking needs approval on. Enable shared approval levels first.");
    }
    if (finance) {
      reserved.add(finance);
      const owner = others.find(c => c.designationId === finance || c.applicableDesignations.includes(finance));
      if (owner) errors.push(`Payout Tracking: ${names.get(finance) ?? finance} is already an employee designation in ${owner.templateName}.`);
      if (!employeeIds.includes(finance) && configs.find(c => c.id === current.id)?.applicableDesignations.includes(finance)) {
        errors.push("Save the removal of this employee designation before selecting it for Finance.");
      }
    }
  }
  for (const id of employeeIds) {
    if (reserved.has(id)) errors.push(`Payout Tracking: ${names.get(id) ?? id} is the Finance designation, so it can't be one of this configuration's designations.`);
  }
  return errors;
}

export function validateTemplate(template: EditorTemplate): string[] {
  const errors: string[] = [];
  if (!template.templateName.trim()) errors.push("Configuration name is required.");
  if (template.backdateEnabled) {
    const days = Number(template.backdateDays);
    if (!Number.isFinite(days) || days <= 0 || !Number.isInteger(days)) {
      errors.push("Backdate days must be a positive whole number.");
    }
  }
  return errors;
}

function validateDirectConfig(config: EditorTemplate): string[] {
  const errors: string[] = [];
  if (!config.designationId) {
    errors.push("Please select a designation.");
  }
  if (config.backdateEnabled) {
    const days = Number(config.backdateDays);
    if (!Number.isFinite(days) || days <= 0 || !Number.isInteger(days)) {
      errors.push("Backdate days must be a positive whole number.");
    }
  }
  return errors;
}

function validateClaimTypes(claimTypes: EditorClaimType[], rules?: Rules): string[] {
  const errors: string[] = [];
  const names = new Set<string>();
  claimTypes.forEach((claimType, index) => {
    const name = claimType.name.trim();
    if (!name) errors.push(`Claim type ${index + 1}: name is required.`);
    const normalized = name.toLowerCase();
    if (normalized && names.has(normalized)) {
      errors.push(`Claim type ${index + 1}: duplicate name "${name}".`);
    }
    names.add(normalized);

    if (claimType.capType === "fixed") {
      const fixedCap = Number(claimType.fixedCap);
      if (!Number.isFinite(fixedCap) || fixedCap <= 0) {
        errors.push(`${name || `Claim type ${index + 1}`}: fixed cap must be positive.`);
      }
    }

    if (claimType.capType === "conditional") {
      if (!claimType.conditionalField.trim()) {
        errors.push(`${name || `Claim type ${index + 1}`}: condition field name is required.`);
      }
      const defaultCap = Number(claimType.conditionalDefaultCap);
      if (!Number.isFinite(defaultCap) || defaultCap <= 0) {
        errors.push(`${name || `Claim type ${index + 1}`}: default cap must be positive.`);
      }
      if (claimType.conditions.length === 0) {
        errors.push(`${name || `Claim type ${index + 1}`}: add at least one condition row.`);
      }
      claimType.conditions.forEach((condition, conditionIndex) => {
        if (!condition.conditionValue.trim()) {
          errors.push(
            `${name || `Claim type ${index + 1}`}: condition ${conditionIndex + 1} needs a value.`,
          );
        }
        const capAmount = Number(condition.capAmount);
        if (!Number.isFinite(capAmount) || capAmount <= 0) {
          errors.push(
            `${name || `Claim type ${index + 1}`}: condition ${conditionIndex + 1} needs a positive cap.`,
          );
        }
      });
    }

    if (claimType.perKmRateEnabled) {
      const rate = Number(claimType.perKmRatePerKm);
      if (!Number.isFinite(rate) || rate <= 0) {
        errors.push(`${name || `Claim type ${index + 1}`}: per-km rate must be a positive number.`);
      }
      if (!claimType.perKmFieldKey.trim()) {
        errors.push(`${name || `Claim type ${index + 1}`}: KM field key is required when per-km rate is enabled.`);
      }
    }

    if (!rules) claimType.approvalWorkflow?.levels.forEach((level, levelIndex) => {
      const label = `${name || `Claim type ${index + 1}`}: approval level ${levelIndex + 1}`;
      if (!level.designationId) {
        errors.push(`${label} needs a designation.`);
      }
      if (
        level.autoAction !== "None" &&
        level.autoAction !== "AutoApprove" &&
        level.autoAction !== "AutoReject"
      ) {
        errors.push(`${label} must use a valid auto action.`);
      }
      const autoActionDays = Number(level.autoActionDays);
      if (
        level.autoAction !== "None" &&
        (!Number.isFinite(autoActionDays) ||
          !Number.isInteger(autoActionDays) ||
          autoActionDays < 1 ||
          autoActionDays > 30)
      ) {
        errors.push(`${label} auto action days must be between 1 and 30.`);
      }
    });

    if (rules || claimType.approvalWorkflow?.levels.length) {
      for (const message of validateRejectionReasons(claimType.rejectionReasons)) {
        errors.push(`${name || `Claim type ${index + 1}`}: ${message}`);
      }
    }
  });
  return errors;
}

function validateSchema(fields: UdfSchemaField[]): string[] {
  const errors: string[] = [];
  const keys = new Set<string>();
  const orders = new Set<number>();
  fields.forEach((field, index) => {
    const key = field.fieldKey.trim();
    const label = field.label.trim();
    const order = field.order ?? index + 1;
    const config =
      field.config && typeof field.config === "object"
        ? (field.config as Record<string, unknown>)
        : {};

    if (!key) errors.push(`Field ${index + 1}: field key is required.`);
    if (!label) errors.push(`Field ${index + 1}: label is required.`);
    if (keys.has(key)) errors.push(`Duplicate field key: ${key}`);
    if (orders.has(order)) errors.push(`Duplicate order value: ${order}`);
    keys.add(key);
    orders.add(order);

    if (field.type === "SELECT" || field.type === "DROPDOWN") {
      const options = Array.isArray(config.options) ? config.options : [];
      if (options.length === 0) {
        errors.push(`${label || key}: add at least one option.`);
      }
    }

    if (field.type === "API_SELECT") {
      if (!String(config.dataSource ?? "").trim()) {
        errors.push(`${label || key}: data source is required.`);
      }
      if (!String(config.labelField ?? "").trim()) {
        errors.push(`${label || key}: label field is required.`);
      }
      if (!String(config.valueField ?? "").trim()) {
        errors.push(`${label || key}: value field is required.`);
      }
    }
  });
  return errors;
}

function normalizeStaticOptionMultiple(fields: UdfSchemaField[]): UdfSchemaField[] {
  return fields.map((field) => {
    if (field.type !== "SELECT" && field.type !== "DROPDOWN") return field;
    const config =
      field.config && typeof field.config === "object" && !Array.isArray(field.config)
        ? (field.config as Record<string, unknown>)
        : {};
    return {
      ...field,
      config: {
        ...config,
        multiple: config.multiple === true,
      },
    };
  });
}

export function ClaimsConfigPage({
  projectId,
  projectName,
  accountCode,
  projectCode,
}: {
  projectId: string;
  projectName: string;
  accountCode: string;
  projectCode: string;
}) {
  const modulesHref = `${projectAdminBase(accountCode, projectCode)}/modules`;
  const [view, setView] = useState<ViewMode>("list");
  const [configType, setConfigType] = useState<ConfigType>("template");
  const [loading, setLoading] = useState(true);
  const [templates, setTemplates] = useState<ClaimsTemplateDocument[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [featureWizard, setFeatureWizard] = useState<FeatureWizardDocument | null>(null);
  const [activeTemplate, setActiveTemplate] = useState<EditorTemplate>(createEmptyTemplate());
  const [savedEditorSnapshot, setSavedEditorSnapshot] = useState<EditorTemplate>(createEmptyTemplate());
  const [selectedBuilderClaimTypeId, setSelectedBuilderClaimTypeId] = useState("");
  const [schemasByClaimTypeId, setSchemasByClaimTypeId] = useState<Record<string, UdfSchemaField[]>>({});
  const [savedSchemasByClaimTypeId, setSavedSchemasByClaimTypeId] = useState<Record<string, UdfSchemaField[]>>({});
  const [schemaErrors, setSchemaErrors] = useState<Record<string, string | null>>({});
  const [schemaValidation, setSchemaValidation] = useState<Record<string, string[]>>({});
  const [formErrors, setFormErrors] = useState<string[]>([]);
  useEffect(() => {
    if (formErrors.length) document.getElementById("claims-save-errors")?.focus();
  }, [formErrors]);
  const [saving, setSaving] = useState(false);
  const [savingSchema, setSavingSchema] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ClaimsTemplateDocument | null>(null);
  const [addClaimTypeOpen, setAddClaimTypeOpen] = useState(false);
  const [claimTypesSectionOpen, setClaimTypesSectionOpen] = useState(false);
  const [visitClaimsExpanded, setVisitClaimsExpanded] = useState(false);
  const visitsHref = `${projectAdminBase(accountCode, projectCode)}/modules/visit`;
  const [toast, setToast] = useState<ToastState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const serializeEditorTemplate = (template: EditorTemplate) =>
    JSON.stringify({
      ...template,
      claimTypes: template.claimTypes.map((claimType) => ({
        id: claimType.id,
        serverClaimTypeId: claimType.serverClaimTypeId,
        udfSchemaKey: claimType.udfSchemaKey,
        name: claimType.name,
        active: claimType.active,
        capType: claimType.capType,
        fixedCap: claimType.fixedCap,
        conditionalDefaultCap: claimType.conditionalDefaultCap,
        conditionalField: claimType.conditionalField,
        conditions: claimType.conditions,
        iconUrl: claimType.iconUrl,
        approvalWorkflow: claimType.approvalWorkflow,
        rejectionReasons: claimType.rejectionReasons,
        perKmRateEnabled: claimType.perKmRateEnabled,
        perKmRatePerKm: claimType.perKmRatePerKm,
        perKmFieldKey: claimType.perKmFieldKey,
      })),
    });

  const isEditorDirty = useMemo(
    () => serializeEditorTemplate(activeTemplate) !== serializeEditorTemplate(savedEditorSnapshot),
    [activeTemplate, savedEditorSnapshot],
  );

  const claimsFlow = getWizardFlow(featureWizard, "claims");
  const claimsProgress = flowCompletion(claimsFlow);

  const selectedClaimType = activeTemplate.claimTypes.find(
    (claimType) => claimType.id === selectedBuilderClaimTypeId,
  ) ?? activeTemplate.claimTypes[0] ?? null;
  const selectedSchema = selectedClaimType ? schemasByClaimTypeId[selectedClaimType.id] ?? [] : [];
  const selectedSavedSchema = selectedClaimType
    ? savedSchemasByClaimTypeId[selectedClaimType.id] ?? []
    : [];

  const designationNameById = useMemo(
    () => new Map(designations.map((designation) => [designation.id, designation.name] as const)),
    [designations],
  );

  const payoutFinanceDesignationName = activeTemplate.payoutTrackingEnabled
    ? designationNameById.get(activeTemplate.payoutFinanceDesignationId ?? "") || undefined
    : undefined;

  function getConfigDisplayName(template: ClaimsTemplateDocument): string {
    if (template.isTemplate) return template.templateName;
    const designationId = template.designationId ?? template.applicableDesignations[0] ?? "";
    const designationName = designationNameById.get(designationId);
    return designationName ? `Direct - ${designationName}` : template.templateName;
  }

  const overlappingConfigsByDesignationId = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const config of templates) {
      if (activeTemplate.id && config.id === activeTemplate.id) continue;
      const displayName = config.isTemplate
        ? config.templateName
        : (() => {
            const desigId = config.designationId ?? config.applicableDesignations[0] ?? "";
            const desigName = designationNameById.get(desigId);
            return desigName ? `Direct - ${desigName}` : config.templateName;
          })();
      const ids = new Set<string>([
        ...config.applicableDesignations,
        ...(config.designationId ? [config.designationId] : []),
      ]);
      for (const id of ids) {
        if (!id) continue;
        const list = map.get(id) ?? [];
        if (!list.includes(displayName)) list.push(displayName);
        map.set(id, list);
      }
    }
    return map;
  }, [templates, activeTemplate.id, designationNameById]);

  const configSettingsName =
    configType === "direct"
      ? activeTemplate.designationId
        ? `Direct - ${designationNameById.get(activeTemplate.designationId) ?? activeTemplate.designationId}`
        : ""
      : activeTemplate.templateName;

  const selectedSettingsDesignationIds = useMemo(
    () => configType === "template"
      ? activeTemplate.designationIds
      : activeTemplate.designationId ? [activeTemplate.designationId] : [],
    [configType, activeTemplate.designationIds, activeTemplate.designationId],
  );

  const activeConfigurationLabel =
    configType === "direct" && activeTemplate.designationId
      ? `Direct - ${designationNameById.get(activeTemplate.designationId) ?? activeTemplate.designationId}`
      : activeTemplate.templateName.trim() || "New Configuration";

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [nextTemplates, nextDesignations, nextWizard] = await Promise.all([
        claimsConfigService.listAllConfigs(projectId),
        designationService.listByProject(projectId),
        featureWizardService.getByProject(projectId),
      ]);
      setTemplates(nextTemplates);
      setDesignations(nextDesignations);
      setFeatureWizard(nextWizard);
    } catch (err) {
      setLoadError(formatApiError(err, "Failed to load claims configurations"));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedClaimType) return;
    
    // Only skip loading if we already have this schema loaded for this specific claim type
    const alreadyLoaded = savedSchemasByClaimTypeId[selectedClaimType.id] !== undefined;
    if (alreadyLoaded) return;

    let cancelled = false;
    async function loadSchema() {
      try {
        // Use backend-returned udfSchemaKey if available
        const schemaKey = selectedClaimType.udfSchemaKey || 
          normalizeClaimTypeSchemaKey(projectId, activeTemplate.id || "draft", selectedClaimType.id);
        
        console.log('[Form Builder] Loading schema for claim type:', {
          claimTypeName: selectedClaimType.name,
          claimTypeId: selectedClaimType.id,
          udfSchemaKey: selectedClaimType.udfSchemaKey,
          computedSchemaKey: schemaKey,
          projectId,
          templateId: activeTemplate.id
        });
        
        const schema = await claimsConfigService.getUdfSchema(projectId, schemaKey);
        if (cancelled) return;
        const fields = schema?.fields ?? [];
        
        console.log('[Form Builder] Schema loaded:', {
          schemaKey,
          fieldsCount: fields.length,
          fields: fields.map(f => ({ key: f.fieldKey, label: f.label, type: f.type }))
        });
        
        setSchemasByClaimTypeId((prev) => ({ ...prev, [selectedClaimType.id]: fields }));
        setSavedSchemasByClaimTypeId((prev) => ({ ...prev, [selectedClaimType.id]: fields }));
      } catch (err) {
        if (!cancelled) {
          console.error('[Form Builder] Failed to load schema:', err);
          setSchemaErrors((prev) => ({
            ...prev,
            [selectedClaimType.id]: formatApiError(err, "Failed to load form schema"),
          }));
        }
      }
    }
    void loadSchema();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTemplate.id, projectId, selectedClaimType?.id, selectedClaimType?.udfSchemaKey]);

  function applyTemplate(template: ClaimsTemplateDocument | null, nextView: ViewMode = "editor") {
    const editorTemplate = toEditorTemplate(template);
    const draftClaimTypes =
      template ? loadDraftClaimTypes(projectId, template.id) : null;
    if (draftClaimTypes?.length) {
      editorTemplate.claimTypes = draftClaimTypes;
    }
    setActiveTemplate(editorTemplate);
    setSavedEditorSnapshot(editorTemplate);
    setConfigType(editorTemplate.configType);
    setSelectedBuilderClaimTypeId(editorTemplate.claimTypes[0]?.id ?? "");
    setFormErrors([]);
    setSchemaErrors({});
    setSchemaValidation({});
    setView(nextView);
  }

  function updateTemplate<K extends keyof EditorTemplate>(key: K, value: EditorTemplate[K]) {
    setActiveTemplate((prev) => ({ ...prev, [key]: value }));
    setFormErrors([]);
  }

  const projectAdminEscalationEnabled = activeTemplate.rules
    ? activeTemplate.rules.projectAdminEscalationEnabled !== false
    : activeTemplate.projectAdminEscalationEnabled !== false;

  const hasRouteToProjectAdmin = Boolean(
    activeTemplate.rules &&
      (activeTemplate.rules.allLevelsSkippedAction === "PROJECT_ADMIN" ||
        activeTemplate.rules.levels.some(
          (level) =>
            level.timeoutAction === "PROJECT_ADMIN" ||
            level.noNextLevelAction === "PROJECT_ADMIN" ||
            level.missingApproverAction === "PROJECT_ADMIN" ||
            level.deactivatedApproverAction === "PROJECT_ADMIN",
        )),
  );

  function handleProjectAdminEscalationChange(enabled: boolean) {
    if (enabled) {
      setActiveTemplate((prev) => ({
        ...prev,
        projectAdminEscalationEnabled: true,
        rules: prev.rules ? { ...prev.rules, projectAdminEscalationEnabled: true } : prev.rules,
      }));
      setFormErrors([]);
      return;
    }

    if (activeTemplate.rules) {
      const { changes, next } = disableAdmin(activeTemplate.rules);
      if (
        changes.length &&
        !window.confirm(
          [
            "Turn off Project Admin escalation?",
            "Missing, silent or deactivated managers will no longer route claims to admins.",
            ...changes,
            "Claims already with the Project Admin stay there until they act.",
          ].join("\n"),
        )
      ) {
        return;
      }
      setActiveTemplate((prev) => ({
        ...prev,
        projectAdminEscalationEnabled: false,
        rules: next,
      }));
      setToast({ type: "success", message: "Project Admin escalation off" });
      setFormErrors([]);
      return;
    }

    updateTemplate("projectAdminEscalationEnabled", false);
  }

  function updateClaimType(id: string, patch: Partial<EditorClaimType>) {
    setActiveTemplate((prev) => ({
      ...prev,
      claimTypes: prev.claimTypes.map((claimType) =>
        claimType.id === id ? { ...claimType, ...patch } : claimType,
      ),
    }));
    setFormErrors([]);
  }

  function handleAddClaimType(payload: AddClaimTypePayload) {
    const newClaimType: EditorClaimType = {
      id: makeId("claim_type"),
      name: payload.name,
      active: payload.active,
      capType: payload.capType,
      fixedCap: payload.fixedCap,
      conditionalDefaultCap: payload.conditionalDefaultCap,
      conditionalField: payload.conditionalField,
      conditions: payload.conditions.map((condition) => ({
        id: makeId("cond"),
        ...condition,
      })),
      iconUrl: "",
      expanded: false,
      perKmRateEnabled: false,
      perKmRatePerKm: "",
      perKmFieldKey: "",
    };
    updateTemplate("claimTypes", [...activeTemplate.claimTypes, newClaimType]);
    setAddClaimTypeOpen(false);
  }

  function handleDiscardChanges() {
    setActiveTemplate(savedEditorSnapshot);
    setConfigType(savedEditorSnapshot.configType);
    setFormErrors([]);
  }

  async function handleSaveTemplate(proceedToBuilder = true) {
    const errors = configType === 'template'
      ? [...validateTemplate(activeTemplate), ...validateClaimTypes(activeTemplate.claimTypes, activeTemplate.rules)]
      : [...validateDirectConfig(activeTemplate), ...validateClaimTypes(activeTemplate.claimTypes, activeTemplate.rules)];
    
    errors.push(...payoutErrors(activeTemplate, selectedSettingsDesignationIds, templates, designationNameById));
    const shared = { ...claimsApprovalPayload(activeTemplate), ...payoutChanges(activeTemplate, savedEditorSnapshot) };
    const warnings = selectedSettingsDesignationIds.flatMap(id => {
      const other = overlappingConfigsByDesignationId.get(id);
      return other?.length ? [`${designationNameById.get(id) ?? id} is also in ${other.join(", ")}`] : [];
    });
    const savedMessage = ["Configuration saved", "applies to new claims", ...warnings].join(" · ");
    if (activeTemplate.rules) errors.push(...validateRules(activeTemplate.rules, payoutFinanceDesignationName));
    setFormErrors(errors);
    if (errors.length > 0) {
      setToast({ message: "Please fix the highlighted fields.", type: "error" });
      return;
    }

    setSaving(true);
    try {
      if (configType === 'template') {
        // TEMPLATE MODE: Existing logic
        const payload = {
          ...shared,
          projectId,
          templateName: activeTemplate.templateName.trim(),
          applicableDesignations: activeTemplate.designationIds,
          isModuleEnabled: activeTemplate.isModuleEnabled,
          backdateConfig: activeTemplate.backdateEnabled
            ? {
                isEnabled: true,
                allowedDays: Number(activeTemplate.backdateDays),
              }
            : {
                isEnabled: false,
                allowedDays: 0,
              },
        };

        const savedTemplate = activeTemplate.id
          ? await claimsConfigService.updateTemplate(projectId, activeTemplate.id, {
              ...shared,
              templateName: payload.templateName,
              isModuleEnabled: payload.isModuleEnabled,
              backdateConfig: payload.backdateConfig,
            })
          : await claimsConfigService.createTemplate(payload);

        // The shared workflow is already persisted, even if a later type update fails.
        if (shared.approvalWorkflow) setActiveTemplate(current => ({ ...current, savedRules: true, id: savedTemplate.id }));

        // Update designations
        let nextTemplate = savedTemplate;
        const currentIds = new Set(savedTemplate.applicableDesignations);
        const nextIds = new Set(activeTemplate.designationIds);

        for (const designationId of activeTemplate.designationIds) {
          if (!currentIds.has(designationId)) {
            nextTemplate = await claimsConfigService.addDesignationToTemplate(
              projectId,
              savedTemplate.id,
              designationId,
            );
          }
        }

        for (const designationId of savedTemplate.applicableDesignations) {
          if (!nextIds.has(designationId)) {
            nextTemplate = await claimsConfigService.removeDesignationFromTemplate(
              projectId,
              savedTemplate.id,
              designationId,
            );
          }
        }

        // Save claim types with templateId
        // First, remove claim types that were deleted in the editor
        const currentEditorServerIds = new Set(
          activeTemplate.claimTypes
            .filter((ct) => ct.serverClaimTypeId)
            .map((ct) => ct.serverClaimTypeId),
        );
        const serverClaimTypes = nextTemplate.claimTypes ?? [];
        for (const serverCt of serverClaimTypes) {
          const ref = serverCt as { _id?: { toString(): string }; id?: string };
          const serverCtId = typeof serverCt === 'object' && serverCt !== null
            ? (ref._id?.toString() || ref.id)
            : undefined;
          if (serverCtId && !currentEditorServerIds.has(serverCtId)) {
            await claimsConfigService.deleteClaimType(serverCtId, projectId, nextTemplate.id);
          }
        }

        const updatedClaimTypes: EditorClaimType[] = [];
        
        for (const claimType of activeTemplate.claimTypes) {
          const approvalWorkflow = shared.approvalWorkflow
            ? { ...shared.approvalWorkflow, rejectionReasons: claimType.rejectionReasons ? rejectionReasonsToDto(claimType.rejectionReasons) : undefined }
            : buildApprovalWorkflow(claimType);

          const claimTypePayload = {
            name: claimType.name.trim(),
            isActive: claimType.active,
            capType: claimType.capType,
            fixedCap: claimType.capType === "fixed" ? Number(claimType.fixedCap) : undefined,
            conditionalCap: claimType.capType === "conditional" ? {
              defaultCap: Number(claimType.conditionalDefaultCap),
              conditions: claimType.conditions.map((c, i) => ({
                conditionField: claimType.conditionalField,
                operator: c.operator,
                conditionValue: c.conditionValue,
                capAmount: Number(c.capAmount),
                order: i + 1,
              })),
            } : undefined,
            approvalWorkflow,
            iconUrl: claimType.iconUrl || undefined,
            perKmRateConfig: claimType.perKmRateEnabled
              ? {
                  isEnabled: true,
                  ratePerKm: Number(claimType.perKmRatePerKm),
                  kmFieldKey: claimType.perKmFieldKey,
                }
              : { isEnabled: false },
          };

          if (claimType.serverClaimTypeId) {
            // Update: pass projectId/templateId as separate parameters, not in payload
            await claimsConfigService.updateClaimType(claimType.serverClaimTypeId, {
              projectId,
              templateId: nextTemplate.id,
              ...claimTypePayload,
            });
            updatedClaimTypes.push(withSavedRejectionReasons(claimType));
          } else {
            // Create: include projectId and templateId in payload
            const response = await claimsConfigService.createClaimType({
              projectId,
              templateId: nextTemplate.id,
              ...claimTypePayload,
            });
            updatedClaimTypes.push({
              ...withSavedRejectionReasons(claimType),
              serverClaimTypeId: response.claimTypeId,
              udfSchemaKey: response.udfSchemaKey,
            });
          }
        }

        const nextActiveTemplate: EditorTemplate = {
          ...activeTemplate,
          savedRules: Boolean(activeTemplate.rules),
          id: nextTemplate.id,
          claimTypes: updatedClaimTypes,
        };
        setActiveTemplate(nextActiveTemplate);
        setSavedEditorSnapshot(nextActiveTemplate);

        removeDraftClaimTypes(projectId, nextTemplate.id);
        await load();
        setToast({ message: savedMessage, type: "success" });
        if (proceedToBuilder && updatedClaimTypes.length) setView("builder");
        
      } else {
        // DIRECT MODE: New logic
        const payload = {
          ...shared,
          projectId,
          designationId: activeTemplate.designationId!,
          isModuleEnabled: activeTemplate.isModuleEnabled,
          backdateConfig: activeTemplate.backdateEnabled
            ? {
                isEnabled: true,
                allowedDays: Number(activeTemplate.backdateDays),
              }
            : {
                isEnabled: false,
                allowedDays: 0,
              },
        };

        // Create direct config
        const savedConfig = await claimsConfigService.createDirectConfig(payload);

        if (shared.approvalWorkflow) setActiveTemplate(current => ({ ...current, savedRules: true, id: savedConfig.id }));

        // Save claim types with designationId
        // First, remove claim types that were deleted in the editor
        const currentEditorServerIdsDirect = new Set(
          activeTemplate.claimTypes
            .filter((ct) => ct.serverClaimTypeId)
            .map((ct) => ct.serverClaimTypeId),
        );
        const serverClaimTypesDirect = savedConfig.claimTypes ?? [];
        for (const serverCt of serverClaimTypesDirect) {
          const ref = serverCt as { _id?: { toString(): string }; id?: string };
          const serverCtId = typeof serverCt === 'object' && serverCt !== null
            ? (ref._id?.toString() || ref.id)
            : undefined;
          if (serverCtId && !currentEditorServerIdsDirect.has(serverCtId)) {
            await claimsConfigService.deleteClaimType(serverCtId, projectId, activeTemplate.designationId!);
          }
        }

        const updatedClaimTypes: EditorClaimType[] = [];
        
        for (const claimType of activeTemplate.claimTypes) {
          const approvalWorkflow = shared.approvalWorkflow
            ? { ...shared.approvalWorkflow, rejectionReasons: claimType.rejectionReasons ? rejectionReasonsToDto(claimType.rejectionReasons) : undefined }
            : buildApprovalWorkflow(claimType);

          const claimTypePayload = {
            name: claimType.name.trim(),
            isActive: claimType.active,
            capType: claimType.capType,
            fixedCap: claimType.capType === "fixed" ? Number(claimType.fixedCap) : undefined,
            conditionalCap: claimType.capType === "conditional" ? {
              defaultCap: Number(claimType.conditionalDefaultCap),
              conditions: claimType.conditions.map((c, i) => ({
                conditionField: claimType.conditionalField,
                operator: c.operator,
                conditionValue: c.conditionValue,
                capAmount: Number(c.capAmount),
                order: i + 1,
              })),
            } : undefined,
            approvalWorkflow,
            iconUrl: claimType.iconUrl || undefined,
            perKmRateConfig: claimType.perKmRateEnabled
              ? {
                  isEnabled: true,
                  ratePerKm: Number(claimType.perKmRatePerKm),
                  kmFieldKey: claimType.perKmFieldKey,
                }
              : { isEnabled: false },
          };

          if (claimType.serverClaimTypeId) {
            // Update: pass projectId/designationId as separate parameters
            await claimsConfigService.updateClaimType(claimType.serverClaimTypeId, {
              projectId,
              designationId: activeTemplate.designationId!,
              ...claimTypePayload,
            });
            updatedClaimTypes.push(withSavedRejectionReasons(claimType));
          } else {
            // Create: include projectId and designationId in payload
            const response = await claimsConfigService.createClaimType({
              projectId,
              designationId: activeTemplate.designationId!,
              ...claimTypePayload,
            });
            updatedClaimTypes.push({
              ...withSavedRejectionReasons(claimType),
              serverClaimTypeId: response.claimTypeId,
              udfSchemaKey: response.udfSchemaKey,
            });
          }
        }

        const nextActiveTemplate: EditorTemplate = {
          ...activeTemplate,
          savedRules: Boolean(activeTemplate.rules),
          id: savedConfig.id,
          claimTypes: updatedClaimTypes,
        };
        setActiveTemplate(nextActiveTemplate);
        setSavedEditorSnapshot(nextActiveTemplate);

        await load();
        setToast({ message: savedMessage, type: "success" });
        if (proceedToBuilder && updatedClaimTypes.length) setView("builder");
      }
    } catch (err) {
      setToast({
        message: formatApiError(err, "Failed to save configuration"),
        type: "error",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleCloneTemplate(template: ClaimsTemplateDocument) {
    try {
      const cloned = await claimsConfigService.cloneTemplate(projectId, template);
      const draft = loadDraftClaimTypes(projectId, template.id);
      if (draft?.length) {
        persistDraftClaimTypes(
          projectId,
          cloned.id,
          draft.map((claimType) => ({
            ...claimType,
            id: makeId("claim_type"),
            expanded: false,
          })),
        );
      }
      await load();
      setToast({ message: `Cloned "${template.templateName}".`, type: "success" });
    } catch (err) {
      setToast({
        message: formatApiError(err, "Failed to clone configuration"),
        type: "error",
      });
    }
  }

  async function requestDelete(template: ClaimsTemplateDocument) {
    const ids = template.applicableDesignations;
    if (!ids.length && template.isTemplate) {
      setDeleteTarget(template);
      return;
    }
    // Never send a destructive request just to retrieve an employee count.
    try {
      const groups = await Promise.all([...new Set(ids)].map(id => claimsConfigService.designationHolders(projectId, id)));
      const count = groups.reduce((sum, group) => sum + group.count, 0);
      setToast({ message: `Remove its designations first. ${count} ${count === 1 ? "employee uses" : "employees use"} it.`, type: "error" });
    } catch {
      setToast({ message: "Remove its designations first. The employee count is unavailable.", type: "error" });
    }
  }

  async function handleDeleteTemplate() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await claimsConfigService.deleteTemplate(deleteTarget.id);
      removeDraftClaimTypes(projectId, deleteTarget.id);
      setDeleteTarget(null);
      await load();
      setToast({ message: `${getConfigDisplayName(deleteTarget)} deleted`, type: "success" });
    } catch (err) {
      setToast({
        message: formatApiError(err, "Could not delete the configuration"),
        type: "error",
      });
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  function updateSchema(fields: UdfSchemaField[]) {
    if (!selectedClaimType) return;
    setSchemasByClaimTypeId((prev) => ({ ...prev, [selectedClaimType.id]: fields }));
    setSchemaValidation((prev) => ({ ...prev, [selectedClaimType.id]: [] }));
    setSchemaErrors((prev) => ({ ...prev, [selectedClaimType.id]: null }));
  }

  async function handleSaveSchema() {
    if (!selectedClaimType) return;
    const fieldsToSave = normalizeStaticOptionMultiple(selectedSchema);
    const validation = validateSchema(fieldsToSave);
    if (validation.length > 0) {
      setSchemaValidation((prev) => ({ ...prev, [selectedClaimType.id]: validation }));
      return;
    }

    setSavingSchema(true);
    try {
      // Use backend-returned udfSchemaKey if available, otherwise fallback
      const schemaKey = selectedClaimType.udfSchemaKey || 
        normalizeClaimTypeSchemaKey(projectId, activeTemplate.id || "draft", selectedClaimType.id);
      
      await claimsConfigService.saveUdfSchema({
        projectId,
        schemaKey,
        fields: fieldsToSave,
      });
      setSchemasByClaimTypeId((prev) => ({ ...prev, [selectedClaimType.id]: fieldsToSave }));
      setSavedSchemasByClaimTypeId((prev) => ({ ...prev, [selectedClaimType.id]: fieldsToSave }));
      setToast({ message: `${selectedClaimType.name || "Claim"} form saved.`, type: "success" });
    } catch (err) {
      setSchemaErrors((prev) => ({
        ...prev,
        [selectedClaimType.id]: formatApiError(err, "Failed to save claim form"),
      }));
    } finally {
      setSavingSchema(false);
    }
  }

  const claimsFlowItems = claimsFlow?.steps ?? [];

  if (loading) {
    return (
      <div className="claims-page">
        <div className="edit-skeleton">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-section" />
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="claims-page">
        <div className="config-load-error">
          <p>{loadError}</p>
          <button className="btn btn-secondary btn-sm" onClick={() => void load()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="claims-page">
        {view === "list" ? (
          <div className="claims-listView">
            <div className="claims-listHeader">
              <div>
                <p className="claims-eyebrow">Claims Module</p>
                <h1 className="claims-title">Claims Configurations</h1>
                <p className="claims-subtitle">
                  Manage claims templates, designations, claim types, and form builders for{" "}
                  {projectName}.
                </p>
              </div>
              <Link href={modulesHref} className="claims-backLink claims-backLink--hero">
                <ArrowLeft size={14} /> Back to Modules
              </Link>
            </div>

            <div className="claims-heroStepper">
              <div className="claims-heroStepper__step claims-heroStepper__step--active">
                <span className="claims-heroStepper__bubble">1</span>
                <strong>Configuration Setup</strong>
              </div>
              <span className="claims-heroStepper__arrow">→</span>
              <div
                className={`claims-heroStepper__step${
                  claimsProgress.completed >= (claimsProgress.total || 2) ? " claims-heroStepper__step--complete" : ""
                }`}
              >
                <span className="claims-heroStepper__bubble claims-heroStepper__bubble--ghost">2</span>
                <strong>Form Builder</strong>
              </div>
            </div>

            {templates.length === 0 ? (
              <div className="claims-emptyState claims-emptyState--hero">
                <strong>No claims configurations yet</strong>
                <p>Create your first configuration to set up claim types and form rules.</p>
              </div>
            ) : (
              <div className="claims-configList">
                {templates.map((template, index) => (
                  <article
                    key={template.id}
                    className="claims-configCard"
                    onClick={() => applyTemplate(template, "editor")}
                  >
                    <div className="claims-configCard__index">{index + 1}</div>
                    <div className="claims-configCard__body">
                      <div className="claims-configCard__titleRow">
                        <strong>{getConfigDisplayName(template)}</strong>
                        <span>Project Admin escalation: {template.projectAdminEscalationEnabled === false ? "Off" : "On"}</span>
                        <span className={`claims-statusPill ${template.isTemplate ? '' : 'active'}`}>
                          {template.isTemplate ? 'Template' : 'Direct'}
                        </span>
                      </div>
                      <p>
                        {template.applicableDesignations.length
                          ? template.applicableDesignations
                              .map((id) => designationNameById.get(id) ?? id)
                              .join(", ")
                          : "No designations assigned"}
                      </p>
                    </div>
                    <div className="claims-configCard__actions" onClick={(e) => e.stopPropagation()}>
                      <button className="claims-cardBtn" onClick={() => void handleCloneTemplate(template)}>
                        <Copy size={12} /> Clone
                      </button>
                      <button className="claims-cardBtn" onClick={() => applyTemplate(template, "editor")}>
                        <Pencil size={12} /> Edit
                      </button>
                      <button
                        className="claims-cardBtn danger claims-cardBtn--iconOnly"
                        onClick={() => void requestDelete(template)}
                        aria-label={`Delete ${template.templateName}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            <button
              type="button"
              className="claims-addStrip"
              onClick={() => applyTemplate(null, "editor")}
            >
              <Plus size={22} />
              <span>Add New Configuration</span>
            </button>
          </div>
        ) : null}

        {view === "editor" ? (
          <div className="claims-editorView">
            <div className="claims-listHeader">
              <div>
                <p className="claims-eyebrow">Claims Module</p>
                <h1 className="claims-title">{activeConfigurationLabel}</h1>
                <p className="claims-subtitle">
                  Configure claim types with caps and their approval levels, the time window,
                  Project Admin escalation and payout tracking.
                </p>
              </div>
              <button
                type="button"
                className="claims-backLink claims-backLink--hero"
                onClick={() => setView("list")}
              >
                <ChevronLeft size={14} /> All Configs
              </button>
            </div>

            <div className="claims-heroStepper">
              <div className="claims-heroStepper__step claims-heroStepper__step--active">
                <span className="claims-heroStepper__bubble">1</span>
                <strong>Configuration Setup</strong>
              </div>
              <span className="claims-heroStepper__arrow">→</span>
              <div className="claims-heroStepper__step">
                <span className="claims-heroStepper__bubble claims-heroStepper__bubble--ghost">2</span>
                <strong>Form Builder</strong>
              </div>
            </div>

            {formErrors.length > 0 ? (
              <div className="claims-errorBanner" id="claims-save-errors" tabIndex={-1} role="alert">
                <strong>Can’t save yet: {formErrors.length} {formErrors.length === 1 ? "issue" : "issues"}</strong>
                {formErrors.map((message, index) => (
                  <p key={index}>{message}</p>
                ))}
              </div>
            ) : null}

            <div className="claims-editorGrid">
              <div className="claims-editorMain">

                <ClaimsConfigSettingsCard
                  mode={configType}
                  configurationName={configSettingsName}
                  onConfigurationNameChange={(value) => updateTemplate("templateName", value)}
                  designations={designations}
                  selectedDesignationIds={selectedSettingsDesignationIds}
                  onSelectedDesignationIdsChange={(nextIds) => {
                    if (configType === "template") {
                      updateTemplate("designationIds", nextIds);
                    } else {
                      updateTemplate("designationId", nextIds[0] ?? "");
                    }
                  }}
                  overlappingConfigsByDesignationId={overlappingConfigsByDesignationId}
                  defaultOpen
                />



                <ClaimsTimeWindowCard
                  enabled={activeTemplate.backdateEnabled}
                  allowedDays={activeTemplate.backdateDays}
                  onEnabledChange={(checked) => updateTemplate("backdateEnabled", checked)}
                  onAllowedDaysChange={(value) => updateTemplate("backdateDays", value)}
                  defaultOpen={false}
                />

                <section className="claims-sectionCard">
                  <div className="claims-sectionCard__head">
                    <div>
                      <p className="claims-sectionEyebrow">Mode Selection</p>
                      <h2>Configuration Type</h2>
                    </div>
                  </div>
                  <div className="claims-radioGroup">
                    <label className="claims-radioOption">
                      <input
                        type="radio"
                        name="configType"
                        value="template"
                        checked={configType === 'template'}
                        onChange={() => {
                          setConfigType('template');
                          updateTemplate('configType', 'template');
                        }}
                      />
                      <div>
                        <strong>Template (Shared Configuration)</strong>
                        <p>Apply same claims config to multiple designations</p>
                      </div>
                    </label>
                    <label className="claims-radioOption">
                      <input
                        type="radio"
                        name="configType"
                        value="direct"
                        checked={configType === 'direct'}
                        onChange={() => {
                          setConfigType('direct');
                          updateTemplate('configType', 'direct');
                        }}
                      />
                      <div>
                        <strong>Direct (Designation-Specific)</strong>
                        <p>Create config for one specific designation only</p>
                      </div>
                    </label>
                  </div>
                </section>

                <section className="claims-sectionCard">
                  <div className="claims-sectionCard__head">
                    <div>
                      <p className="claims-sectionEyebrow">Basics</p>
                      <h2>Module Status</h2>
                    </div>
                  </div>
                  <div className="claims-toggleSurface">
                    <div>
                      <strong>Module Status</strong>
                      <p>Enable or disable claims for the assigned designations.</p>
                    </div>
                    <label className="toggle">
                      <input
                        type="checkbox"
                        checked={activeTemplate.isModuleEnabled}
                        onChange={(e) => updateTemplate("isModuleEnabled", e.target.checked)}
                      />
                      <span className="toggle-track" />
                      <span className="toggle-thumb" />
                    </label>
                  </div>
                </section>

                <section className={`claims-settingsCard${claimTypesSectionOpen ? " open" : ""}`}>
                  <button
                    type="button"
                    className="claims-settingsCard__head"
                    onClick={() => setClaimTypesSectionOpen((prev) => !prev)}
                    aria-expanded={claimTypesSectionOpen}
                    aria-controls="claims-types-caps-body"
                  >
                    <span className="claims-settingsCard__headLeft">
                      <span
                        className="claims-settingsCard__icon claims-settingsCard__icon--blue"
                        aria-hidden="true"
                      >
                        <CreditCard size={20} strokeWidth={1.9} />
                      </span>
                      <span className="claims-settingsCard__heading">
                        <span className="claims-settingsCard__titleRow">
                          <span className="claims-settingsCard__title">Claim Types &amp; Caps</span>
                        </span>
                        <span className="claims-settingsCard__desc">
                          Per-type caps and conditional sub-fields. Visit claims are set in Visits
                        </span>
                      </span>
                    </span>
                    <ChevronDown size={18} className="claims-settingsCard__chevron" aria-hidden="true" />
                  </button>

                  {claimTypesSectionOpen ? (
                    <div className="claims-settingsCard__body" id="claims-types-caps-body">
                      <div className="claims-timeWindow__info">
                        <Info size={16} aria-hidden="true" />
                        <p>
                          Each claim type has a cap and its own claim form. The{" "}
                          <strong>approval levels</strong> below apply to every claim type. A{" "}
                          <strong>conditional sub-field</strong> (e.g. Mode, City) appears in the
                          mobile form, and the app blocks an amount above the cap.
                        </p>
                      </div>

                      <div className="claims-accordionList">
                        {activeTemplate.claimTypes.map((claimType, index) => {
                          const localTravel = /^travel\s*[-–—]\s*local$/i.test(claimType.name.trim());
                          const capLabel =
                            claimType.capType === "conditional"
                              ? `Conditional · ${claimType.conditions.length} condition${claimType.conditions.length !== 1 ? "s" : ""}`
                              : claimType.capType === "no-cap"
                                ? "No cap"
                                : `Fixed ₹${formatRupeeAmount(claimType.fixedCap)}`;
                          const approvalSummary =
                            activeTemplate.rules && activeTemplate.approvalEnabled === false
                              ? "Approval off"
                              : getApprovalFlowSummary(activeTemplate.rules, claimType.approvalWorkflow, payoutFinanceDesignationName);

                          return (
                            <div
                              key={claimType.id}
                              className={`claims-accordion${claimType.expanded ? " expanded" : ""}`}
                            >
                              <div className="claims-accordion__headRow">
                                <button
                                  type="button"
                                  className="claims-accordion__headBtn"
                                  aria-expanded={claimType.expanded}
                                  onClick={() =>
                                    updateClaimType(claimType.id, { expanded: !claimType.expanded })
                                  }
                                >
                                  <ChevronDown size={15} className="claims-accordion__chevron" />
                                  <span className="claims-accordion__titleWrap">
                                    <strong>{claimType.name || `Untitled Type ${index + 1}`}</strong>
                                    <span className="claims-accordion__meta">
                                      <span>{capLabel}</span>
                                      {localTravel && claimType.perKmRateEnabled && claimType.perKmRatePerKm && (
                                        <span>· ₹{Number(claimType.perKmRatePerKm).toFixed(2)}/km</span>
                                      )}
                                      {approvalSummary ? (
                                        <>
                                          <span aria-hidden="true">&middot;</span>
                                          <span className="claims-accordion__approvalFlow">
                                            <GitBranch size={11} aria-hidden="true" />
                                            {approvalSummary}
                                          </span>
                                        </>
                                      ) : null}
                                    </span>
                                  </span>
                                </button>
                                <div className="claims-accordion__headActions">
                                  <span
                                    className={`claims-typeStatusPill${claimType.active ? " active" : ""}`}
                                  >
                                    {claimType.active ? "Active" : "Inactive"}
                                  </span>
                                  <label className="toggle">
                                    <input
                                      type="checkbox"
                                      aria-label={`Toggle ${claimType.name || `claim type ${index + 1}`} active status`}
                                      checked={claimType.active}
                                      onChange={(e) =>
                                        updateClaimType(claimType.id, { active: e.target.checked })
                                      }
                                    />
                                    <span className="toggle-track" />
                                    <span className="toggle-thumb" />
                                  </label>
                                </div>
                              </div>

                          {claimType.expanded ? (
                            <div className="claims-accordion__body">
                              <div className="claims-fieldGrid two">
                                <label className="claims-field">
                                  <span>Type Name</span>
                                  <input
                                    className="form-input"
                                    value={claimType.name}
                                    onChange={(e) => updateClaimType(claimType.id, { name: e.target.value })}
                                    placeholder="Travel"
                                  />
                                </label>
                                <label className="claims-field">
                                  <span>Icon URL</span>
                                  <input
                                    className="form-input"
                                    value={claimType.iconUrl}
                                    onChange={(e) =>
                                      updateClaimType(claimType.id, { iconUrl: e.target.value })
                                    }
                                    placeholder="https://..."
                                  />
                                </label>
                              </div>

                              <div className="claims-inlineControls">
                                <div className="claims-inlineGroup">
                                  <span className="claims-inlineLabel">Cap type</span>
                                  <div className="radio-pill-group">
                                    {["fixed", "conditional", "no-cap"].map((capType) => (
                                      <label
                                        key={capType}
                                        className={`radio-pill${claimType.capType === capType ? " selected" : ""}`}
                                      >
                                        <input
                                          type="radio"
                                          checked={claimType.capType === capType}
                                          onChange={() =>
                                            updateClaimType(claimType.id, {
                                              capType: capType as EditorClaimType["capType"],
                                            })
                                          }
                                        />
                                        {capType === "no-cap"
                                          ? "No Cap"
                                          : capType.charAt(0).toUpperCase() + capType.slice(1)}
                                      </label>
                                    ))}
                                  </div>
                                </div>
                                <label className="claims-activeToggle">
                                  <span className="claims-inlineLabel">Active</span>
                                  <span className="toggle">
                                    <input
                                      type="checkbox"
                                      checked={claimType.active}
                                      onChange={(e) =>
                                        updateClaimType(claimType.id, { active: e.target.checked })
                                      }
                                    />
                                    <span className="toggle-track" />
                                    <span className="toggle-thumb" />
                                  </span>
                                </label>
                              </div>

                              {claimType.capType === "no-cap" && (
                                <p className="claims-alert claims-alert--warning">
                                  No per-entry cap. Any amount can be submitted. Approvers{payoutFinanceDesignationName ? " and V5 Finance" : ""} are the only check.
                                </p>
                              )}
                              {claimType.capType === "fixed" ? (
                                <label className="claims-field claims-field--compact">
                                  <span>Fixed Cap Amount</span>
                                  <input
                                    className="form-input"
                                    type="number"
                                    min={0.01}
                                    step="0.01"
                                    value={claimType.fixedCap}
                                    onChange={(e) =>
                                      updateClaimType(claimType.id, { fixedCap: e.target.value })
                                    }
                                  />
                                </label>
                              ) : null}

                              {claimType.capType === "conditional" ? (
                                <div className="claims-conditionalBox">
                                  <div className="claims-fieldGrid two">
                                    <label className="claims-field">
                                      <span>Condition Sub-field Name</span>
                                      <input
                                        className="form-input"
                                        value={claimType.conditionalField}
                                        onChange={(e) =>
                                          updateClaimType(claimType.id, {
                                            conditionalField: e.target.value,
                                          })
                                        }
                                        placeholder="Mode, City, Type"
                                      />
                                    </label>
                                    <label className="claims-field">
                                      <span>Default Cap</span>
                                      <input
                                        className="form-input"
                                        type="number"
                                        min={0.01}
                                        step="0.01"
                                        value={claimType.conditionalDefaultCap}
                                        onChange={(e) =>
                                          updateClaimType(claimType.id, {
                                            conditionalDefaultCap: e.target.value,
                                          })
                                        }
                                      />
                                    </label>
                                  </div>

                                  <div className="claims-conditionHeader">
                                    <span>{claimType.conditionalField || "Value"}</span>
                                    <span>Cap (₹)</span>
                                    <span />
                                  </div>
                                  {claimType.conditions.map((condition) => (
                                    <div key={condition.id} className="claims-conditionRow">
                                      <input
                                        className="form-input"
                                        value={condition.conditionValue}
                                        onChange={(e) =>
                                          updateClaimType(claimType.id, {
                                            conditions: claimType.conditions.map((item) =>
                                              item.id === condition.id
                                                ? { ...item, conditionValue: e.target.value }
                                                : item,
                                            ),
                                          })
                                        }
                                        placeholder="Bus"
                                      />
                                      <input
                                        className="form-input"
                                        type="number"
                                        min={0.01}
                                        step="0.01"
                                        value={condition.capAmount}
                                        onChange={(e) =>
                                          updateClaimType(claimType.id, {
                                            conditions: claimType.conditions.map((item) =>
                                              item.id === condition.id
                                                ? { ...item, capAmount: e.target.value }
                                                : item,
                                            ),
                                          })
                                        }
                                      />
                                      <button
                                        className="claims-cardBtn danger"
                                        onClick={() =>
                                          updateClaimType(claimType.id, {
                                            conditions: claimType.conditions.filter(
                                              (item) => item.id !== condition.id,
                                            ),
                                          })
                                        }
                                      >
                                        Remove
                                      </button>
                                    </div>
                                  ))}
                                  <button
                                    className="claims-cardBtn"
                                    onClick={() =>
                                      updateClaimType(claimType.id, {
                                        conditions: [
                                          ...claimType.conditions,
                                          createEmptyCondition(claimType.conditions.length),
                                        ],
                                      })
                                    }
                                  >
                                    <Plus size={12} /> Add {claimType.conditionalField || "Condition"}
                                  </button>
                                </div>
                              ) : null}

                              {activeTemplate.rules ? (
                                <RejectionReasonsSection value={claimType.rejectionReasons}
                                  onChange={(next) => updateClaimType(claimType.id, { rejectionReasons: next })}
                                  error={formErrors.length ? validateRejectionReasons(claimType.rejectionReasons)[0] : undefined}
                                  requestNoun="claim" />
                              ) : (
                              <div className="claims-subPanel">
                                <div className="claims-subPanel__head">
                                  <div>
                                    <strong>Approval Workflow for {claimType.name || "this type"}</strong>
                                    <p>Configure approval levels specific to this claim type.</p>
                                  </div>
                                  <label className="toggle">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(claimType.approvalWorkflow?.levels.length)}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          updateClaimType(claimType.id, {
                                            approvalWorkflow: {
                                              levels: [createEmptyApprovalLevel(0)],
                                            },
                                          });
                                        } else {
                                          updateClaimType(claimType.id, {
                                            approvalWorkflow: undefined,
                                          });
                                        }
                                      }}
                                    />
                                    <span className="toggle-track" />
                                    <span className="toggle-thumb" />
                                  </label>
                                </div>

                                {claimType.approvalWorkflow?.levels.length ? (
                                  <div className="claims-approvalList">
                                    <div className="claims-toggleSurface">
                                      <div>
                                        <strong>Email manager when request reaches Inbox</strong>
                                        <p>Sends email to the current approver when the request is assigned to them.</p>
                                      </div>
                                      <label className="toggle">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(claimType.approvalWorkflow.notifyApproverOnRoute)}
                                          onChange={(e) =>
                                            updateClaimType(claimType.id, {
                                              approvalWorkflow: {
                                                levels: claimType.approvalWorkflow!.levels,
                                                notifyApproverOnRoute: e.target.checked,
                                              },
                                            })
                                          }
                                        />
                                        <span className="toggle-track" />
                                        <span className="toggle-thumb" />
                                      </label>
                                    </div>
                                    <div className="claims-approvalHeader" aria-hidden="true">
                                      <span>Order</span>
                                      <span>Approver designation</span>
                                      <span>Mode</span>
                                      <span>Auto action</span>
                                      <span>After days</span>
                                      <span />
                                    </div>
                                    {claimType.approvalWorkflow.levels.map((level) => (
                                      <div key={level.id} className="claims-approvalRow">
                                        <input
                                          className="form-input"
                                          type="number"
                                          min={1}
                                          step={1}
                                          value={level.order}
                                          onChange={(e) =>
                                            updateClaimType(claimType.id, {
                                              approvalWorkflow: {
                                                ...claimType.approvalWorkflow,
                                                levels: claimType.approvalWorkflow!.levels.map((item) =>
                                                  item.id === level.id ? { ...item, order: e.target.value } : item
                                                ),
                                              },
                                            })
                                          }
                                        />
                                        <select
                                          className="form-input"
                                          value={level.designationId}
                                          onChange={(e) =>
                                            updateClaimType(claimType.id, {
                                              approvalWorkflow: {
                                                ...claimType.approvalWorkflow,
                                                levels: claimType.approvalWorkflow!.levels.map((item) =>
                                                  item.id === level.id ? { ...item, designationId: e.target.value } : item
                                                ),
                                              },
                                            })
                                          }
                                        >
                                          <option value="">Select designation</option>
                                          {designations.map((designation) => (
                                            <option key={designation.id} value={designation.id}>
                                              {designation.name}
                                            </option>
                                          ))}
                                        </select>
                                        <select
                                          className="form-input"
                                          value={level.mode}
                                          onChange={(e) =>
                                            updateClaimType(claimType.id, {
                                              approvalWorkflow: {
                                                ...claimType.approvalWorkflow,
                                                levels: claimType.approvalWorkflow!.levels.map((item) =>
                                                  item.id === level.id ? { ...item, mode: e.target.value as ClaimApprovalMode } : item
                                                ),
                                              },
                                            })
                                          }
                                        >
                                          {["App", "Web", "Both"].map((mode) => (
                                            <option key={mode} value={mode}>{mode}</option>
                                          ))}
                                        </select>
                                        <select
                                          className="form-input"
                                          aria-label="Auto action"
                                          value={level.autoAction ?? "None"}
                                          onChange={(e) =>
                                            updateClaimType(claimType.id, {
                                              approvalWorkflow: {
                                                ...claimType.approvalWorkflow,
                                                levels: claimType.approvalWorkflow!.levels.map((item) =>
                                                  item.id === level.id
                                                    ? {
                                                        ...item,
                                                        ...patchApprovalAutoAction(
                                                          e.target.value as ApprovalAutoAction,
                                                          item.autoActionDays,
                                                        ),
                                                      }
                                                    : item
                                                ),
                                              },
                                            })
                                          }
                                        >
                                          <option value="None">None</option>
                                          <option value="AutoApprove">Auto Approve</option>
                                          <option value="AutoReject">Auto Reject</option>
                                        </select>
                                        <input
                                          className="form-input"
                                          aria-label="After days"
                                          type="number"
                                          min={1}
                                          max={30}
                                          step={1}
                                          disabled={(level.autoAction ?? "None") === "None"}
                                          value={(level.autoAction ?? "None") === "None" ? "0" : level.autoActionDays}
                                          onChange={(e) =>
                                            updateClaimType(claimType.id, {
                                              approvalWorkflow: {
                                                ...claimType.approvalWorkflow,
                                                levels: claimType.approvalWorkflow!.levels.map((item) =>
                                                  item.id === level.id ? { ...item, autoActionDays: e.target.value } : item
                                                ),
                                              },
                                            })
                                          }
                                        />
                                        <button
                                          className="claims-cardBtn danger"
                                          onClick={() =>
                                            updateClaimType(claimType.id, {
                                              approvalWorkflow: {
                                                ...claimType.approvalWorkflow,
                                                levels: claimType.approvalWorkflow!.levels.filter((item) => item.id !== level.id),
                                              },
                                            })
                                          }
                                        >
                                          Remove
                                        </button>
                                      </div>
                                    ))}
                                    <button
                                      className="claims-cardBtn"
                                      onClick={() =>
                                        updateClaimType(claimType.id, {
                                          approvalWorkflow: {
                                            ...claimType.approvalWorkflow,
                                            levels: [
                                              ...claimType.approvalWorkflow!.levels,
                                              createEmptyApprovalLevel(claimType.approvalWorkflow!.levels.length),
                                            ],
                                          },
                                        })
                                      }
                                    >
                                      <Plus size={12} /> Add Approval Level
                                    </button>

                                    <RejectionReasonsSection
                                      value={claimType.rejectionReasons}
                                      onChange={(next) => updateClaimType(claimType.id, { rejectionReasons: next })}
                                      error={formErrors.length ? validateRejectionReasons(claimType.rejectionReasons)[0] : undefined}
                                      requestNoun="claim"
                                    />
                                  </div>
                                ) : null}
                              </div>

                              )}
                              {localTravel && (
                                <div className="claims-paEscalation__ruleCard">
                                  <span className="claims-paEscalation__ruleIcon"><Lock size={15} aria-hidden="true" /></span>
                                  <div className="claims-paEscalation__ruleBody">
                                    <strong>Travel – Local</strong>
                                    <p>It keeps its current form and rate, and follows the same approval levels as every other claim type.</p>
                                  </div>
                                </div>
                              )}
                              {/* Per-KM Rate Section */}
                              <div className="claims-subPanel">
                                <div className="claims-subPanel__head">
                                  <div>
                                    <strong>Per-KM Rate Calculation</strong>
                                    <p>Auto-calculate claim amount based on distance (km × rate).</p>
                                  </div>
                                  <label className="toggle">
                                    <input
                                      type="checkbox"
                                      checked={claimType.perKmRateEnabled}
                                      onChange={(e) =>
                                        updateClaimType(claimType.id, {
                                          perKmRateEnabled: e.target.checked,
                                        })
                                      }
                                    />
                                    <span className="toggle-track" />
                                    <span className="toggle-thumb" />
                                  </label>
                                </div>

                                {claimType.perKmRateEnabled ? (
                                  <div className="claims-fieldGrid two">
                                    <label className="claims-field">
                                      <span>Rate Per KM (₹)</span>
                                      <input
                                        className="form-input"
                                        type="number"
                                        min={0.01}
                                        step="0.01"
                                        value={claimType.perKmRatePerKm}
                                        onChange={(e) =>
                                          updateClaimType(claimType.id, {
                                            perKmRatePerKm: e.target.value,
                                          })
                                        }
                                        placeholder="8.5"
                                      />
                                    </label>
                                    <label className="claims-field">
                                      <span>KM Field Key (UDF)</span>
                                      <input
                                        className="form-input"
                                        value={claimType.perKmFieldKey}
                                        onChange={(e) =>
                                          updateClaimType(claimType.id, {
                                            perKmFieldKey: e.target.value,
                                          })
                                        }
                                        placeholder="distance_km"
                                      />
                                      <p className="claims-fieldHint">
                                        Enter the exact field key you will create in the Form Builder (Step 2) as a NUMBER type field. The claim amount will be calculated as: this field value x rate per km.
                                      </p>
                                    </label>
                                  </div>
                                ) : null}
                              </div>

                              <div className="claims-rowEnd">
                                <button
                                  className="claims-cardBtn danger"
                                  onClick={() =>
                                    updateTemplate(
                                      "claimTypes",
                                      activeTemplate.claimTypes.filter((item) => item.id !== claimType.id),
                                    )
                                  }
                                >
                                  <Trash2 size={12} /> Remove Type
                                </button>
                              </div>
                            </div>
                          ) : null}
                            </div>
                          );
                        })}

                        <div
                          className={`claims-accordion claims-accordion--visit${visitClaimsExpanded ? " expanded" : ""}`}
                        >
                          <div className="claims-accordion__headRow">
                            <button
                              type="button"
                              className="claims-accordion__headBtn"
                              aria-expanded={visitClaimsExpanded}
                              onClick={() => setVisitClaimsExpanded((prev) => !prev)}
                            >
                              <ChevronDown size={15} className="claims-accordion__chevron" />
                              <span className="claims-accordion__titleWrap">
                                <span className="claims-accordion__titleInline">
                                  <strong>Visit claims</strong>
                                  <span className="claims-visitBadge">Set in Visits</span>
                                </span>
                                <span className="claims-accordion__meta">
                                  <span>Raised from the visit day summary &middot; not a claim type</span>
                                </span>
                              </span>
                            </button>
                          </div>
                          {visitClaimsExpanded ? (
                            <div className="claims-accordion__body claims-accordion__body--visit">
                              <VisitClaimSummary projectId={projectId} designationIds={selectedSettingsDesignationIds}
                                names={designationNameById} finance={payoutFinanceDesignationName} />
                              <p className="claims-visitNote">
                                Manage the rate, daily distance cap, resubmissions and approval levels in{" "}
                                <Link href={visitsHref} className="claims-visitLink">Visits › Claims</Link>.
                                Payout tracking and withdrawal follow this claims configuration.
                              </p>
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <div className="claims-typesFooter">
                        <button
                          type="button"
                          className="claims-addTypeBtn"
                          onClick={() => setAddClaimTypeOpen(true)}
                        >
                          <Plus size={14} /> Add Claim Type
                        </button>
                      </div>
                    </div>
                  ) : null}
                </section>

                <ManagerEditor
                  key={activeTemplate.id}
                  finance={payoutFinanceDesignationName}
                  escalationCard={activeTemplate.rules ? (
                    <ClaimsProjectAdminEscalationCard
                      enabled={projectAdminEscalationEnabled}
                      onEnabledChange={handleProjectAdminEscalationChange}
                      hasRouteToProjectAdmin={hasRouteToProjectAdmin}
                      timeoutDays={activeTemplate.projectAdminTimeoutDays ?? "7"}
                      onTimeoutDaysChange={(value) => updateTemplate("projectAdminTimeoutDays", value)}
                      timeoutAction={activeTemplate.projectAdminTimeoutAction ?? "AUTO_REJECT"}
                      onTimeoutActionChange={(value) =>
                        updateTemplate("projectAdminTimeoutAction", value)
                      }
                      attachmentRequired={activeTemplate.projectAdminAttachmentRequired !== false}
                      onAttachmentRequiredChange={(required) =>
                        updateTemplate("projectAdminAttachmentRequired", required)
                      }
                      defaultOpen={false}
                    />
                  ) : undefined}
                  onEscalationOff={() => setToast({ type: "success", message: "Project Admin escalation off" })}
                  types={activeTemplate.claimTypes.map(t => t.name)}
                  value={activeTemplate.rules}
                  enabled={activeTemplate.approvalEnabled !== false}
                  onEnable={enabled => updateTemplate("approvalEnabled", enabled)}
                  locked={!activeTemplate.id || activeTemplate.savedRules}
                  legacy={activeTemplate.claimTypes.some(t => t.approvalWorkflow?.levels.length)}
                  onChange={rules => setActiveTemplate(current => ({
                    ...current, rules, approvalEnabled: rules ? current.approvalEnabled ?? true : undefined,
                  }))}
                >
                  <ManagerCoverage projectId={projectId} configuration={activeConfigurationLabel}
                    designations={selectedSettingsDesignationIds} rules={activeTemplate.rules} onNotify={setToast} />
                </ManagerEditor>

                <ClaimsEmployeeActionsCard
                  withdrawPolicy={activeTemplate.withdrawPolicy ?? "NOT_ALLOWED"}
                  onWithdrawPolicyChange={(policy) => updateTemplate("withdrawPolicy", policy)}
                  defaultOpen={false}
                />

                <ClaimsPayoutTrackingCard
                  projectId={projectId}
                  enabled={Boolean(activeTemplate.payoutTrackingEnabled)}
                  onEnabledChange={(checked) => updateTemplate("payoutTrackingEnabled", checked)}
                  designations={designations}
                  financeDesignationId={activeTemplate.payoutFinanceDesignationId ?? ""}
                  onFinanceDesignationIdChange={(value) =>
                    updateTemplate("payoutFinanceDesignationId", value)
                  }
                  allowRejectValidated={activeTemplate.payoutAllowRejectValidated}
                  onAllowRejectValidatedChange={(allow) =>
                    updateTemplate("payoutAllowRejectValidated", allow)
                  }
                  defaultOpen={false}
                />
              </div>

              <aside className="claims-editorSide">
                <section className="claims-sectionCard">
                  <div className="claims-sectionCard__head">
                    <div>
                      <p className="claims-sectionEyebrow">Wizard Status</p>
                      <h2>Project Completion</h2>
                    </div>
                  </div>
                  <div className="claims-wizardItems compact">
                    {claimsFlowItems.map((step) => (
                      <div key={step.key} className="claims-wizardItem">
                        <span className={`claims-wizardDot ${step.status === "COMPLETED" ? "done" : ""}`} />
                        <div>
                          <strong>{step.key.replaceAll("_", " ")}</strong>
                          <p>{step.status}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </aside>
            </div>

            <div className="claims-editorSaveBar" role="region" aria-label="Save actions">
              <div className="claims-editorSaveBar__status">
                {isEditorDirty ? (
                  <>
                    <span className="claims-editorSaveBar__dot" aria-hidden="true" />
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>Unsaved changes</span>
                  </>
                ) : (
                  <span>All changes saved</span>
                )}
              </div>
              <div className="claims-editorSaveBar__actions">
                <button
                  type="button"
                  className="claims-saveBarBtn claims-saveBarBtn--discard"
                  onClick={handleDiscardChanges}
                  disabled={!isEditorDirty || saving}
                >
                  Discard
                </button>
                <button
                  type="button"
                  className="claims-saveBarBtn claims-saveBarBtn--save"
                  onClick={() => void handleSaveTemplate(false)}
                  disabled={saving}
                >
                  {saving ? "Saving…" : "Save"}
                </button>
                <button
                  type="button"
                  className="claims-saveBarBtn claims-saveBarBtn--proceed"
                  onClick={() => void handleSaveTemplate(true)}
                  disabled={saving || !activeTemplate.claimTypes.length}
                >
                  <ChevronRight size={15} aria-hidden="true" />
                  <span>{saving ? "Saving…" : "Save & Proceed to Form Builder"}</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {view === "builder" ? (
          <div className="claims-builderView">
            <div className="claims-builderTopbar">
              <div className="claims-builderTopbar__left">
                <button className="claims-configBackBtn" onClick={() => setView("editor")}>
                  <ArrowLeft size={14} /> Configuration
                </button>
                <div>
                  <div className="claims-titleSm">
                    Form Builder ·{" "}
                    <span>{activeTemplate.templateName.trim() || "New Configuration"}</span>
                  </div>
                  <div className="claims-subtitleSm">Step 2 of 2 · Claim Form Builder</div>
                </div>
              </div>
            </div>

            <div className="claims-builderTabs">
              {activeTemplate.claimTypes.map((claimType) => (
                <button
                  key={claimType.id}
                  type="button"
                  className={`claims-builderTab${selectedClaimType?.id === claimType.id ? " active" : ""}`}
                  onClick={() => setSelectedBuilderClaimTypeId(claimType.id)}
                >
                  {claimType.name || "Untitled"}
                </button>
              ))}
            </div>

            {selectedClaimType ? (
              <>
                {selectedClaimType.perKmRateEnabled && selectedClaimType.perKmFieldKey && (
                  (() => {
                    const kmFieldExists = selectedSchema.some(
                      (f) => f.fieldKey === selectedClaimType.perKmFieldKey
                    );
                    const kmFieldIsNumber = selectedSchema.some(
                      (f) => f.fieldKey === selectedClaimType.perKmFieldKey && f.type === "NUMBER"
                    );
                    if (!kmFieldExists) {
                      return (
                        <div className="claims-alert claims-alert--warning">
                          <strong>Per-KM Rate requires a NUMBER field</strong>
                          <p>
                            This claim type has per-km calculation enabled with field key <code>{selectedClaimType.perKmFieldKey}</code>. 
                            Please add a field with this exact key and type <strong>NUMBER</strong> in the form below.
                          </p>
                        </div>
                      );
                    }
                    if (!kmFieldIsNumber) {
                      return (
                        <div className="claims-alert claims-alert--danger">
                          <strong>Field type mismatch</strong>
                          <p>
                            Field <code>{selectedClaimType.perKmFieldKey}</code> exists but is not a NUMBER type. Per-km rate calculation requires a NUMBER field to work correctly.
                          </p>
                        </div>
                      );
                    }
                    return null;
                  })()
                )}
                <ClaimsFormBuilderV2
                projectId={projectId}
                claimTypeName={selectedClaimType.name || "Claim"}
                fields={selectedSchema}
                savedFields={selectedSavedSchema}
                loading={false}
                saving={savingSchema}
                error={schemaErrors[selectedClaimType.id] ?? null}
                validationErrors={schemaValidation[selectedClaimType.id] ?? []}
                onChange={updateSchema}
                onSave={() => void handleSaveSchema()}
                onBack={() => setView("editor")}
              />
              </>
            ) : (
              <div className="claims-emptyState">
                <strong>No claim type selected</strong>
                <p>Add at least one claim type in configuration before building a form.</p>
              </div>
            )}
          </div>
        ) : null}
      </div>

      <AddClaimTypeModal
        open={addClaimTypeOpen}
        existingNames={activeTemplate.claimTypes.map((claimType) => claimType.name)}
        onClose={() => setAddClaimTypeOpen(false)}
        onAdd={handleAddClaimType}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        isLoading={deleting}
        onConfirm={() => void handleDeleteTemplate()}
        title={deleteTarget ? `Delete ${getConfigDisplayName(deleteTarget)}?` : "Delete configuration"}
        message="It has no designations, so no employee uses it. Claims already submitted under it keep their rules. You can’t undo this."
        confirmLabel="Delete"
        variant="danger"
      />

      <If2Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}
