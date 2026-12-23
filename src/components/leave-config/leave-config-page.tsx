"use client";

import { Allow } from "@/components/auth/allow";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  FileUp,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { If2Toast, type ToastState } from "@/components/accounts/if2-toast";
import {
  UploadAuditHistoryButton,
  UploadErrorLogButton,
} from "@/components/project-admin/uploaders/upload-audit-history";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal, ModalFooter } from "@/components/ui/modal";
import {
  designationService,
  featureConfigService,
  formatApiError,
  leaveConfigService,
  normalizeLeaveTakeOver,
  udfConfigService,
  type Designation,
  type HolidayGroupingField,
  type HolidayUploadSummary,
  type LeaveApprovalLevel,
  type LeaveAutoAction,
  type LeaveConfigDocument,
  type LeaveCreditRuleType,
  type LeaveEntitlementType,
  type LeaveHoliday,
  type LeaveHolidayType,
  type LeavePolicy,
  type LeaveSpecialTemplate,
  type LeaveTypeConfig,
  type LeaveTypeMode,
  type LeaveYear,
  type UdfSchemaField,
} from "@/lib/api";
import { hasLeaveAutoApprovalFallback } from "@/lib/api/leave-config-service";
import { projectUsersService } from "@/lib/api/project-users-service";
import { projectAdminBase } from "@/lib/nav/nav";
import { RejectionReasonsSection } from "@/components/approval/rejection-reasons-section";
import { ApprovalWindowEditor } from "@/components/approval/approval-window-editor";
import { MonthlyApprovalHierarchy } from "@/components/approval/monthly-approval-hierarchy";
import { ResubmissionAttemptsField } from "@/components/approval/resubmission-attempts-field";
import { resubmissionAttemptsError } from "@/lib/approval/resubmission-attempts";
import { validateRejectionReasons } from "@/lib/approval/rejection-reasons";
import { LeavePolicyAutoApprovalEditor } from "./leave-policy-auto-approval-editor";
import type { LeavePolicyAutoApprovalInput } from "@/lib/api/leave-config-service";
import { SectionHeader, ToggleRow } from "./leave-config-controls";
import { ApiError } from "@/lib/api/api-client";
import { approvalWindowValidationError, configuredApprovalWindowMode, type ApprovalWindowSettings } from "@/lib/api/approval-window";

interface LeaveConfigPageProps {
  projectId: string;
  projectName?: string;
  accountCode: string;
  projectCode: string;
}

type ViewState =
  | { mode: "list" }
  | { mode: "policy"; policyIndex: number }
  | { mode: "type"; policyIndex: number; typeIndex: number };

const MOCK_DESIGNATIONS: Designation[] = [
  { id: "mock_isp_executive", name: "ISP Executive", roleId: "mock_role" },
  { id: "mock_team_lead", name: "Team Lead", roleId: "mock_role" },
  { id: "mock_area_manager", name: "Area Manager", roleId: "mock_role" },
];

const LEAVE_YEARS: LeaveYear[] = ["Calendar", "Financial"];
const ENTITLEMENT_TYPES: LeaveEntitlementType[] = ["Annual", "Monthly"];
const CREDIT_RULES: LeaveCreditRuleType[] = [
  "LeaveYearStart",
  "AttendanceCycleStart",
  "FixedDateOfMonth",
];
const HOLIDAY_TYPES: LeaveHolidayType[] = ["National", "Regional", "Optional"];
const AUTO_ACTIONS: LeaveAutoAction[] = ["None", "AutoApprove", "AutoReject"];
const HEX_COLOUR_PATTERN = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const SPECIAL_TEMPLATES: LeaveSpecialTemplate[] = ["Maternity", "Paternity", "CompOff"];
const DEFAULT_COMP_OFF_ATTENDANCE_TYPES = [
  "National / Compliance Holiday",
  "Festival / Optional Holiday",
  "Weekly Off",
];
const CHILD_LIMIT_LABELS: Record<string, string> = {
  FirstOrSecondChild: "1st or 2nd child",
  ThirdOrMoreChild: "3rd child or more",
};
const PARENTAL_CHILD_CATEGORIES = ["FirstOrSecondChild", "ThirdOrMoreChild"] as const;

type HolidayTableRow = LeaveHoliday & { groupValue: string };
type AddLeaveTypeMode = "Custom" | LeaveSpecialTemplate;
type GenderUdfState =
  | { status: "ready"; options: string[] }
  | { status: "missing" }
  | { status: "load-error"; message: string };

export function isLeaveConfigDirty(config: LeaveConfigDocument, saved: LeaveConfigDocument): boolean {
  return JSON.stringify(config.policies) !== JSON.stringify(saved.policies);
}

function cloneConfig(config: LeaveConfigDocument): LeaveConfigDocument {
  return JSON.parse(JSON.stringify(config)) as LeaveConfigDocument;
}

function normalizeHexColourInput(value: string): string {
  const prefixed = value.trim().startsWith("#") ? value.trim() : `#${value.trim()}`;
  return prefixed.slice(0, 7).toUpperCase();
}

function colourForPicker(value: string): string {
  const colour = normalizeHexColourInput(value);
  const shortMatch = /^#([0-9A-F])([0-9A-F])([0-9A-F])$/.exec(colour);
  if (shortMatch) {
    return `#${shortMatch[1]}${shortMatch[1]}${shortMatch[2]}${shortMatch[2]}${shortMatch[3]}${shortMatch[3]}`;
  }
  return /^#[0-9A-F]{6}$/.test(colour) ? colour : "#2196F3";
}

function getLeaveTypeMode(leaveType: LeaveTypeConfig): LeaveTypeMode {
  return leaveType.leaveTypeMode ?? "Periodic";
}

function leaveTypeModeLabel(mode: LeaveTypeMode): string {
  switch (mode) {
    case "Maternity":
      return "Maternity";
    case "Paternity":
      return "Paternity";
    case "CompOff":
      return "Compensatory Off";
    default:
      return "Periodic";
  }
}

function isParentalLeaveMode(mode: LeaveTypeMode): boolean {
  return mode === "Maternity" || mode === "Paternity";
}

function genderStateFromUserSchema(fields: UdfSchemaField[]): GenderUdfState {
  const genderField = fields.find((field) => field.fieldKey === "gender");
  if (!genderField || !["SELECT", "DROPDOWN"].includes(genderField.type)) return { status: "missing" };
  const config = genderField.config;
  if (!config || typeof config !== "object" || Array.isArray(config)) return { status: "missing" };
  const rawConfig = config as Record<string, unknown>;
  if (rawConfig.multiple === true) return { status: "missing" };
  const options = Array.isArray(rawConfig.options)
    ? rawConfig.options.map((option) => String(option)).filter(Boolean)
    : [];
  return options.length ? { status: "ready", options } : { status: "missing" };
}

function genderSetupMessage(state: GenderUdfState): string {
  if (state.status === "load-error") return state.message;
  return "Please configure the gender field in User UDF Config to proceed.";
}

async function loadGenderUdfState(projectId: string): Promise<GenderUdfState> {
  const userFormConfig = await projectUsersService.getFormFieldsConfig(projectId);
  if (userFormConfig) {
    return genderStateFromUserSchema(userFormConfig.udfFields);
  }

  const schema = await udfConfigService.getSchema({
    projectId,
    entityType: udfConfigService.entityTypeForScope("user"),
  });
  return genderStateFromUserSchema(schema?.fields ?? []);
}

function withDefaultApprover(leaveType: LeaveTypeConfig, approverRole: string | undefined): LeaveTypeConfig {
  if (!approverRole) return leaveType;

  return {
    ...leaveType,
    approvalWorkflow: {
      ...leaveType.approvalWorkflow,
      levels: leaveType.approvalWorkflow.levels.map((level, index) =>
        index === 0 ? { ...level, approverRole } : level,
      ),
    },
  };
}

function defaultPolicy(designations: Designation[]): LeavePolicy {
  return {
    name: "New Leave Policy",
    maximumResubmissionAttempts: 0,
    applicableDesignations: [],
    visibility: {
      showLeaveBalance: true,
      showTransactionHistory: true,
      showHolidayCalendar: true,
    },
    holidays: [],
    groupWiseHolidaysEnabled: false,
    holidayGroups: [],
    leaveTypes: [
      withDefaultApprover(
        leaveConfigService.createCustomLeaveType({
          name: "Casual Leave",
          shortCode: "CL",
          totalLeavesPerYear: 12,
          entitlementType: "Monthly",
        }),
        designations[0]?.id,
      ),
    ],
  };
}

function defaultHoliday(): LeaveHoliday {
  return {
    date: new Date().toISOString().slice(0, 10),
    name: "",
    type: "National",
  };
}

function defaultGroupValue(field?: HolidayGroupingField): string {
  return field?.options?.[0] ?? "";
}

function flattenHolidayGroups(policy: LeavePolicy): HolidayTableRow[] {
  return (policy.holidayGroups ?? []).flatMap((group) =>
    group.holidays.map((holiday) => ({
      ...holiday,
      groupValue: group.fieldValue,
    })),
  );
}

function buildHolidayGroups(rows: HolidayTableRow[]): LeavePolicy["holidayGroups"] {
  const groupMap = new Map<string, LeaveHoliday[]>();
  rows.forEach(({ groupValue, ...holiday }) => {
    const key = groupValue.trim();
    const holidays = groupMap.get(key) ?? [];
    holidays.push(holiday);
    groupMap.set(key, holidays);
  });
  return Array.from(groupMap, ([fieldValue, holidays]) => ({ fieldValue, holidays }));
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function localDateInputValue(date = new Date()): string {
  const timezoneOffsetMs = date.getTimezoneOffset() * 60 * 1000;
  return new Date(date.getTime() - timezoneOffsetMs).toISOString().slice(0, 10);
}

function validateConfig(config: LeaveConfigDocument): string[] {
  const errors: string[] = [];
  const designationOwner = new Map<string, string>();

  if (!config.policies.length) {
    errors.push("Add at least one leave policy.");
  }

  config.policies.forEach((policy, policyIndex) => {
    const policyLabel = policy.name.trim() || `Policy ${policyIndex + 1}`;
    if (!policy.name.trim()) errors.push(`${policyLabel}: policy name is required.`);
    const retryError = resubmissionAttemptsError(policy.resubmissionAttemptsInput ?? policy.maximumResubmissionAttempts ?? 0);
    if (retryError) errors.push(`${policyLabel}: ${retryError}`);
    if (!policy.applicableDesignations.length) {
      errors.push(`${policyLabel}: select at least one designation.`);
    }
    policy.applicableDesignations.forEach((designationId) => {
      const owner = designationOwner.get(designationId);
      if (owner) {
        errors.push(`A designation is assigned to both ${owner} and ${policyLabel}.`);
      } else {
        designationOwner.set(designationId, policyLabel);
      }
    });
    if (!policy.leaveTypes.length) {
      errors.push(`${policyLabel}: add at least one leave type.`);
    }

    const shortCodes = new Set<string>();
    policy.leaveTypes.forEach((leaveType) => {
      const typeLabel = `${policyLabel} / ${leaveType.name || "Leave type"}`;
      const workflow = leaveType.approvalWorkflow;
      const monthlyApproval = configuredApprovalWindowMode(workflow.approvalWindowDraft, workflow.approvalWindow ?? policy.approvalWindow) === "Monthly";
      const approvalWindowError = approvalWindowValidationError(workflow.approvalWindowDraft);
      if (approvalWindowError) errors.push(`${typeLabel}: ${approvalWindowError}`);
      if (!leaveType.name.trim()) errors.push(`${typeLabel}: name is required.`);
      if (!/^[A-Z][A-Z0-9_]{0,9}$/.test(leaveType.shortCode)) {
        errors.push(`${typeLabel}: short code must be uppercase, start with a letter, and be 1-10 characters.`);
      }
      if (!HEX_COLOUR_PATTERN.test(leaveType.colour)) {
        errors.push(`${typeLabel}: color must be a valid hex code like #2196F3 or #39F.`);
      }
      if (shortCodes.has(leaveType.shortCode)) {
        errors.push(`${policyLabel}: ${leaveType.shortCode} is used by more than one leave type.`);
      }
      shortCodes.add(leaveType.shortCode);
      const autoRules = leaveType.autoApprovalRules;
      if (autoRules) {
        if (!Number.isInteger(autoRules.monthlyThresholdDays) || autoRules.monthlyThresholdDays < 0 || autoRules.monthlyThresholdDays > 31) {
          errors.push(`${typeLabel}: monthly auto-approval threshold must be a whole number from 0 to 31.`);
        }
        if (!policy.monthlyAutoApproval && autoRules.enabled
          && !hasLeaveAutoApprovalFallback(leaveType, policy.approvalWindow)) {
          errors.push(`${typeLabel}: auto-approval requires Approval Required and at least one approval level.`);
        }
      }
      if (leaveType._id && policy.monthlyAutoApproval?.enabledLeaveTypeIds.includes(leaveType._id)
        && !hasLeaveAutoApprovalFallback(leaveType, policy.approvalWindow)) {
        errors.push(`${typeLabel}: disable this type in Monthly Auto-Approval before removing its approval workflow.`);
      }
      if (leaveType.approvalWorkflow.isApprovalRequired) {
        for (const message of validateRejectionReasons(leaveType.approvalWorkflow.rejectionReasons)) {
          errors.push(`${typeLabel}: ${message}`);
        }
      }
      if (leaveType.totalLeavesPerYear < 0 || leaveType.totalLeavesPerYear > 365) {
        errors.push(`${typeLabel}: total leaves must be between 0 and 365.`);
      }
      if (
        (getLeaveTypeMode(leaveType) === "Maternity" || getLeaveTypeMode(leaveType) === "Paternity") &&
        leaveType.entitlementType !== "OneTime"
      ) {
        errors.push(`${typeLabel}: entitlement type must be OneTime.`);
      }
      if (
        getLeaveTypeMode(leaveType) !== "Maternity" &&
        getLeaveTypeMode(leaveType) !== "Paternity" &&
        leaveType.entitlementType === "OneTime"
      ) {
        errors.push(`${typeLabel}: OneTime entitlement is only available for ML/PTL.`);
      }
      if (!dayInRange(leaveType.attendanceCycle.startDay) || !dayInRange(leaveType.attendanceCycle.endDay)) {
        errors.push(`${typeLabel}: attendance cycle days must be between 1 and 31.`);
      }
      if (leaveType.creditRule.type === "FixedDateOfMonth" && !dayInRange(leaveType.creditRule.fixedDate)) {
        errors.push(`${typeLabel}: fixed credit date must be between 1 and 31.`);
      }
      if (leaveType.approvalWorkflow.levels.length > 10) {
        errors.push(`${typeLabel}: approval workflow can have at most 10 levels.`);
      }
      if (monthlyApproval && leaveType.approvalWorkflow.isApprovalRequired) {
        const approvers = leaveType.approvalWorkflow.monthlyApprovalHierarchy
          ?? leaveType.approvalWorkflow.levels.map((level) => level.approverRole);
        if (!approvers.length || approvers.some((id) => !id.trim())) {
          errors.push(`${typeLabel}: select a designation for each monthly level, with at least one level.`);
        }
      }
      leaveType.approvalWorkflow.levels.forEach((level, index) => {
        if (level.takeOverFromPreviousLevel !== true) return;
        if (index === 0) {
          errors.push(`${typeLabel}: approval level 1 can't take over: it has no previous level.`);
        } else if (leaveType.approvalWorkflow.levels[index - 1].autoAction !== "None") {
          errors.push(`${typeLabel}: approval level ${index + 1} can take over only when level ${index} is set to No auto action.`);
        }
      });
      if (getLeaveTypeMode(leaveType) === "Maternity") {
        const childLimits = leaveType.maternityRules?.childLimits ?? [];
        if (!childLimits.some((limit) => limit.category === "FirstOrSecondChild" && limit.maxDays >= 0)) {
          errors.push(`${typeLabel}: add a max day limit for 1st or 2nd child.`);
        }
        if (!childLimits.some((limit) => limit.category === "ThirdOrMoreChild" && limit.maxDays >= 0)) {
          errors.push(`${typeLabel}: add a max day limit for 3rd child or more.`);
        }
      }
      if (getLeaveTypeMode(leaveType) === "Paternity") {
        const childLimits = leaveType.paternityRules?.childLimits ?? [];
        if (!childLimits.some((limit) => limit.category === "FirstOrSecondChild" && limit.maxDays >= 0)) {
          errors.push(`${typeLabel}: add a max day limit for 1st or 2nd child.`);
        }
        if (!childLimits.some((limit) => limit.category === "ThirdOrMoreChild" && limit.maxDays >= 0)) {
          errors.push(`${typeLabel}: add a max day limit for 3rd child or more.`);
        }
      }
      if (getLeaveTypeMode(leaveType) === "Maternity" || getLeaveTypeMode(leaveType) === "Paternity") {
        if (!leaveType.genderEligibility?.eligibleValues?.length) {
          errors.push(`${typeLabel}: select at least one eligible gender value.`);
        }
      }
      if (getLeaveTypeMode(leaveType) === "CompOff") {
        if (!leaveType.compOffRules?.sourceAttendanceTypes?.length) {
          errors.push(`${typeLabel}: select at least one comp off source attendance type.`);
        }
        if ((leaveType.compOffRules?.lookbackDays ?? 0) < 0) {
          errors.push(`${typeLabel}: comp off lookback days must be 0 or more.`);
        }
      }
      if (
        leaveType.applicationRules.applicationClosingDate.isEnabled &&
        !dayInRange(leaveType.applicationRules.applicationClosingDate.day)
      ) {
        errors.push(`${typeLabel}: application closing day must be between 1 and 31.`);
      }
      if (
        leaveType.applicationRules.managerApprovalClosingDate.isEnabled &&
        !dayInRange(leaveType.applicationRules.managerApprovalClosingDate.day)
      ) {
        errors.push(`${typeLabel}: manager closing day must be between 1 and 31.`);
      }
    });

    policy.holidays.forEach((holiday, holidayIndex) => {
      if (!holiday.date || !holiday.name.trim() || !holiday.type) {
        errors.push(`${policyLabel}: holiday ${holidayIndex + 1} needs date, name, and type.`);
      }
    });

    if (policy.groupWiseHolidaysEnabled) {
      if (!policy.holidayGroupFieldKey) {
        errors.push(`${policyLabel}: select a holiday grouping field.`);
      }
      flattenHolidayGroups(policy).forEach((holiday, holidayIndex) => {
        if (!holiday.groupValue.trim() || !holiday.date || !holiday.name.trim() || !holiday.type) {
          errors.push(`${policyLabel}: grouped holiday ${holidayIndex + 1} needs group, date, name, and type.`);
        }
      });
    }
  });

  return Array.from(new Set(errors));
}

function dayInRange(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 31;
}

function designationName(designations: Designation[], id: string): string {
  return designations.find((designation) => designation.id === id)?.name ?? id;
}

function creditRuleLabel(rule: LeaveCreditRuleType): string {
  switch (rule) {
    case "LeaveYearStart":
      return "Leave year start";
    case "AttendanceCycleStart":
      return "Attendance cycle start";
    case "FixedDateOfMonth":
      return "Fixed date of month";
  }
}

function autoActionLabel(action: LeaveAutoAction): string {
  switch (action) {
    case "AutoApprove":
      return "Auto approve";
    case "AutoReject":
      return "Auto reject";
    default:
      return "No auto action";
  }
}

export function LeaveConfigPage({
  projectId,
  projectName,
  accountCode,
  projectCode,
}: LeaveConfigPageProps) {
  const base = projectAdminBase(accountCode, projectCode);
  const [config, setConfig] = useState<LeaveConfigDocument | null>(null);
  const [savedConfig, setSavedConfig] = useState<LeaveConfigDocument | null>(null);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [genderUdfState, setGenderUdfState] = useState<GenderUdfState>({ status: "missing" });
  const [holidayGroupingFields, setHolidayGroupingFields] = useState<HolidayGroupingField[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [uploadSummary, setUploadSummary] = useState<HolidayUploadSummary | null>(null);
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const [lastHolidayAudit, setLastHolidayAudit] = useState<{
    auditId?: string;
    hasErrorLog?: boolean;
  }>({});
  const [view, setView] = useState<ViewState>({ mode: "list" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activating, setActivating] = useState(false);
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [deletePolicyIndex, setDeletePolicyIndex] = useState<number | null>(null);
  const [reconcilePolicyIndex, setReconcilePolicyIndex] = useState<number | null>(null);
  const [reconcileDate, setReconcileDate] = useState(localDateInputValue);
  const [reconciling, setReconciling] = useState(false);
  const [addTypePolicyIndex, setAddTypePolicyIndex] = useState<number | null>(null);
  const [addTypeMode, setAddTypeMode] = useState<AddLeaveTypeMode>("Custom");
  const [eligibleGenderValues, setEligibleGenderValues] = useState<string[]>([]);
  const [addingType, setAddingType] = useState(false);
  const [loadingGenderUdf, setLoadingGenderUdf] = useState(false);
  const reconcileDateInputRef = useRef<HTMLInputElement | null>(null);

  const dirty = useMemo(() => {
    if (!config || !savedConfig) return false;
    return isLeaveConfigDirty(config, savedConfig);
  }, [config, savedConfig]);

  const applyResponse = useCallback((nextConfig: LeaveConfigDocument, nextWarnings: string[]) => {
    setConfig(cloneConfig(nextConfig));
    setSavedConfig(cloneConfig(nextConfig));
    setWarnings(nextWarnings);
    setValidationErrors([]);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [featureConfig, designationList, leaveResponse] = await Promise.all([
        featureConfigService.getRawByProject(projectId),
        designationService.listByProject(projectId).catch((err) => {
          if (process.env.NEXT_PUBLIC_USE_MOCK_API === "true") return MOCK_DESIGNATIONS;
          throw err;
        }),
        leaveConfigService.initialize(projectId),
      ]);
      setDesignations(designationList);
      leaveConfigService
        .listHolidayGroupingFields(projectId)
        .then(setHolidayGroupingFields)
        .catch(() => setHolidayGroupingFields([]));
      loadGenderUdfState(projectId)
        .then(setGenderUdfState)
        .catch((err) => {
          setGenderUdfState(
            process.env.NEXT_PUBLIC_USE_MOCK_API === "true"
              ? { status: "ready", options: ["Female", "Male", "Other"] }
              : {
                  status: "load-error",
                  message: formatApiError(err, "Could not load User UDF gender options."),
                },
          );
        });
      setIsActive(
        Boolean(featureConfig.modules.find((module) => module.key === "leave")?.isActive),
      );
      applyResponse(leaveResponse.config, leaveResponse.warnings);
    } catch (err) {
      setError(formatApiError(err, "Failed to load leave configuration"));
    } finally {
      setLoading(false);
    }
  }, [applyResponse, projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const updateConfig = useCallback((updater: (current: LeaveConfigDocument) => LeaveConfigDocument) => {
    setConfig((current) => (current ? updater(cloneConfig(current)) : current));
    setValidationErrors([]);
  }, []);

  async function saveDraft(options: { silent?: boolean } = {}): Promise<LeaveConfigDocument | null> {
    if (!config) return null;
    const errors = validateConfig(config);
    if (errors.length) {
      setValidationErrors(errors);
      if (!options.silent) setToast({ type: "error", message: "Please fix the highlighted issues." });
      return null;
    }

    setSaving(true);
    try {
      const response = await leaveConfigService.save(projectId, config.policies);
      applyResponse(response.config, response.warnings);
      if (!options.silent) setToast({ type: "success", message: "Leave configuration saved." });
      return response.config;
    } catch (err) {
      setToast({ type: "error", message: formatApiError(err, "Failed to save leave configuration") });
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function handleActivate(nextActive: boolean) {
    setActivating(true);
    try {
      if (nextActive && dirty) {
        const saved = await saveDraft({ silent: true });
        if (!saved) return;
      }
      if (nextActive) {
        await leaveConfigService.activate(projectId);
      } else {
        await leaveConfigService.deactivate(projectId);
      }
      setIsActive(nextActive);
      setToast({
        type: "success",
        message: nextActive ? "Leave module activated." : "Leave module deactivated.",
      });
    } catch (err) {
      setToast({
        type: "error",
        message: formatApiError(
          err,
          nextActive
            ? "Leave could not be activated. Complete the setup requirements first."
            : "Leave could not be deactivated.",
        ),
      });
    } finally {
      setActivating(false);
    }
  }

  async function handleClonePolicy(index: number) {
    if (!config) return;
    const policy = config.policies[index];
    if (!policy) return;
    if (dirty) {
      const saved = await saveDraft({ silent: true });
      if (!saved) return;
      const savedPolicy = saved.policies[index];
      if (!savedPolicy?._id) return;
      await clonePolicyById(savedPolicy._id);
      return;
    }
    if (!policy._id) {
      updateConfig((current) => ({
        ...current,
        policies: [
          ...current.policies,
          {
            ...cloneConfig({ projectId, policies: [policy] }).policies[0],
            _id: undefined,
            name: `${policy.name} (Copy)`,
            applicableDesignations: [],
          },
        ],
      }));
      return;
    }
    await clonePolicyById(policy._id);
  }

  async function clonePolicyById(policyId: string) {
    setSaving(true);
    try {
      const response = await leaveConfigService.clonePolicy(projectId, policyId);
      applyResponse(response.config, response.warnings);
      setView({ mode: "list" });
      setToast({ type: "success", message: "Leave policy cloned." });
    } catch (err) {
      setToast({ type: "error", message: formatApiError(err, "Failed to clone leave policy") });
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeletePolicy() {
    if (!config || deletePolicyIndex === null) return;
    const policy = config.policies[deletePolicyIndex];
    setDeletePolicyIndex(null);
    if (!policy) return;
    if (!policy._id || dirty) {
      if (config.policies.length <= 1) {
        setToast({ type: "error", message: "Need at least one policy." });
        return;
      }
      updateConfig((current) => ({
        ...current,
        policies: current.policies.filter((_, index) => index !== deletePolicyIndex),
      }));
      setView({ mode: "list" });
      return;
    }

    setSaving(true);
    try {
      const response = await leaveConfigService.deletePolicy(projectId, policy._id);
      applyResponse(response.config, response.warnings);
      setView({ mode: "list" });
      setToast({ type: "success", message: "Leave policy deleted." });
    } catch (err) {
      setToast({ type: "error", message: formatApiError(err, "Failed to delete leave policy") });
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadHolidays(policyIndex: number, file: File) {
    if (!config) return;
    let workingConfig = config;
    if (dirty || !config.policies[policyIndex]?._id) {
      const saved = await saveDraft({ silent: true });
      if (!saved) return;
      workingConfig = saved;
    }
    const policy = workingConfig.policies[policyIndex];
    if (!policy?._id) return;

    setSaving(true);
    try {
      const response = await leaveConfigService.uploadHolidays(projectId, policy._id, file);
      applyResponse(response.config, response.warnings);
      setUploadSummary(response.uploadSummary ?? null);
      setLastHolidayAudit({
        auditId: response.auditId,
        hasErrorLog: response.hasErrorLog,
      });
      setHistoryRefresh((n) => n + 1);
      setToast({ type: "success", message: "Holiday file uploaded." });
    } catch (err) {
      setToast({ type: "error", message: formatApiError(err, "Holiday upload failed") });
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadHolidayTemplate(policyIndex: number) {
    if (!config) return;
    let workingConfig = config;
    if (dirty || !config.policies[policyIndex]?._id) {
      const saved = await saveDraft({ silent: true });
      if (!saved) return;
      workingConfig = saved;
    }
    const policy = workingConfig.policies[policyIndex];
    if (!policy?._id) return;

    setSaving(true);
    try {
      const blob = await leaveConfigService.downloadHolidayTemplate(projectId, policy._id);
      const filename = `${(policy.name || "leave-policy").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-holiday-template.xlsx`;
      downloadBlob(blob, filename);
      setToast({ type: "success", message: "Holiday template downloaded." });
    } catch (err) {
      setToast({ type: "error", message: formatApiError(err, "Template download failed") });
    } finally {
      setSaving(false);
    }
  }

  function openReconcileDialog(policyIndex: number) {
    setReconcilePolicyIndex(policyIndex);
    setReconcileDate(localDateInputValue());
  }

  function applyPolicyAutoApproval(nextConfig: LeaveConfigDocument, policyId: string) {
    const settings = nextConfig.policies.find((policy) => policy._id === policyId)?.monthlyAutoApproval;
    if (!settings) return;
    // These operations save one section. Keep any unrelated form edits.
    const merge = (current: LeaveConfigDocument | null) => current?.projectId === nextConfig.projectId
      ? {
          ...current,
          policies: current.policies.map((policy) =>
            policy._id === policyId ? { ...policy, monthlyAutoApproval: settings } : policy),
        }
      : current;
    setConfig(merge);
    setSavedConfig(merge);
    setValidationErrors([]);
  }

  async function handleSavePolicyAutoApproval(settings: LeavePolicyAutoApprovalInput) {
    if (view.mode !== "policy" || saving || activating) return;
    const policyId = config?.policies[view.policyIndex]?._id;
    if (!policyId) return;
    setSaving(true);
    try {
      const response = await leaveConfigService.savePolicyAutoApproval(projectId, policyId, settings);
      applyPolicyAutoApproval(response.config, policyId);
      setToast({ type: "success", message: "Monthly auto-approval settings saved." });
    } catch (error) {
      setToast({ type: "error", message: formatApiError(error, "Failed to save monthly auto-approval settings") });
    } finally {
      setSaving(false);
    }
  }

  async function handleBypassAction(action: "upload" | "template" | "remove", value?: File | string) {
    if (view.mode !== "policy" || saving || activating) return;
    const policyId = config?.policies[view.policyIndex]?._id;
    if (!policyId) return;
    setSaving(true);
    try {
      if (action === "template") {
        const blob = await leaveConfigService.downloadBypassTemplate(projectId, policyId);
        downloadBlob(blob, "leave-bypass-dates-template.xlsx");
      } else if (action === "upload" && value instanceof File) {
        const response = await leaveConfigService.uploadBypassDates(projectId, policyId, undefined, value);
        applyPolicyAutoApproval(response.config, policyId);
        setToast({ type: "success", message: `${response.uploadSummary?.added ?? 0} bypass dates added; ${response.uploadSummary?.skipped ?? 0} duplicates skipped.` });
      } else if (action === "remove" && typeof value === "string") {
        const response = await leaveConfigService.removeBypassDate(projectId, policyId, undefined, value);
        applyPolicyAutoApproval(response.config, policyId);
        setToast({ type: "success", message: "Bypass date removed." });
      }
    } catch (error) {
      const invalidRows = error instanceof ApiError ? error.details?.invalidRows : undefined;
      const detail = Array.isArray(invalidRows) ? invalidRows.slice(0, 10).map((row) => `Row ${row.row}: ${(row.errors ?? []).join(", ")}`).join("; ") : "";
      setToast({ type: "error", message: `${formatApiError(error, "Bypass-date operation failed")}${detail ? ` ${detail}` : ""}` });
    } finally {
      setSaving(false);
    }
  }

  async function confirmReconcileCredits() {
    if (!config || reconcilePolicyIndex === null) return;
    const policy = config.policies[reconcilePolicyIndex];
    if (!policy?._id) {
      setToast({ type: "error", message: "Save this leave policy before reconciling credits." });
      return;
    }

    setReconciling(true);
    try {
      const result = await leaveConfigService.reconcileCredits({
        projectId,
        policyId: policy._id,
        date: reconcileDate || undefined,
      });
      setReconcilePolicyIndex(null);
      setToast({
        type: "success",
        message: `Leave credit reconciliation completed. Posted: ${result.posted}, Existing: ${result.existing}, Skipped: ${result.skipped}, Failed: ${result.failed}.`,
      });
    } catch (err) {
      setToast({ type: "error", message: formatApiError(err, "Leave credit reconciliation failed") });
    } finally {
      setReconciling(false);
    }
  }

  async function refreshGenderUdfState(): Promise<GenderUdfState> {
    setLoadingGenderUdf(true);
    try {
      const nextState = await loadGenderUdfState(projectId);
      setGenderUdfState(nextState);
      return nextState;
    } catch (err) {
      const nextState: GenderUdfState =
        process.env.NEXT_PUBLIC_USE_MOCK_API === "true"
          ? { status: "ready", options: ["Female", "Male", "Other"] }
          : {
              status: "load-error",
              message: formatApiError(err, "Could not load User UDF gender options."),
            };
      setGenderUdfState(nextState);
      return nextState;
    } finally {
      setLoadingGenderUdf(false);
    }
  }

  function openAddTypeDialog(policyIndex: number) {
    const genderOptions = genderUdfState.status === "ready" ? genderUdfState.options : [];
    setAddTypePolicyIndex(policyIndex);
    setAddTypeMode("Custom");
    setEligibleGenderValues(genderOptions.length ? [genderOptions[0]] : []);
    void refreshGenderUdfState().then((nextState) => {
      if (nextState.status === "ready") {
        setEligibleGenderValues((current) => current.length ? current : [nextState.options[0]]);
      }
    });
  }

  function closeAddTypeDialog(force = false) {
    if (addingType && !force) return;
    setAddTypePolicyIndex(null);
    setAddTypeMode("Custom");
    setEligibleGenderValues([]);
  }

  function selectedEligibleGenderValues(): string[] {
    return genderUdfState.status === "ready" ? eligibleGenderValues : [];
  }

  async function confirmAddLeaveType() {
    if (!config || addTypePolicyIndex === null) return;
    const policy = config.policies[addTypePolicyIndex];
    if (!policy) return;

    if (addTypeMode === "Custom") {
      const typeIndex = policy.leaveTypes.length;
      updateConfig((current) => ({
        ...current,
        policies: current.policies.map((item, index) =>
          index === addTypePolicyIndex
            ? {
                ...item,
                leaveTypes: [
                  ...item.leaveTypes,
                  withDefaultApprover(
                    leaveConfigService.createCustomLeaveType({
                      name: "Custom Leave",
                      shortCode: `L${item.leaveTypes.length + 1}`,
                      totalLeavesPerYear: 0,
                      entitlementType: "Annual",
                    }),
                    designations[0]?.id,
                  ),
                ],
              }
            : item,
        ),
      }));
      setView({ mode: "type", policyIndex: addTypePolicyIndex, typeIndex });
      closeAddTypeDialog();
      return;
    }

    const selectedGenders = selectedEligibleGenderValues();
    if ((addTypeMode === "Maternity" || addTypeMode === "Paternity") && genderUdfState.status !== "ready") {
      setToast({ type: "error", message: genderSetupMessage(genderUdfState) });
      return;
    }
    if ((addTypeMode === "Maternity" || addTypeMode === "Paternity") && selectedGenders.length === 0) {
      setToast({ type: "error", message: "Select at least one eligible gender value." });
      return;
    }

    setAddingType(true);
    try {
      let workingConfig = config;
      if (dirty || !policy._id) {
        const saved = await saveDraft({ silent: true });
        if (!saved) return;
        workingConfig = saved;
      }

      const savedPolicy = workingConfig.policies[addTypePolicyIndex];
      if (!savedPolicy?._id) {
        setToast({ type: "error", message: "Save this leave policy before adding a special leave type." });
        return;
      }

      const beforeIds = new Set(savedPolicy.leaveTypes.map((leaveType) => leaveType._id).filter(Boolean));
      const response = await leaveConfigService.addSpecialLeaveTypeTemplate(
        projectId,
        savedPolicy._id,
        {
          template: addTypeMode,
          eligibleGenderValues: addTypeMode === "CompOff" ? undefined : selectedGenders,
        },
      );
      applyResponse(response.config, response.warnings);
      const nextPolicy = response.config.policies[addTypePolicyIndex];
      const newTypeIndex = nextPolicy?.leaveTypes.findIndex(
        (leaveType) => leaveType._id && !beforeIds.has(leaveType._id),
      );
      setView({
        mode: "type",
        policyIndex: addTypePolicyIndex,
        typeIndex: newTypeIndex !== undefined && newTypeIndex >= 0
          ? newTypeIndex
          : Math.max(0, (nextPolicy?.leaveTypes.length ?? 1) - 1),
      });
      setToast({ type: "success", message: `${leaveTypeModeLabel(addTypeMode)} leave type added.` });
      closeAddTypeDialog(true);
    } catch (err) {
      setToast({ type: "error", message: formatApiError(err, "Failed to add special leave type") });
    } finally {
      setAddingType(false);
    }
  }

  if (loading) {
    return (
      <div className="leave-config-page">
        <div className="edit-skeleton">
          {[1, 2, 3].map((item) => (
            <div className="skeleton-section" key={item} />
          ))}
        </div>
      </div>
    );
  }

  if (error || !config) {
    return (
      <div className="leave-config-page">
        <div className="leave-topbar">
          <Link href={`${base}/modules`} className="leave-back-link">
            <ArrowLeft size={16} /> Back to Modules
          </Link>
        </div>
        <div className="leave-error-panel">{error ?? "Leave configuration not found."}</div>
      </div>
    );
  }

  const currentPolicy =
    view.mode === "policy" || view.mode === "type"
      ? config.policies[view.policyIndex]
      : null;
  const currentType =
    view.mode === "type" && currentPolicy
      ? currentPolicy.leaveTypes[view.typeIndex]
      : null;
  const reconcilePolicy =
    reconcilePolicyIndex !== null ? config.policies[reconcilePolicyIndex] : null;

  return (
    <div className="leave-config-page">
      <div className="leave-topbar">
        <Link href={`${base}/modules`} className="leave-back-link">
          <ArrowLeft size={16} /> Back to Modules
        </Link>
        <div className={`leave-status-pill ${isActive ? "active" : ""}`}>
          <span />
          {isActive ? "Active" : "Inactive"}
        </div>
      </div>

      <div className="leave-header">
        <div>
          <div className="leave-eyebrow">Leave Module</div>
          <h1>
            {view.mode === "list"
              ? "Leave Policies"
              : view.mode === "policy"
                ? currentPolicy?.name || "Leave Policy"
                : `${currentType?.name || "Leave Type"} Configuration`}
          </h1>
          <p>
            {view.mode === "list"
              ? `Configure leave policies for ${projectName || "this project"}.`
              : view.mode === "policy"
                ? "Configure policy basics, visibility, holidays, and leave types."
                : "Fine-tune entitlement, credit, application, attachment, and approval rules."}
          </p>
        </div>
        <div className="leave-header-actions">
          <Allow adminOnly>
            <button
              type="button"
              className="leave-secondary-btn"
              disabled={activating || saving}
              onClick={() => handleActivate(!isActive)}
            >
              <CheckCircle2 size={16} />
              {isActive ? "Deactivate" : "Activate Leave"}
            </button>
          </Allow>
          <button
            type="button"
            className="leave-primary-btn"
            disabled={!dirty || saving || activating}
            onClick={() => saveDraft()}
          >
            <Save size={16} />
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>

      <Breadcrumb view={view} config={config} onNavigate={setView} />

      {warnings.length > 0 && (
        <div className="leave-warning-banner">
          {warnings.map((warning) => (
            <div key={warning}>{warning}</div>
          ))}
        </div>
      )}

      {validationErrors.length > 0 && (
        <div className="leave-validation-panel">
          {validationErrors.map((validationError) => (
            <div key={validationError}>{validationError}</div>
          ))}
        </div>
      )}

      {uploadSummary && (
        <div className="leave-upload-summary">
          Uploaded holidays: {uploadSummary.added} added, {uploadSummary.skipped} skipped,{" "}
          {uploadSummary.invalid} invalid.
          <div style={{ marginTop: 8 }}>
            <UploadErrorLogButton
              projectId={projectId}
              auditId={lastHolidayAudit.auditId}
              hasErrorLog={lastHolidayAudit.hasErrorLog}
            />
          </div>
        </div>
      )}

      {view.mode === "list" && (
        <PolicyList
          config={config}
          designations={designations}
          onAdd={() => {
            updateConfig((current) => ({
              ...current,
              policies: [...current.policies, defaultPolicy(designations)],
            }));
            setView({ mode: "policy", policyIndex: config.policies.length });
          }}
          onEdit={(policyIndex) => setView({ mode: "policy", policyIndex })}
          onClone={handleClonePolicy}
          onDelete={setDeletePolicyIndex}
        />
      )}

      {view.mode === "policy" && currentPolicy && (
        <fieldset disabled={saving || activating} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <PolicyEditor
          policy={currentPolicy}
          policyIndex={view.policyIndex}
          designations={designations}
          holidayGroupingFields={holidayGroupingFields}
          policies={config.policies}
          onBack={() => setView({ mode: "list" })}
          onOpenType={(typeIndex) =>
            setView({ mode: "type", policyIndex: view.policyIndex, typeIndex })
          }
          onAddType={() => openAddTypeDialog(view.policyIndex)}
          onOpenReconcile={isActive ? () => openReconcileDialog(view.policyIndex) : undefined}
          onUpload={(file) => handleUploadHolidays(view.policyIndex, file)}
          onDownloadTemplate={() => handleDownloadHolidayTemplate(view.policyIndex)}
          autoApprovalEditor={
            <LeavePolicyAutoApprovalEditor
              key={`${projectId}:${currentPolicy._id ?? view.policyIndex}`}
              policy={savedConfig?.policies.find((policy) => policy._id && policy._id === currentPolicy._id)}
              busy={saving || activating}
              onSave={handleSavePolicyAutoApproval}
              onBypassAction={handleBypassAction}
            />
          }
          historyButton={
            <UploadAuditHistoryButton
              projectId={projectId}
              kinds={["holidays"]}
              refreshToken={historyRefresh}
            />
          }
          onChange={(nextPolicy) =>
            updateConfig((current) => ({
              ...current,
              policies: current.policies.map((policy, index) =>
                index === view.policyIndex ? nextPolicy : policy,
              ),
            }))
          }
        />
        </fieldset>
      )}

      {view.mode === "type" && currentPolicy && currentType && (
        <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <LeaveTypeEditor
          leaveType={currentType}
          policyApprovalWindow={currentPolicy.approvalWindow}
          approvalWindowPath={leaveConfigService.approvalWindowPath(projectId, currentPolicy._id, currentType._id)}
          isNewPolicy={!currentPolicy._id}
          policyLeaveTypes={currentPolicy.leaveTypes}
          typeIndex={view.typeIndex}
          designations={designations}
          genderUdfState={genderUdfState}
          showValidation={validationErrors.length > 0}
          onBack={() => setView({ mode: "policy", policyIndex: view.policyIndex })}
          onChange={(nextType) =>
            updateConfig((current) => ({
              ...current,
              policies: current.policies.map((policy, policyIndex) =>
                policyIndex === view.policyIndex
                  ? {
                      ...policy,
                      leaveTypes: policy.leaveTypes.map((leaveType, typeIndex) =>
                        typeIndex === view.typeIndex ? nextType : leaveType,
                      ),
                    }
                  : policy,
              ),
            }))
          }
        />
        </fieldset>
      )}

      {dirty && (
        <div className="leave-save-bar">
          <div>
            <span className="leave-unsaved-dot" />
            Unsaved changes
          </div>
          <div className="leave-save-bar-actions">
            <button
              type="button"
              className="leave-secondary-btn"
              disabled={saving}
              onClick={() => {
                if (savedConfig) {
                  setConfig(cloneConfig(savedConfig));
                }
                setValidationErrors([]);
              }}
            >
              Discard
            </button>
            <button
              type="button"
              className="leave-primary-btn"
              disabled={saving}
              onClick={() => saveDraft()}
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={deletePolicyIndex !== null}
        onClose={() => setDeletePolicyIndex(null)}
        onConfirm={confirmDeletePolicy}
        title="Delete Leave Policy"
        message="This removes the leave policy from the draft or backend configuration. This action cannot be undone after save."
        confirmLabel="Delete"
        variant="danger"
        isLoading={saving}
      />

      <Modal
        isOpen={addTypePolicyIndex !== null}
        onClose={() => closeAddTypeDialog()}
        title="Add Leave Type"
        size="md"
        showCloseButton={!addingType}
      >
        <div className="leave-setting-list">
          <div className="leave-choice-grid">
            {(["Custom", ...SPECIAL_TEMPLATES] as AddLeaveTypeMode[]).map((mode) => (
              <label className={`leave-choice-option ${addTypeMode === mode ? "selected" : ""}`} key={mode}>
                <input
                  type="radio"
                  name="add-leave-type-mode"
                  checked={addTypeMode === mode}
                  onChange={() => {
                    setAddTypeMode(mode);
                    if ((mode === "Maternity" || mode === "Paternity") && genderUdfState.status === "ready") {
                      setEligibleGenderValues((current) =>
                        current.length ? current : [genderUdfState.options[0]],
                      );
                    }
                  }}
                  disabled={addingType}
                />
                <span>{mode === "Custom" ? "Custom / Periodic" : leaveTypeModeLabel(mode)}</span>
              </label>
            ))}
          </div>

          {(addTypeMode === "Maternity" || addTypeMode === "Paternity") && (
            <div className="leave-setting-list">
              {loadingGenderUdf ? (
                <div className="leave-setup-note">Checking User UDF gender configuration...</div>
              ) : genderUdfState.status === "ready" ? (
                <div className="leave-field">
                  <span>Eligible Gender</span>
                  <div className="leave-check-grid">
                    {genderUdfState.options.map((option) => {
                      const checked = eligibleGenderValues.includes(option);
                      return (
                        <label className={`leave-check-option ${checked ? "selected" : ""}`} key={option}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setEligibleGenderValues((current) =>
                                checked
                                  ? current.filter((value) => value !== option)
                                  : [...current, option],
                              )
                            }
                            disabled={addingType}
                          />
                          <span>{option}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="leave-setup-note">{genderSetupMessage(genderUdfState)}</div>
              )}
            </div>
          )}
        </div>
        <ModalFooter>
          <Button type="button" variant="secondary" onClick={() => closeAddTypeDialog()} disabled={addingType}>
            Cancel
          </Button>
          <Button
            type="button"
            onClick={confirmAddLeaveType}
            disabled={
              addingType ||
              loadingGenderUdf ||
              ((addTypeMode === "Maternity" || addTypeMode === "Paternity") &&
                genderUdfState.status !== "ready")
            }
          >
            {addingType ? "Adding..." : "Add Leave Type"}
          </Button>
        </ModalFooter>
      </Modal>

      <Modal
        isOpen={reconcilePolicyIndex !== null}
        onClose={() => {
          if (!reconciling) setReconcilePolicyIndex(null);
        }}
        title="Reconcile Leave Credits"
        size="md"
        showCloseButton={!reconciling}
      >
        <div className="leave-setting-list">
          <p className="text-sm text-[var(--orca-text-3)]">
            Run leave credit reconciliation using the current leave policy configuration.
            This will apply only due credits and will not duplicate credits that were
            already posted.
          </p>
          {reconcilePolicy && (
            <label className="leave-field">
              <span>Policy</span>
              <input value={reconcilePolicy.name || "Leave Policy"} disabled />
            </label>
          )}
          <label className="leave-field">
            <span>Processing Date</span>
            <div className="leave-date-picker">
              <input
                ref={reconcileDateInputRef}
                type="date"
                value={reconcileDate}
                onChange={(event) => setReconcileDate(event.target.value)}
                disabled={reconciling}
              />
              <button
                type="button"
                className="leave-icon-btn"
                onClick={() => {
                  const input = reconcileDateInputRef.current;
                  if (!input) return;
                  input.showPicker?.();
                  input.focus();
                }}
                disabled={reconciling}
                aria-label="Open reconciliation date calendar"
              >
                <CalendarDays size={16} />
              </button>
            </div>
          </label>
        </div>
        <ModalFooter>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setReconcilePolicyIndex(null)}
            disabled={reconciling}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={confirmReconcileCredits}
            disabled={reconciling || !reconcilePolicy?._id || !reconcileDate}
          >
            {reconciling ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                Processing...
              </>
            ) : (
              "Run Reconciliation"
            )}
          </Button>
        </ModalFooter>
      </Modal>

      <If2Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

function Breadcrumb({
  view,
  config,
  onNavigate,
}: {
  view: ViewState;
  config: LeaveConfigDocument;
  onNavigate: (view: ViewState) => void;
}) {
  const policy =
    view.mode === "policy" || view.mode === "type"
      ? config.policies[view.policyIndex]
      : null;
  const leaveType =
    view.mode === "type" && policy ? policy.leaveTypes[view.typeIndex] : null;

  return (
    <div className="leave-breadcrumb">
      <button type="button" onClick={() => onNavigate({ mode: "list" })}>
        Leave
      </button>
      {policy && (
        <>
          <ChevronRight size={14} />
          <button
            type="button"
            onClick={() => onNavigate({ mode: "policy", policyIndex: view.mode === "list" ? 0 : view.policyIndex })}
          >
            {policy.name || "Policy"}
          </button>
        </>
      )}
      {leaveType && (
        <>
          <ChevronRight size={14} />
          <span>{leaveType.name || "Leave Type"}</span>
        </>
      )}
    </div>
  );
}

function PolicyList({
  config,
  designations,
  onAdd,
  onEdit,
  onClone,
  onDelete,
}: {
  config: LeaveConfigDocument;
  designations: Designation[];
  onAdd: () => void;
  onEdit: (policyIndex: number) => void;
  onClone: (policyIndex: number) => void;
  onDelete: (policyIndex: number) => void;
}) {
  return (
    <div className="leave-policy-list">
      {config.policies.map((policy, index) => {
        const activeTypes = policy.leaveTypes.length;
        const groupedHolidayCount = (policy.holidayGroups ?? []).reduce(
          (count, group) => count + group.holidays.length,
          0,
        );
        return (
          <article className="leave-policy-card" key={policy._id ?? index}>
            <button type="button" className="leave-policy-main" onClick={() => onEdit(index)}>
              <div className="leave-policy-index">{index + 1}</div>
              <div>
                <h2>{policy.name || `Policy ${index + 1}`}</h2>
                <p>
                  {policy.applicableDesignations.length
                    ? policy.applicableDesignations
                        .map((id) => designationName(designations, id))
                        .join(", ")
                    : "No designations assigned"}
                </p>
                <div className="leave-policy-meta">
                  <span>{activeTypes} leave types</span>
                  <span>{policy.holidays.length + groupedHolidayCount} holidays</span>
                </div>
              </div>
            </button>
            <div className="leave-policy-actions">
              <button type="button" className="leave-icon-btn" onClick={() => onClone(index)}>
                <Copy size={15} /> Clone
              </button>
              <button type="button" className="leave-icon-btn" onClick={() => onEdit(index)}>
                <Pencil size={15} /> Edit
              </button>
              <button type="button" className="leave-icon-btn danger" onClick={() => onDelete(index)}>
                <Trash2 size={15} />
              </button>
            </div>
          </article>
        );
      })}

      <button type="button" className="leave-add-policy" onClick={onAdd}>
        <Plus size={18} />
        Add New Leave Policy
      </button>
    </div>
  );
}

function PolicyEditor({
  policy,
  policyIndex,
  designations,
  holidayGroupingFields,
  policies,
  onBack,
  onOpenType,
  onAddType,
  onOpenReconcile,
  onChange,
  onUpload,
  onDownloadTemplate,
  autoApprovalEditor,
  historyButton,
}: {
  policy: LeavePolicy;
  policyIndex: number;
  designations: Designation[];
  holidayGroupingFields: HolidayGroupingField[];
  policies: LeavePolicy[];
  onBack: () => void;
  onOpenType: (typeIndex: number) => void;
  onAddType: () => void;
  onOpenReconcile?: () => void;
  onChange: (policy: LeavePolicy) => void;
  onUpload: (file: File) => void;
  onDownloadTemplate: () => void;
  autoApprovalEditor: ReactNode;
  historyButton?: ReactNode;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const groupWiseEnabled = Boolean(policy.groupWiseHolidaysEnabled);
  const selectedGroupingField = holidayGroupingFields.find(
    (field) => field.fieldKey === policy.holidayGroupFieldKey,
  );
  const groupedHolidayRows = useMemo(() => flattenHolidayGroups(policy), [policy]);

  const usedDesignations = useMemo(() => {
    const used = new Map<string, string>();
    policies.forEach((item, index) => {
      if (index === policyIndex) return;
      item.applicableDesignations.forEach((designationId) =>
        used.set(designationId, item.name || `Policy ${index + 1}`),
      );
    });
    return used;
  }, [policies, policyIndex]);

  function patch(patchValue: Partial<LeavePolicy>) {
    onChange({ ...policy, ...patchValue });
  }

  function toggleDesignation(designationId: string) {
    const exists = policy.applicableDesignations.includes(designationId);
    patch({
      applicableDesignations: exists
        ? policy.applicableDesignations.filter((id) => id !== designationId)
        : [...policy.applicableDesignations, designationId],
    });
  }

  function updateHoliday(index: number, patchValue: Partial<LeaveHoliday>) {
    patch({
      holidays: policy.holidays.map((holiday, holidayIndex) =>
        holidayIndex === index ? { ...holiday, ...patchValue } : holiday,
      ),
    });
  }

  function updateGroupedHoliday(index: number, patchValue: Partial<HolidayTableRow>) {
    const rows = groupedHolidayRows.map((holiday, holidayIndex) =>
      holidayIndex === index ? { ...holiday, ...patchValue } : holiday,
    );
    patch({ holidayGroups: buildHolidayGroups(rows) });
  }

  function removeGroupedHoliday(index: number) {
    patch({
      holidayGroups: buildHolidayGroups(
        groupedHolidayRows.filter((_, holidayIndex) => holidayIndex !== index),
      ),
    });
  }

  function addGroupedHoliday() {
    patch({
      holidayGroups: buildHolidayGroups([
        ...groupedHolidayRows,
        {
          ...defaultHoliday(),
          groupValue: defaultGroupValue(selectedGroupingField),
        },
      ]),
    });
  }

  function setGroupWiseHolidaysEnabled(checked: boolean) {
    patch({
      groupWiseHolidaysEnabled: checked,
      holidayGroupFieldKey: checked
        ? policy.holidayGroupFieldKey || holidayGroupingFields[0]?.fieldKey
        : undefined,
      holidayGroups: checked ? policy.holidayGroups ?? [] : [],
    });
  }

  function setHolidayGroupField(fieldKey: string) {
    patch({
      holidayGroupFieldKey: fieldKey || undefined,
      holidayGroups: [],
    });
  }

  return (
    <div className="leave-editor">
      <button type="button" className="leave-inline-back" onClick={onBack}>
        <ArrowLeft size={15} /> All Policies
      </button>

      {onOpenReconcile && (
        <section className="leave-section">
          <SectionHeader
            icon={<RefreshCw size={18} />}
            title="Credit Reconciliation"
            description="Manually process due leave credits for this policy."
            action={
              <button
                type="button"
                className="leave-primary-btn"
                onClick={onOpenReconcile}
                disabled={!policy._id}
                title={!policy._id ? "Save this policy before reconciling credits." : undefined}
              >
                <RefreshCw size={16} />
                Reconcile Leave Credits
              </button>
            }
          />
        </section>
      )}

      <CollapsibleSection
        icon={<Settings2 size={18} />}
        title="Basic Settings"
        description="Policy name and the designations that follow this policy."
        defaultOpen
      >
        <div className="leave-form-grid">
          <label className="leave-field wide">
            <span>Policy Name</span>
            <input
              value={policy.name}
              placeholder="e.g. ISP Executive Leave Policy"
              onChange={(event) => patch({ name: event.target.value })}
            />
          </label>
          <div className="leave-field wide">
            <span>Applicable Designations</span>
            <div className="leave-designation-grid">
              {designations.map((designation) => {
                const usedBy = usedDesignations.get(designation.id);
                const selected = policy.applicableDesignations.includes(designation.id);
                return (
                  <label
                    className={`leave-designation-option ${selected ? "selected" : ""} ${usedBy ? "disabled" : ""}`}
                    key={designation.id}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      disabled={Boolean(usedBy)}
                      onChange={() => toggleDesignation(designation.id)}
                    />
                    <span>{designation.name}</span>
                    {usedBy && <small>Used by {usedBy}</small>}
                  </label>
                );
              })}
              {!designations.length && (
                <div className="leave-empty-inline">No designations found for this project.</div>
              )}
            </div>
          </div>
        </div>
        <ResubmissionAttemptsField
          value={policy.resubmissionAttemptsInput ?? String(policy.maximumResubmissionAttempts ?? 0)}
          onChange={(value) => patch({ resubmissionAttemptsInput: value })}
          hint="Shared across this policy's Leave types. Existing application deadlines apply."
        />
      </CollapsibleSection>

      <CollapsibleSection
          icon={<CalendarDays size={18} />}
          title="Visibility"
          description="Controls balance and transaction visibility in the mobile app."
        >
        <div className="leave-setting-list">
          <ToggleRow
            title="Show Leave Balance"
            description="Display the current balance card on the employee home screen."
            checked={policy.visibility.showLeaveBalance}
            onChange={(checked) =>
              patch({ visibility: { ...policy.visibility, showLeaveBalance: checked } })
            }
          />
          <ToggleRow
            title="Show Transaction History"
            description="Display monthly leave credit and debit history."
            checked={policy.visibility.showTransactionHistory}
            onChange={(checked) =>
              patch({ visibility: { ...policy.visibility, showTransactionHistory: checked } })
            }
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection
          icon={<CalendarDays size={18} />}
          title="Holiday Calendar"
          description={
            groupWiseEnabled && selectedGroupingField
              ? `Add group-wise holidays by ${selectedGroupingField.label}.`
              : "Add manual holidays or upload a CSV/XLSX file with Date, Name, Type."
          }
          action={
            policy.visibility.showHolidayCalendar ? (
            <div className="leave-section-actions">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) onUpload(file);
                  event.currentTarget.value = "";
                }}
              />
              <button
                type="button"
                className="leave-secondary-btn small"
                onClick={onDownloadTemplate}
              >
                <Download size={14} /> Download Template
              </button>
              <button
                type="button"
                className="leave-secondary-btn small"
                onClick={() => fileInputRef.current?.click()}
              >
                <FileUp size={14} /> Upload
              </button>
              {historyButton}
              <button
                type="button"
                className="leave-secondary-btn small"
                onClick={() =>
                  groupWiseEnabled
                    ? addGroupedHoliday()
                    : patch({ holidays: [...policy.holidays, defaultHoliday()] })
                }
              >
                <Plus size={14} /> Add Holiday
              </button>
            </div>
            ) : undefined
          }
        >
        <div className="leave-setting-list">
          <ToggleRow
            title="Show Holiday Calendar"
            description="Display holidays configured for this policy in the mobile app."
            checked={policy.visibility.showHolidayCalendar}
            onChange={(checked) =>
              patch({ visibility: { ...policy.visibility, showHolidayCalendar: checked } })
            }
          />
          <ToggleRow
            title="Enable group-wise holidays"
            description="Configure holidays by a project field, with default holidays used as fallback."
            checked={groupWiseEnabled}
            onChange={setGroupWiseHolidaysEnabled}
          />
          {groupWiseEnabled && (
            <label className="leave-field">
              <span>Holiday Grouping Field</span>
              <select
                value={policy.holidayGroupFieldKey ?? ""}
                onChange={(event) => setHolidayGroupField(event.target.value)}
              >
                <option value="">Select grouping field</option>
                {holidayGroupingFields.map((field) => (
                  <option value={field.fieldKey} key={field.fieldKey}>
                    {field.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {policy.visibility.showHolidayCalendar ? (
          <>
            {groupWiseEnabled && (
              <HolidayTable
                holidays={groupedHolidayRows}
                groupLabel={selectedGroupingField?.label ?? "Group"}
                groupOptions={selectedGroupingField?.options}
                onChange={updateGroupedHoliday}
                onRemove={removeGroupedHoliday}
                emptyLabel={
                  policy.holidayGroupFieldKey
                    ? "No group-wise holidays configured."
                    : "Select a grouping field to add group-wise holidays."
                }
              />
            )}
            <div className="leave-subsection">
              {groupWiseEnabled && (
                <div className="leave-subsection-heading">
                  <strong>Default Holidays</strong>
                  <small>Used when an employee has no matching holiday group.</small>
                </div>
              )}
              <HolidayTable
                holidays={policy.holidays}
                onChange={updateHoliday}
                onRemove={(index) =>
                  patch({
                    holidays: policy.holidays.filter((_, holidayIndex) => holidayIndex !== index),
                  })
                }
                emptyLabel="No holidays configured."
              />
              {groupWiseEnabled && (
                <button
                  type="button"
                  className="leave-secondary-btn small"
                  onClick={() => patch({ holidays: [...policy.holidays, defaultHoliday()] })}
                >
                  <Plus size={14} /> Add Default Holiday
                </button>
              )}
            </div>
            {groupWiseEnabled && selectedGroupingField && (
              <div className="leave-empty-inline">
                Upload templates include the {selectedGroupingField.label} column.
              </div>
            )}
          </>
        ) : (
          <div className="leave-empty-inline">
            Holiday calendar is hidden from employees. Enable it to manage visible holidays.
          </div>
        )}
      </CollapsibleSection>

      {autoApprovalEditor}

      <section className="leave-section">
        <SectionHeader
          icon={<CalendarDays size={18} />}
          title="Leave Types"
          description="Each type has its own entitlement, application, and approval rules."
          action={
            <button
              type="button"
              className="leave-secondary-btn small"
              onClick={onAddType}
            >
              <Plus size={14} /> Add Type
            </button>
          }
        />
        <div className="leave-type-list">
          {policy.leaveTypes.map((leaveType, index) => (
            <article className="leave-type-card" key={leaveType._id ?? index}>
              <button type="button" onClick={() => onOpenType(index)}>
                <div>
                  <strong>{leaveType.name || "Leave Type"}</strong>
                  <span className="leave-type-code">
                    <i style={{ backgroundColor: colourForPicker(leaveType.colour) }} />
                    {leaveType.shortCode}
                  </span>
                </div>
                <p>
                  {leaveType.totalLeavesPerYear} days/year · {leaveType.entitlementType} ·{" "}
                  {leaveType.leaveYear} · Cycle {leaveType.attendanceCycle.startDay}-
                  {leaveType.attendanceCycle.endDay}
                </p>
                {getLeaveTypeMode(leaveType) !== "Periodic" && (
                  <span className="leave-mode-badge">{leaveTypeModeLabel(getLeaveTypeMode(leaveType))}</span>
                )}
              </button>
              <button
                type="button"
                className="leave-table-remove"
                onClick={() =>
                  patch({
                    leaveTypes: policy.leaveTypes.filter((_, typeIndex) => typeIndex !== index),
                  })
                }
                aria-label="Remove leave type"
              >
                <Trash2 size={14} />
              </button>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function HolidayTable({
  holidays,
  groupLabel,
  groupOptions,
  onChange,
  onRemove,
  emptyLabel,
}: {
  holidays: LeaveHoliday[] | HolidayTableRow[];
  groupLabel?: string;
  groupOptions?: string[];
  onChange: (index: number, patchValue: Partial<HolidayTableRow>) => void;
  onRemove: (index: number) => void;
  emptyLabel: string;
}) {
  const hasGroupColumn = Boolean(groupLabel);
  const colSpan = hasGroupColumn ? 5 : 4;

  return (
    <div className="leave-table-wrap">
      <table className="leave-table">
        <thead>
          <tr>
            {hasGroupColumn && <th>{groupLabel}</th>}
            <th>Date</th>
            <th>Holiday</th>
            <th>Type</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {holidays.map((holiday, index) => {
            const groupedHoliday = holiday as HolidayTableRow;
            return (
              <tr key={holiday._id ?? `holiday-row-${index}`}>
                {hasGroupColumn && (
                  <td>
                    {groupOptions?.length ? (
                      <select
                        value={groupedHoliday.groupValue}
                        onChange={(event) => onChange(index, { groupValue: event.target.value })}
                      >
                        <option value="">Select {groupLabel}</option>
                        {groupOptions.map((option) => (
                          <option value={option} key={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={groupedHoliday.groupValue}
                        placeholder={`${groupLabel} value`}
                        onChange={(event) => onChange(index, { groupValue: event.target.value })}
                      />
                    )}
                  </td>
                )}
                <td>
                  <input
                    type="date"
                    value={holiday.date}
                    onChange={(event) => onChange(index, { date: event.target.value })}
                  />
                </td>
                <td>
                  <input
                    value={holiday.name}
                    placeholder="Holiday name"
                    onChange={(event) => onChange(index, { name: event.target.value })}
                  />
                </td>
                <td>
                  <select
                    value={holiday.type}
                    onChange={(event) =>
                      onChange(index, { type: event.target.value as LeaveHolidayType })
                    }
                  >
                    {HOLIDAY_TYPES.map((type) => (
                      <option value={type} key={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <button
                    type="button"
                    className="leave-table-remove"
                    onClick={() => onRemove(index)}
                    aria-label="Remove holiday"
                  >
                    <X size={14} />
                  </button>
                </td>
              </tr>
            );
          })}
          {!holidays.length && (
            <tr>
              <td colSpan={colSpan}>
                <div className="leave-empty-inline">{emptyLabel}</div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function LeaveTypeEditor({
  leaveType,
  policyApprovalWindow,
  approvalWindowPath,
  isNewPolicy,
  policyLeaveTypes,
  typeIndex,
  designations,
  genderUdfState,
  showValidation = false,
  onBack,
  onChange,
}: {
  leaveType: LeaveTypeConfig;
  policyApprovalWindow?: ApprovalWindowSettings;
  approvalWindowPath: string;
  isNewPolicy: boolean;
  policyLeaveTypes: LeaveTypeConfig[];
  typeIndex: number;
  designations: Designation[];
  genderUdfState: GenderUdfState;
  /** True after a failed save, so inline errors show. */
  showValidation?: boolean;
  onBack: () => void;
  onChange: (leaveType: LeaveTypeConfig) => void;
}) {
  const workflow = leaveType.approvalWorkflow;
  const savedWindow = workflow.approvalWindow ?? policyApprovalWindow;
  const monthlyApproval = configuredApprovalWindowMode(workflow.approvalWindowDraft, savedWindow) === "Monthly";
  const defaultApproverRole = designations[0]?.id ?? "";
  const leaveTypeMode = getLeaveTypeMode(leaveType);
  const isParentalLeave = isParentalLeaveMode(leaveTypeMode);
  const otherLeaveTypes = policyLeaveTypes.filter((_, index) => index !== typeIndex);

  useEffect(() => {
    if (!defaultApproverRole) return;
    const designationIds = new Set(designations.map((designation) => designation.id));
    let changed = false;
    const levels = leaveType.approvalWorkflow.levels.map((level) => {
      if (designationIds.has(level.approverRole)) return level;
      changed = true;
      return { ...level, approverRole: defaultApproverRole };
    });

    if (changed) {
      onChange({
        ...leaveType,
        approvalWorkflow: {
          ...leaveType.approvalWorkflow,
          levels,
        },
      });
    }
  }, [defaultApproverRole, designations, leaveType, onChange]);

  function patch(patchValue: Partial<LeaveTypeConfig>) {
    onChange({ ...leaveType, ...patchValue });
  }

  function updateApprovalLevel(index: number, patchValue: Partial<LeaveApprovalLevel>) {
    patch({
      approvalWorkflow: {
        ...leaveType.approvalWorkflow,
        levels: normalizeLeaveTakeOver(
          leaveType.approvalWorkflow.levels.map((level, levelIndex) =>
            levelIndex === index ? { ...level, ...patchValue } : level,
          ),
        ),
      },
    });
  }

  function toggleEligibleGender(value: string) {
    const current = leaveType.genderEligibility?.eligibleValues ?? [];
    const exists = current.includes(value);
    patch({
      genderEligibility: {
        ...(leaveType.genderEligibility ?? { fieldKey: "gender" }),
        fieldKey: leaveType.genderEligibility?.fieldKey ?? "gender",
        eligibleValues: exists
          ? current.filter((item) => item !== value)
          : [...current, value],
      },
    });
  }

  function childLimitValue(category: string): number {
    const limits =
      leaveTypeMode === "Paternity"
        ? leaveType.paternityRules?.childLimits
        : leaveType.maternityRules?.childLimits;
    return limits?.find((limit) => limit.category === category)?.maxDays ?? 0;
  }

  function updateParentalChildLimit(category: string, maxDays: number) {
    const current =
      leaveTypeMode === "Paternity"
        ? leaveType.paternityRules?.childLimits ?? []
        : leaveType.maternityRules?.childLimits ?? [];
    const exists = current.some((limit) => limit.category === category);
    const childLimits = exists
      ? current.map((limit) =>
          limit.category === category ? { ...limit, maxDays } : limit,
        )
      : [...current, { category, maxDays }];
    const totalLeavesPerYear = Math.max(
      0,
      ...childLimits.map((limit) => Number(limit.maxDays) || 0),
    );

    if (leaveTypeMode === "Paternity") {
      patch({
        entitlementType: "OneTime",
        totalLeavesPerYear,
        paternityRules: {
          ...(leaveType.paternityRules ?? {}),
          childLimits,
        },
      });
      return;
    }

    patch({
      entitlementType: "OneTime",
      totalLeavesPerYear,
      maternityRules: {
        ...(leaveType.maternityRules ?? {}),
        childLimits,
      },
    });
  }

  function updatePregnancyIllnessExtension(
    patchValue: Partial<{ isAllowed: boolean; durationWeeks: number }>,
  ) {
    const current = leaveType.maternityRules?.pregnancyIllnessExtension ?? {
      isAllowed: false,
      durationWeeks: 6,
    };
    patch({
      maternityRules: {
        ...(leaveType.maternityRules ?? { childLimits: [] }),
        childLimits: leaveType.maternityRules?.childLimits ?? [],
        pregnancyIllnessExtension: {
          ...current,
          ...patchValue,
        },
      },
    });
  }

  function toggleClubbedLeaveType(leaveTypeId: string) {
    const current = leaveType.clubbingRules?.allowedLeaveTypeIds ?? [];
    const exists = current.includes(leaveTypeId);
    patch({
      clubbingRules: {
        ...(leaveType.clubbingRules ?? {}),
        allowedLeaveTypeIds: exists
          ? current.filter((id) => id !== leaveTypeId)
          : [...current, leaveTypeId],
      },
    });
  }

  function toggleCompOffSource(value: string) {
    const current = leaveType.compOffRules?.sourceAttendanceTypes ?? [];
    const exists = current.includes(value);
    patch({
      compOffRules: {
        ...(leaveType.compOffRules ?? { lookbackDays: 30 }),
        sourceAttendanceTypes: exists
          ? current.filter((item) => item !== value)
          : [...current, value],
        lookbackDays: leaveType.compOffRules?.lookbackDays ?? 30,
      },
    });
  }

  return (
    <div className="leave-editor">
      <button type="button" className="leave-inline-back" onClick={onBack}>
        <ArrowLeft size={15} /> Back to Policy
      </button>

      <section className="leave-section">
        <SectionHeader title="1. Leave Name" description="Name and short code used in app dropdowns, balances, and reports." />
        <div className="leave-form-grid">
          <label className="leave-field">
            <span>Leave Name</span>
            <input value={leaveType.name} onChange={(event) => patch({ name: event.target.value })} />
          </label>
          <label className="leave-field">
            <span>Short Code</span>
            <input
              value={leaveType.shortCode}
              maxLength={10}
              onChange={(event) => patch({ shortCode: event.target.value.toUpperCase() })}
            />
          </label>
          <label className="leave-field">
            <span>Color</span>
            <div className="leave-type-color">
              <input
                type="color"
                className="leave-type-color__picker"
                value={colourForPicker(leaveType.colour)}
                onChange={(event) =>
                  patch({ colour: normalizeHexColourInput(event.target.value) })
                }
                aria-label={`${leaveType.name || "Leave type"} color`}
              />
              <input
                className="leave-type-color__hex"
                value={leaveType.colour}
                placeholder="#2196F3"
                maxLength={7}
                pattern="#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})"
                onChange={(event) =>
                  patch({ colour: normalizeHexColourInput(event.target.value) })
                }
              />
            </div>
          </label>
          <label className="leave-field">
            <span>Leave Type Mode</span>
            <input value={leaveTypeModeLabel(leaveTypeMode)} disabled />
          </label>
        </div>
      </section>

      {!isParentalLeave && (
        <section className="leave-section">
          <SectionHeader title="2. Leave Year & Attendance Cycle" description="Defines the leave calculation year and cycle days." />
          <div className="leave-form-grid">
            <label className="leave-field">
              <span>Leave Year</span>
              <select
                value={leaveType.leaveYear}
                onChange={(event) => patch({ leaveYear: event.target.value as LeaveYear })}
              >
                {LEAVE_YEARS.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
            <label className="leave-field">
              <span>Cycle Start Day</span>
              <input
                type="number"
                min={1}
                max={31}
                value={leaveType.attendanceCycle.startDay}
                onChange={(event) =>
                  patch({
                    attendanceCycle: {
                      ...leaveType.attendanceCycle,
                      startDay: Number(event.target.value),
                    },
                  })
                }
              />
            </label>
            <label className="leave-field">
              <span>Cycle End Day</span>
              <input
                type="number"
                min={1}
                max={31}
                value={leaveType.attendanceCycle.endDay}
                onChange={(event) =>
                  patch({
                    attendanceCycle: {
                      ...leaveType.attendanceCycle,
                      endDay: Number(event.target.value),
                    },
                  })
                }
              />
            </label>
          </div>
        </section>
      )}

      {leaveTypeMode !== "Periodic" && (
        <section className="leave-section">
          <SectionHeader
            title="Special Leave Settings"
            description="Mode-specific settings used by employee leave requests."
          />
          {(leaveTypeMode === "Maternity" || leaveTypeMode === "Paternity") && (
            <div className="leave-setting-list">
              <div className="leave-field">
                <span>Eligible Gender</span>
                {genderUdfState.status === "ready" ? (
                  <div className="leave-check-grid">
                    {genderUdfState.options.map((option) => {
                      const checked = leaveType.genderEligibility?.eligibleValues?.includes(option) ?? false;
                      return (
                        <label className={`leave-check-option ${checked ? "selected" : ""}`} key={option}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleEligibleGender(option)}
                          />
                          <span>{option}</span>
                        </label>
                      );
                    })}
                  </div>
                ) : (
                  <div className="leave-setup-note">{genderSetupMessage(genderUdfState)}</div>
                )}
              </div>
            </div>
          )}

          {leaveTypeMode === "CompOff" && (
            <div className="leave-setting-list">
              <div className="leave-field">
                <span>Accrual Source</span>
                <div className="leave-check-grid">
                  {DEFAULT_COMP_OFF_ATTENDANCE_TYPES.map((option) => {
                    const checked = leaveType.compOffRules?.sourceAttendanceTypes?.includes(option) ?? false;
                    return (
                      <label className={`leave-check-option ${checked ? "selected" : ""}`} key={option}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCompOffSource(option)}
                        />
                        <span>{option}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <label className="leave-field compact">
                <span>Lookback Days</span>
                <input
                  type="number"
                  min={0}
                  value={leaveType.compOffRules?.lookbackDays ?? 30}
                  onChange={(event) =>
                    patch({
                      compOffRules: {
                        ...(leaveType.compOffRules ?? { sourceAttendanceTypes: [] }),
                        sourceAttendanceTypes: leaveType.compOffRules?.sourceAttendanceTypes ?? [],
                        lookbackDays: Number(event.target.value),
                      },
                    })
                  }
                />
              </label>
            </div>
          )}
        </section>
      )}

      <section className="leave-section">
        <SectionHeader
          title="3. Entitlement & Credit Rule"
          description={
            isParentalLeave
              ? "Configure child-category leave limits and eligibility gate."
              : "Controls how leave is credited to employees."
          }
        />
        {isParentalLeave ? (
          <div className="leave-form-grid">
            <label className="leave-field">
              <span>Entitlement Type</span>
              <input value="OneTime" disabled />
            </label>
            {PARENTAL_CHILD_CATEGORIES.map((category) => (
              <label className="leave-field" key={category}>
                <span>{CHILD_LIMIT_LABELS[category]}</span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={childLimitValue(category)}
                  onChange={(event) =>
                    updateParentalChildLimit(category, Number(event.target.value))
                  }
                />
              </label>
            ))}
            <label className="leave-field">
              <span>Minimum Working Days</span>
              <input
                type="number"
                min={0}
                max={365}
                value={leaveType.creditRule.minimumWorkingDays}
                onChange={(event) =>
                  patch({
                    creditRule: {
                      ...leaveType.creditRule,
                      minimumWorkingDays: Number(event.target.value),
                    },
                  })
                }
              />
            </label>
          </div>
        ) : (
          <div className="leave-form-grid">
            <label className="leave-field">
              <span>Entitlement Type</span>
              <select
                value={leaveType.entitlementType}
                onChange={(event) =>
                  patch({ entitlementType: event.target.value as LeaveEntitlementType })
                }
              >
                {ENTITLEMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <label className="leave-field">
              <span>Total Leaves Per Year</span>
              <input
                type="number"
                min={0}
                max={365}
                value={leaveType.totalLeavesPerYear}
                onChange={(event) => patch({ totalLeavesPerYear: Number(event.target.value) })}
              />
            </label>
            <label className="leave-field">
              <span>Credit Rule</span>
              <select
                value={leaveType.creditRule.type}
                onChange={(event) =>
                  patch({
                    creditRule: {
                      ...leaveType.creditRule,
                      type: event.target.value as LeaveCreditRuleType,
                    },
                  })
                }
              >
                {CREDIT_RULES.map((rule) => (
                  <option key={rule} value={rule}>
                    {creditRuleLabel(rule)}
                  </option>
                ))}
              </select>
            </label>
            {leaveType.creditRule.type === "FixedDateOfMonth" && (
              <label className="leave-field">
                <span>Fixed Credit Date</span>
                <input
                  type="number"
                  min={1}
                  max={31}
                  value={leaveType.creditRule.fixedDate}
                  onChange={(event) =>
                    patch({
                      creditRule: {
                        ...leaveType.creditRule,
                        fixedDate: Number(event.target.value),
                      },
                    })
                  }
                />
              </label>
            )}
            <label className="leave-field">
              <span>Minimum Working Days</span>
              <input
                type="number"
                min={0}
                max={31}
                value={leaveType.creditRule.minimumWorkingDays}
                onChange={(event) =>
                  patch({
                    creditRule: {
                      ...leaveType.creditRule,
                      minimumWorkingDays: Number(event.target.value),
                    },
                  })
                }
              />
            </label>
          </div>
        )}
      </section>

      {leaveTypeMode === "Maternity" && (
        <section className="leave-section">
          <SectionHeader
            title="Medical Extension"
            description="Additional leave for illness from pregnancy, delivery, premature birth, or miscarriage."
          />
          <div className="leave-setting-list">
            <ToggleRow
              title="Pregnancy Illness Extension"
              description="Additional leave for illness from pregnancy, delivery, premature birth, or miscarriage."
              checked={leaveType.maternityRules?.pregnancyIllnessExtension?.isAllowed ?? false}
              onChange={(checked) =>
                updatePregnancyIllnessExtension({ isAllowed: checked })
              }
            />
            {leaveType.maternityRules?.pregnancyIllnessExtension?.isAllowed && (
              <>
                <label className="leave-field compact">
                  <span>Extension Duration in Weeks</span>
                  <input
                    type="number"
                    min={0}
                    max={52}
                    value={leaveType.maternityRules?.pregnancyIllnessExtension?.durationWeeks ?? 6}
                    onChange={(event) =>
                      updatePregnancyIllnessExtension({
                        durationWeeks: Number(event.target.value),
                      })
                    }
                  />
                </label>
                <div className="leave-setup-note">
                  <strong>Rule</strong>
                  <span>
                    Additional {leaveType.maternityRules?.pregnancyIllnessExtension?.durationWeeks ?? 6} weeks granted on medical evidence.
                    Total possible: 26+{leaveType.maternityRules?.pregnancyIllnessExtension?.durationWeeks ?? 6} = {26 + (leaveType.maternityRules?.pregnancyIllnessExtension?.durationWeeks ?? 6)} weeks for 1st/2nd child.
                  </span>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      <section className="leave-section">
        <SectionHeader title="4. New Joiner Rules" description="Pro-rating, DOJ credit, and minimum tenure." />
        <div className="leave-setting-list">
          <ToggleRow
            title="Pro-rate for New Joiners"
            description="Adjust balance based on remaining months in the leave year."
            checked={leaveType.newJoinerRules.proRateForNewJoiners}
            onChange={(checked) =>
              patch({
                newJoinerRules: {
                  ...leaveType.newJoinerRules,
                  proRateForNewJoiners: checked,
                },
              })
            }
          />
          <ToggleRow
            title="Credit on DOJ"
            description="Credit leave immediately on the date of joining."
            checked={leaveType.newJoinerRules.creditOnDoj}
            onChange={(checked) =>
              patch({
                newJoinerRules: {
                  ...leaveType.newJoinerRules,
                  creditOnDoj: checked,
                },
              })
            }
          />
          <label className="leave-field compact">
            <span>Minimum Tenure to Start Earning</span>
            <input
              type="number"
              min={0}
              max={24}
              value={leaveType.newJoinerRules.minimumTenureMonths}
              onChange={(event) =>
                patch({
                  newJoinerRules: {
                    ...leaveType.newJoinerRules,
                    minimumTenureMonths: Number(event.target.value),
                  },
                })
              }
            />
          </label>
        </div>
      </section>

      <section className="leave-section">
        <SectionHeader title="5. Carry Forward" description="Year-end balance treatment." />
        <div className="leave-setting-list">
          <ToggleRow
            title="Carry Forward Allowed"
            checked={leaveType.carryForwardRule.isAllowed}
            onChange={(checked) =>
              patch({
                carryForwardRule: { ...leaveType.carryForwardRule, isAllowed: checked },
              })
            }
          />
          {leaveType.carryForwardRule.isAllowed && (
            <>
              <label className="leave-field compact">
                <span>Maximum Carry Forward Days</span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={leaveType.carryForwardRule.maxDays}
                  onChange={(event) =>
                    patch({
                      carryForwardRule: {
                        ...leaveType.carryForwardRule,
                        maxDays: Number(event.target.value),
                      },
                    })
                  }
                />
              </label>
              <ToggleRow
                title="Expires at Year End"
                checked={leaveType.carryForwardRule.expiresAtYearEnd}
                onChange={(checked) =>
                  patch({
                    carryForwardRule: {
                      ...leaveType.carryForwardRule,
                      expiresAtYearEnd: checked,
                    },
                  })
                }
              />
            </>
          )}
        </div>
      </section>

      {otherLeaveTypes.length > 0 && (
        <section className="leave-section">
          <SectionHeader
            title="Clubbing Rules"
            description="Allow this leave type to be taken immediately before or after selected leave types."
          />
          <div className="leave-setting-list">
            <div className="leave-check-grid">
              {otherLeaveTypes.map((otherType, index) => {
                const checked = Boolean(
                  otherType._id &&
                    leaveType.clubbingRules?.allowedLeaveTypeIds?.includes(otherType._id),
                );
                return (
                  <label
                    className={`leave-check-option ${checked ? "selected" : ""} ${!otherType._id ? "disabled" : ""}`}
                    key={otherType._id ?? `${otherType.shortCode}-${index}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!otherType._id}
                      onChange={() => {
                        if (otherType._id) toggleClubbedLeaveType(otherType._id);
                      }}
                    />
                    <span>{otherType.name || otherType.shortCode || "Leave Type"}</span>
                    {!otherType._id && <small>Save this leave type first</small>}
                  </label>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <section className="leave-section">
        <SectionHeader title="6. Application Rules" description="Backdated, future leave, monthly limits, and closing dates." />
        <div className="leave-setting-list">
          <ToggleRow
            title="Allow Backdated Leave"
            checked={leaveType.applicationRules.allowBackdated}
            onChange={(checked) =>
              patch({
                applicationRules: { ...leaveType.applicationRules, allowBackdated: checked },
              })
            }
          />
          {leaveType.applicationRules.allowBackdated && (
            <label className="leave-field compact">
              <span>Max Backdated Days</span>
              <input
                type="number"
                min={0}
                value={leaveType.applicationRules.maxBackdatedDays}
                onChange={(event) =>
                  patch({
                    applicationRules: {
                      ...leaveType.applicationRules,
                      maxBackdatedDays: Number(event.target.value),
                    },
                  })
                }
              />
            </label>
          )}
          <ToggleRow
            title="Allow Future Leave"
            checked={leaveType.applicationRules.allowFuture}
            onChange={(checked) =>
              patch({
                applicationRules: { ...leaveType.applicationRules, allowFuture: checked },
              })
            }
          />
          {leaveType.applicationRules.allowFuture && (
            <label className="leave-field compact">
              <span>Max Future Days</span>
              <input
                type="number"
                min={0}
                value={leaveType.applicationRules.maxFutureDays}
                onChange={(event) =>
                  patch({
                    applicationRules: {
                      ...leaveType.applicationRules,
                      maxFutureDays: Number(event.target.value),
                    },
                  })
                }
              />
            </label>
          )}
          <label className="leave-field compact">
            <span>Max Requests Per Month</span>
            <input
              type="number"
              min={0}
              value={leaveType.applicationRules.maxRequestsPerMonth}
              onChange={(event) =>
                patch({
                  applicationRules: {
                    ...leaveType.applicationRules,
                    maxRequestsPerMonth: Number(event.target.value),
                  },
                })
              }
            />
          </label>
          <ClosingDateEditor
            title="Application Closing Date"
            value={leaveType.applicationRules.applicationClosingDate}
            onChange={(value) =>
              patch({
                applicationRules: {
                  ...leaveType.applicationRules,
                  applicationClosingDate: value,
                },
              })
            }
          />
          <ClosingDateEditor
            title="Manager Approval Closing Date"
            value={leaveType.applicationRules.managerApprovalClosingDate}
            onChange={(value) =>
              patch({
                applicationRules: {
                  ...leaveType.applicationRules,
                  managerApprovalClosingDate: value,
                },
              })
            }
          />
        </div>
      </section>

      <section className="leave-section">
        <SectionHeader title="7. Reasons & Attachments" description="Reasons shown in the mobile app and proof requirements." />
        <div className="leave-form-grid">
          <label className="leave-field wide">
            <span>Reasons</span>
            <textarea
              value={leaveType.reasons.join("\n")}
              placeholder="One reason per line"
              rows={5}
              onChange={(event) =>
                patch({
                  reasons: event.target.value
                    .split("\n")
                    .map((reason) => reason.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
        </div>
        <div className="leave-setting-list">
          <ToggleRow
            title="Attachment Required"
            checked={leaveType.attachmentRules.isRequired}
            onChange={(checked) =>
              patch({
                attachmentRules: { ...leaveType.attachmentRules, isRequired: checked },
              })
            }
          />
          {leaveType.attachmentRules.isRequired && (
            <label className="leave-field compact">
              <span>Mandatory After Days</span>
              <input
                type="number"
                min={0}
                value={leaveType.attachmentRules.mandatoryAfterDays}
                onChange={(event) =>
                  patch({
                    attachmentRules: {
                      ...leaveType.attachmentRules,
                      mandatoryAfterDays: Number(event.target.value),
                    },
                  })
                }
              />
            </label>
          )}
          <ToggleRow
            title="Allow Camera Capture"
            checked={leaveType.attachmentRules.allowCameraCapture}
            onChange={(checked) =>
              patch({
                attachmentRules: {
                  ...leaveType.attachmentRules,
                  allowCameraCapture: checked,
                },
              })
            }
          />
          <ToggleRow
            title="Allow Gallery Upload"
            checked={leaveType.attachmentRules.allowGalleryUpload}
            onChange={(checked) =>
              patch({
                attachmentRules: {
                  ...leaveType.attachmentRules,
                  allowGalleryUpload: checked,
                },
              })
            }
          />
        </div>
      </section>

      <section className="leave-section">
        <SectionHeader
          title="8. Approval Workflow"
          description={monthlyApproval ? "Select the approvers for each level." : "Multi-level manager approval and auto action."}
          action={
            !monthlyApproval && leaveType.approvalWorkflow.isApprovalRequired &&
            leaveType.approvalWorkflow.levels.length < 10 ? (
              <button
                type="button"
                className="leave-secondary-btn small"
                onClick={() =>
                  patch({
                    approvalWorkflow: {
                      ...leaveType.approvalWorkflow,
                      levels: [
                        ...leaveType.approvalWorkflow.levels,
                        {
                          level: leaveType.approvalWorkflow.levels.length + 1,
                          approverRole: defaultApproverRole,
                          autoAction: "None",
                          autoActionDays: 0,
                        },
                      ],
                    },
                  })
                }
              >
                <Plus size={14} /> Add Level
              </button>
            ) : undefined
          }
        />
        <div className="leave-setting-list">
          <ToggleRow
            title="Approval Required"
            description="If disabled, leave requests are auto-approved on submission."
            checked={leaveType.approvalWorkflow.isApprovalRequired}
            onChange={(checked) =>
              patch({
                approvalWorkflow: {
                  ...leaveType.approvalWorkflow,
                  isApprovalRequired: checked,
                },
              })
            }
          />
          {leaveType.approvalWorkflow.isApprovalRequired && (
            <ToggleRow
              title="Email manager when request reaches Inbox"
              description="Sends email to the current approver when the request is assigned to them."
              checked={Boolean(leaveType.approvalWorkflow.notifyApproverOnRoute)}
              onChange={(checked) =>
                patch({
                  approvalWorkflow: {
                    ...leaveType.approvalWorkflow,
                    notifyApproverOnRoute: checked,
                  },
                })
              }
            />
          )}
          {workflow.isApprovalRequired && (
            <div className="leave-subsection">
              <div className="leave-subsection-heading">
                <strong>Approval window</strong>
              </div>
              <ApprovalWindowEditor
                key={`${approvalWindowPath}:${JSON.stringify(savedWindow)}`}
                path={approvalWindowPath}
                isNew={isNewPolicy}
                inherited={!workflow.approvalWindow && Boolean(policyApprovalWindow)}
                draft={workflow.approvalWindowDraft}
                onChange={(draft) => patch({ approvalWorkflow: { ...workflow, approvalWindowDraft: draft } })}
                validationError={showValidation ? approvalWindowValidationError(workflow.approvalWindowDraft) : undefined}
                variant="leave"
              />
            </div>
          )}
          {leaveType.approvalWorkflow.isApprovalRequired && monthlyApproval && (
            <MonthlyApprovalHierarchy
              variant="leave"
              approvers={leaveType.approvalWorkflow.monthlyApprovalHierarchy
                ?? leaveType.approvalWorkflow.levels.map((level) => level.approverRole)}
              designations={designations}
              maxLevels={10}
              error={showValidation && !leaveType.approvalWorkflow.monthlyApprovalHierarchy?.length
                && (leaveType.approvalWorkflow.monthlyApprovalHierarchy !== undefined || !leaveType.approvalWorkflow.levels.length)
                ? "Add at least one monthly approval level."
                : undefined}
              onChange={(approvers) => patch({
                approvalWorkflow: { ...leaveType.approvalWorkflow, monthlyApprovalHierarchy: approvers },
              })}
            />
          )}
          {leaveType.approvalWorkflow.isApprovalRequired && !monthlyApproval && (
            <div className="leave-approval-list">
              {leaveType.approvalWorkflow.levels.map((level, index) => {
                const levels = leaveType.approvalWorkflow.levels;
                const previous = levels[index - 1];
                // A level's own days only apply to an auto action; a hand-off's wait is set below it.
                const hasAutoAction = level.autoAction !== "None";
                return (
                  <Fragment key={index}>
                    {previous && (
                      <ApprovalHandoff
                        fromLevel={index}
                        toLevel={index + 1}
                        days={previous.autoActionDays}
                        checked={level.takeOverFromPreviousLevel === true}
                        disabled={previous.autoAction !== "None"}
                        onToggle={(checked) =>
                          patch({
                            approvalWorkflow: {
                              ...leaveType.approvalWorkflow,
                              levels: normalizeLeaveTakeOver(
                                levels.map((item, levelIndex) => {
                                  if (levelIndex === index) return { ...item, takeOverFromPreviousLevel: checked };
                                  // 0 days has no due time without a closing date, so start the wait at 1.
                                  if (levelIndex === index - 1 && checked) {
                                    return { ...item, autoActionDays: item.autoActionDays || 1 };
                                  }
                                  return item;
                                }),
                              ),
                            },
                          })
                        }
                        onDaysChange={(days) => updateApprovalLevel(index - 1, { autoActionDays: days })}
                      />
                    )}
                    <div className="leave-approval-row">
                      <div className="leave-approval-num">{index + 1}</div>
                      <label className="leave-approval-field">
                        <span>Approver</span>
                        <select
                          value={
                            designations.some((designation) => designation.id === level.approverRole)
                              ? level.approverRole
                              : ""
                          }
                          onChange={(event) => updateApprovalLevel(index, { approverRole: event.target.value })}
                          disabled={!designations.length}
                        >
                          <option value="" disabled>
                            {designations.length ? "Select designation" : "No designations available"}
                          </option>
                          {designations.map((designation) => (
                            <option value={designation.id} key={designation.id}>
                              {designation.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="leave-approval-field">
                        <span>If no action</span>
                        <select
                          value={level.autoAction}
                          onChange={(event) =>
                            updateApprovalLevel(index, { autoAction: event.target.value as LeaveAutoAction })
                          }
                        >
                          {AUTO_ACTIONS.map((action) => (
                            <option value={action} key={action}>
                              {autoActionLabel(action)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="leave-approval-field">
                        <span>After</span>
                        <span className="leave-approval-days">
                          <input
                            type="number"
                            min={0}
                            value={hasAutoAction ? level.autoActionDays : ""}
                            placeholder="—"
                            disabled={!hasAutoAction}
                            onChange={(event) => updateApprovalLevel(index, { autoActionDays: Number(event.target.value) })}
                            aria-label={`Level ${index + 1} auto action days`}
                          />
                          <em>days</em>
                        </span>
                      </label>
                      <button
                        type="button"
                        className="leave-table-remove"
                        onClick={() =>
                          patch({
                            approvalWorkflow: {
                              ...leaveType.approvalWorkflow,
                              levels: normalizeLeaveTakeOver(levels.filter((_, levelIndex) => levelIndex !== index)),
                            },
                          })
                        }
                        aria-label="Remove approval level"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </Fragment>
                );
              })}
            </div>
          )}
          {leaveType.approvalWorkflow.isApprovalRequired && (
            <RejectionReasonsSection
              value={leaveType.approvalWorkflow.rejectionReasons}
              onChange={(next) =>
                patch({
                  approvalWorkflow: {
                    ...leaveType.approvalWorkflow,
                    rejectionReasons: next,
                  },
                })
              }
              error={
                showValidation
                  ? validateRejectionReasons(leaveType.approvalWorkflow.rejectionReasons)[0]
                  : undefined
              }
              requestNoun="leave"
            />
          )}
        </div>
      </section>
    </div>
  );
}


function CollapsibleSection({
  icon,
  title,
  description,
  action,
  children,
  defaultOpen = false,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <section className={`leave-section leave-section--collapsible${open ? " open" : ""}`}>
      <div className="leave-section-header">
        <button
          type="button"
          className="leave-section-toggle"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
        >
          <div className="leave-section-title-wrap">
            {icon && <div className="leave-section-icon">{icon}</div>}
            <div>
              <h2>{title}</h2>
              <p>{description}</p>
            </div>
          </div>
          <ChevronRight className="leave-section-chevron" size={18} />
        </button>
        {action}
      </div>
      {open && <div className="leave-section-body">{children}</div>}
    </section>
  );
}

/**
 * The link between two approval levels: when on, a request moves to `toLevel` once `fromLevel`
 * (which has no auto action) has not acted for `days`. The wait is stored on `fromLevel`.
 */
function ApprovalHandoff({
  fromLevel,
  toLevel,
  days,
  checked,
  disabled,
  onToggle,
  onDaysChange,
}: {
  fromLevel: number;
  toLevel: number;
  days: number;
  checked: boolean;
  disabled: boolean;
  onToggle: (checked: boolean) => void;
  onDaysChange: (days: number) => void;
}) {
  const className = [
    "leave-approval-handoff",
    checked ? "is-on" : "",
    disabled ? "is-disabled" : "",
  ].filter(Boolean).join(" ");
  return (
    <div className={className}>
      <label className="leave-mini-switch">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onToggle(event.target.checked)}
          aria-label={`Move to level ${toLevel} if level ${fromLevel} takes no action`}
        />
        <i aria-hidden />
      </label>
      {disabled ? (
        <span>Set level {fromLevel} to No auto action to pass requests on to level {toLevel}.</span>
      ) : checked ? (
        <span>
          Move to level {toLevel} if level {fromLevel} takes no action for
          <input
            type="number"
            min={0}
            value={days}
            onChange={(event) => onDaysChange(Number(event.target.value))}
            aria-label={`Days level ${fromLevel} has before the request moves to level ${toLevel}`}
          />
          {days === 1 ? "day" : "days"}
          <small className="leave-approval-handoff-note">
            If level {fromLevel} approves, level {toLevel} is skipped.
          </small>
        </span>
      ) : (
        <span>Move to level {toLevel} if level {fromLevel} takes no action</span>
      )}
    </div>
  );
}


function ClosingDateEditor({
  title,
  value,
  onChange,
}: {
  title: string;
  value: { isEnabled: boolean; day: number };
  onChange: (value: { isEnabled: boolean; day: number }) => void;
}) {
  return (
    <div className="leave-closing-editor">
      <ToggleRow
        title={title}
        checked={value.isEnabled}
        onChange={(checked) => onChange({ ...value, isEnabled: checked })}
      />
      {value.isEnabled && (
        <label className="leave-field compact">
          <span>Day of Month</span>
          <input
            type="number"
            min={1}
            max={31}
            value={value.day}
            onChange={(event) => onChange({ ...value, day: Number(event.target.value) })}
          />
        </label>
      )}
    </div>
  );
}
