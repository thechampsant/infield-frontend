import { parseResubmissionAttempts } from "@/lib/approval/resubmission-attempts";
/**
 * Attendance configuration service (INF2-1536).
 *
 * Backend supports legacy project-level configs and designation-scoped configs:
 *   GET    /api/v1/attendance-config/get/{projectId}
 *   GET    /api/v1/attendance-config/list/{projectId}
 *   GET    /api/v1/attendance-config/{configId}
 *   POST   /api/v1/attendance-config/create
 *   PUT    /api/v1/attendance-config/update/{projectId}
 *   PUT    /api/v1/attendance-config/{configId}
 *   PUT    /api/v1/attendance-config/activate/{projectId}
 *
 * The UI works against a flat `AttendanceConfigForm`; mappers translate to and
 * from the nested backend DTO shape.
 */

import { ApiError, apiClient } from "./api-client";
import { approvalWindowSelection, configuredApprovalWindowMode, type ApprovalWindowDraft, type ApprovalWindowSelection, type ApprovalWindowSettings } from "./approval-window";
import {
  emptyRejectionReasons,
  rejectionReasonsToDto,
  rejectionReasonsToForm,
  type RejectionReasonsConfig,
  type RejectionReasonsForm,
} from "@/lib/approval/rejection-reasons";

const USE_MOCK_API = process.env.NEXT_PUBLIC_USE_MOCK_API === "true";
const BASE = "/api/v1/attendance-config";

// ─────────────────────────────────────────────────────────────
// Backend DTO types (matching Swagger schemas)
// ─────────────────────────────────────────────────────────────

export interface LabelConfigDto {
  isEnabled: boolean;
  label: string;
}

export interface AttendanceTypeDto {
  name: string;
  isActive: boolean;
  isGeoTagged: boolean;
  isGeoFenced: boolean;
  isPhotoRequired: boolean;
  isCustom: boolean;
  colour?: string;
  color?: string;
  isImageRecognitionEnabled?: boolean;
  isRandomAttendanceEnabled?: boolean;
  isBypassed?: boolean;
  bypassMessage?: string | null;
  isApprovalRequired?: boolean;
}

export interface GeoFencingConfigDto {
  isEnabled: boolean;
  radius?: number;
  bypassWhenStoreUnavailable?: boolean;
}

export type PhotoDirection = "Front" | "Back" | "Both";
export type PhotoSource = "Camera" | "Gallery" | "Both";

export interface PhotoCaptureConfigDto {
  direction: PhotoDirection;
  source: PhotoSource;
}

export interface RemarksConfigDto {
  isEnabled: boolean;
  isMandatory: boolean;
}

export interface CutOffTimeConfigDto {
  isEnabled: boolean;
  time?: string;
}

export interface InAppAlertConfigDto {
  isEnabled: boolean;
  alertFrom?: string;
  alertTill?: string;
}

export interface LogicThresholdDto {
  isEnabled: boolean;
  hours: number;
}

export interface HalfDayLogicDto {
  isEnabled: boolean;
  minHours: number;
  maxHours: number;
}

export interface WorkingHoursConfigDto {
  isEnabled: boolean;
  presentLogic: LogicThresholdDto;
  absentLogic: LogicThresholdDto;
  halfDayLogic: HalfDayLogicDto;
  enableSinglePunchLogic: boolean;
  markAbsentOnMissedCheckOut?: boolean;
  enableTimerLimit?: boolean;
}

export type RegWindowType = "Days" | "Date Range";

export interface AutoRejectRulesDto {
  isEnabled: boolean;
  afterDays: number;
}

export interface AutoApprovalRulesDto {
  isEnabled: boolean;
  afterDays: number;
  approveAllLevels?: boolean;
}

export type RegularizationAutoAction = "None" | "AutoApprove" | "AutoReject";

export const REGULARIZATION_AUTO_ACTION_MAX_DAYS = 90;

export interface RegularizationLevelAutoActionDto {
  /** 1-based; level N is approvalHierarchy[N - 1]. */
  level: number;
  autoAction: RegularizationAutoAction;
  autoActionDays: number;
  /** Level 2+: take the request over when the previous None level's days pass. Sent only when true. */
  takeOverFromPreviousLevel?: boolean;
}

export interface RegularizationReasonOptionDto {
  key: string;
  label: string;
  isActive?: boolean;
  displayOrder?: number;
  requiresRemarks?: boolean;
}

export interface RegularizationConfigDto {
  approvalWindow?: ApprovalWindowSettings;
  approvalWindowSelection?: ApprovalWindowSelection;
  maximumResubmissionAttempts?: number;
  isEnabled: boolean;
  windowType: RegWindowType;
  timeWindowDays: number;
  startDayOfMonth?: number;
  endDayOfMonth?: number;
  isMaxRequestsEnabled: boolean;
  maxRequestsLimit?: number;
  isApprovalFlowEnabled: boolean;
  notifyApproverOnRoute?: boolean;
  approvalHierarchy: string[];
  monthlyApprovalHierarchy?: string[];
  reasonOptions?: RegularizationReasonOptionDto[];
  /** Legacy project-wide rule; ignored once approvalLevelAutoActions is present. */
  autoRejectRules?: string | AutoRejectRulesDto;
  /** Legacy project-wide rule; ignored once approvalLevelAutoActions is present. */
  autoApprovalRules?: AutoApprovalRulesDto;
  /** Per-level auto actions; also drive missed random attendance regularization and attendance approval. */
  approvalLevelAutoActions?: RegularizationLevelAutoActionDto[];
  rejectionReasons?: RejectionReasonsConfig;
}

export const WEEK_DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];
export type WeekOffLimitPeriod = "None" | "Weekly" | "Monthly";

export interface WeekOffRulesDto {
  weekStartDay: WeekDay;
  isAutoApplyEnabled: boolean;
  limitPeriod: WeekOffLimitPeriod;
  /** Sent only when limitPeriod is not None. */
  maxWeekOffs?: number;
}

export interface LeaveModuleConfigDto {
  autoWeekOff: boolean;
  weekOffRules?: WeekOffRulesDto;
}

export type ShiftAssignmentMode = "USER_MASTER" | "STORE_MASTER";

export interface ShiftManagementConfigDto {
  nightCycleResetBufferMinutes?: number;
  isEnabled: boolean;
  assignmentMode: ShiftAssignmentMode;
  zeroHoursBypassEnabled: boolean;
  bypassAttendanceTypes: string[];
}

export type GroomingCheck = "hair" | "logo" | "beard" | "shoes";

/** Checks an admin can choose, in the order employees see them. */
export const GROOMING_CHECKS: { value: GroomingCheck; label: string; passesWhen: string }[] = [
  { value: "hair", label: "Hair Style", passesWhen: "Hair can be seen in the photo" },
  { value: "logo", label: "Logo", passesWhen: "Uniform logo text matches the account name" },
  { value: "beard", label: "Beard", passesWhen: "Face is clear enough to check; clean-shaven also passes" },
  { value: "shoes", label: "Footwear", passesWhen: "Formal shoes, sneakers, sports shoes, boots or loafers" },
];

export interface ImageRecognitionConfigDto {
  isEnabled: boolean;
  /** Checks behind the Pass/Fail result. Empty = no result. */
  complianceChecks?: GroomingCheck[];
}

export interface MissedRandomAttendanceRegularizationDto {
  isEnabled: boolean;
  reasonOptions?: RegularizationReasonOptionDto[];
}

/** When the alert goes out. Missing on a saved config means FIXED_WINDOW. */
export type RandomAttendanceTiming = "FIXED_WINDOW" | "AFTER_CHECK_IN";
/** Who gets the alert. Missing on a saved config means ALL. */
export type RandomAttendanceAudience = "ALL" | "SELECTED";

export interface RandomAttendanceEmployeeCheck {
  employeeCode: string;
  name: string | null;
  designation: string | null;
  status: "OK" | "NOT_FOUND" | "INACTIVE" | "NOT_IN_CONFIG";
}

export interface RandomAttendanceConfigDto {
  isEnabled: boolean;
  fromTime: string | null;
  tillTime: string | null;
  /** Timing and audience are left out while random attendance is off, so the server keeps what is saved. */
  timing?: RandomAttendanceTiming;
  hoursAfterCheckIn?: number;
  audience?: RandomAttendanceAudience;
  employeeCodes?: string[];
  maxNotificationsPerDay: number;
  responseWindowMinutes: number;
  /** Times the same check is pushed while unanswered, the first included. 1 = no repeats. */
  repeatAlertCount?: number;
  /** Minutes between two pushes of the same check. */
  repeatIntervalMinutes?: number;
  expiredWindowMessage: string;
  /** Regularization for missed random checks. Approval, window and auto rules come from `regularization`. */
  missedRegularization?: MissedRandomAttendanceRegularizationDto;
}

/** Body shared by create/update (create also carries `projectId`). */
export interface AttendanceConfigDto {
  name?: string;
  applicableDesignations?: string[];
  isModuleEnabled: boolean;
  requireCheckInToAccessModules?: boolean;
  checkInLabel: LabelConfigDto;
  checkOutLabel: LabelConfigDto;
  showDateField: boolean;
  attendanceTypes: AttendanceTypeDto[];
  geoFencing: GeoFencingConfigDto;
  photoCapture: PhotoCaptureConfigDto;
  remarks: RemarksConfigDto;
  checkInCutOff: CutOffTimeConfigDto;
  inAppAlert: InAppAlertConfigDto;
  useLocationWiseTimings: boolean;
  workingHours: WorkingHoursConfigDto;
  isAutoCheckOutEnabled: boolean;
  autoCheckOutTime: string;
  regularization: RegularizationConfigDto;
  leaveModule: LeaveModuleConfigDto;
  shiftManagement: ShiftManagementConfigDto;
  imageRecognition: ImageRecognitionConfigDto;
  randomAttendance: RandomAttendanceConfigDto;
}

export interface CreateAttendanceConfigDto extends AttendanceConfigDto {
  projectId: string;
}

/** Stored document returned by GET — all fields optional for defensive reads. */
export type AttendanceConfigDoc = Partial<CreateAttendanceConfigDto> & {
  _id?: string;
  id?: string;
  name?: string;
  applicableDesignations?: string[];
  isActive?: boolean;
  checkInFormSchemaKey?: string;
  checkOutFormSchemaKey?: string;
  createdAt?: string;
  updatedAt?: string;
};

// ─────────────────────────────────────────────────────────────
// UI form model (flat, used by the editor)
// ─────────────────────────────────────────────────────────────

export interface AttendanceTypeForm {
  name: string;
  isCustom: boolean;
  active: boolean;
  geoTagged: boolean;
  geoFenced: boolean;
  photoRequired: boolean;
  colour: string;
  imageRecognitionEnabled: boolean;
  randomAttendanceEnabled: boolean;
  approvalRequired: boolean;
  isBypassed: boolean;
  bypassMessage: string;
}

export interface ApprovalLevelForm {
  /** Designation ObjectId — sent to the backend */
  designationId: string;
  /** Human-readable designation name — display only */
  designationName: string;
  /** What happens when this level takes no action for autoActionDays. */
  autoAction: RegularizationAutoAction;
  autoActionDays: number;
  /** Level 2+: take the request over when the previous level takes no action for its days. */
  takeOverFromPreviousLevel?: boolean;
}

export interface RegularizationReasonOptionForm extends RegularizationReasonOptionDto {
  /** Present only after loading a saved row, used for inline key-change caution. */
  originalKey?: string;
}

export interface AttendanceConfigForm {
  regApprovalWindowDraft?: ApprovalWindowDraft;
  regApprovalWindowSaved?: ApprovalWindowSettings;
  regMonthlyApprovalHierarchy?: string[];
  id?: string;
  name: string;
  applicableDesignations: string[];

  isModuleEnabled: boolean;
  requireCheckInToAccessModules: boolean;

  checkInEnabled: boolean;
  checkInLabel: string;
  checkOutEnabled: boolean;
  checkOutLabel: string;
  showDateField: boolean;

  types: AttendanceTypeForm[];

  geoFenceRadius: number;
  geoFenceBypassWhenStoreUnavailable: boolean;

  photoDirection: PhotoDirection;
  photoSource: PhotoSource;

  remarksEnabled: boolean;
  remarksMandatory: boolean;

  cutoffEnabled: boolean;
  cutoffTime: string;
  alertEnabled: boolean;
  alertFrom: string;
  alertTill: string;

  workingHoursEnabled: boolean;
  presentThresholdHrs: number;
  absentThresholdHrs: number;
  halfDayMinHrs: number;
  halfDayMaxHrs: number;
  singlePunchFullDay: boolean;
  missedCheckOutAbsent: boolean;
  nightCycleResetBufferMinutes: number;
  shiftManagementEnabled: boolean;
  shiftAssignmentMode: ShiftAssignmentMode;
  zeroHoursBypassEnabled: boolean;
  shiftBypassAttendanceTypes: string[];
  maxWorkingHoursTimerLimitEnabled: boolean;
  imageRecognitionEnabled: boolean;
  groomingResultEnabled: boolean;
  groomingChecks: GroomingCheck[];
  randomAttendanceEnabled: boolean;
  randomAttendanceFromTime: string;
  randomAttendanceTillTime: string;
  randomAttendanceTiming: RandomAttendanceTiming;
  randomAttendanceHoursAfterCheckIn: number;
  randomAttendanceAudience: RandomAttendanceAudience;
  /** As typed: one code per line or separated by commas. */
  randomAttendanceEmployeeCodes: string;
  /** Codes on the saved config. They may stay even if the employee has since left. */
  randomAttendanceSavedEmployeeCodes: string[];
  randomAttendanceMaxNotificationsPerDay: number;
  randomAttendanceResponseWindowMinutes: number;
  randomAttendanceRepeatAlertCount: number;
  randomAttendanceRepeatIntervalMinutes: number;
  randomAttendanceExpiredWindowMessage: string;
  randomMissedRegEnabled: boolean;
  randomMissedRegReasonOptions: RegularizationReasonOptionForm[];

  autoCheckoutEnabled: boolean;
  autoCheckoutTime: string;

  locationTimingsEnabled: boolean;

  regularizationEnabled: boolean;
  regWindowType: RegWindowType;
  regTminusDays: number;
  regDateFrom: number;
  regDateTo: number;
  regMaxRequestsEnabled: boolean;
  regMaxRequestCount: number;
  regMaximumResubmissionAttempts: string;
  regApprovalEnabled: boolean;
  regNotifyApproverOnRoute: boolean;
  approvalLevels: ApprovalLevelForm[];
  regReasonOptions: RegularizationReasonOptionForm[];
  /** True when the per-level auto actions were pre-filled from the old project-wide rules (display only). */
  regAutoActionsFromLegacy: boolean;
  /** Manager rejection reasons; one list for regularization and attendance approval. */
  rejectionReasons: RejectionReasonsForm;

  autoWeekOffEnabled: boolean;
  weekStartDay: WeekDay;
  weekOffAutoApplyEnabled: boolean;
  weekOffLimitPeriod: WeekOffLimitPeriod;
  weekOffMax: number;
  /** True when the backend already holds week-off rules for this config. */
  weekOffRulesSaved: boolean;
}

const DEFAULT_TYPE_COLOUR = "#3377ff";
export const DEFAULT_RANDOM_ATTENDANCE_EXPIRED_MESSAGE =
  "Your window to mark attendance has closed. Please contact your manager for regularization.";

function normalizeTypeColour(value: string | undefined): string {
  const raw = String(value ?? "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw}`;
  return DEFAULT_TYPE_COLOUR;
}

/** Seven default attendance types per AC4. */
export const DEFAULT_ATTENDANCE_TYPES: AttendanceTypeForm[] = [
  { name: "Present", isCustom: false, active: true, geoTagged: true, geoFenced: true, photoRequired: true, colour: DEFAULT_TYPE_COLOUR, imageRecognitionEnabled: false, randomAttendanceEnabled: false, approvalRequired: false, isBypassed: false, bypassMessage: "" },
  { name: "Holiday", isCustom: false, active: true, geoTagged: false, geoFenced: false, photoRequired: false, colour: DEFAULT_TYPE_COLOUR, imageRecognitionEnabled: false, randomAttendanceEnabled: false, approvalRequired: false, isBypassed: true, bypassMessage: "" },
  { name: "Leave", isCustom: false, active: true, geoTagged: false, geoFenced: false, photoRequired: false, colour: DEFAULT_TYPE_COLOUR, imageRecognitionEnabled: false, randomAttendanceEnabled: false, approvalRequired: false, isBypassed: false, bypassMessage: "" },
  { name: "Training", isCustom: false, active: true, geoTagged: true, geoFenced: false, photoRequired: true, colour: DEFAULT_TYPE_COLOUR, imageRecognitionEnabled: false, randomAttendanceEnabled: false, approvalRequired: false, isBypassed: false, bypassMessage: "" },
  { name: "Meeting", isCustom: false, active: true, geoTagged: true, geoFenced: false, photoRequired: false, colour: DEFAULT_TYPE_COLOUR, imageRecognitionEnabled: false, randomAttendanceEnabled: false, approvalRequired: false, isBypassed: false, bypassMessage: "" },
  { name: "Weekly Off", isCustom: false, active: true, geoTagged: false, geoFenced: false, photoRequired: false, colour: DEFAULT_TYPE_COLOUR, imageRecognitionEnabled: false, randomAttendanceEnabled: false, approvalRequired: false, isBypassed: true, bypassMessage: "" },
  { name: "Comp Off", isCustom: false, active: false, geoTagged: false, geoFenced: false, photoRequired: false, colour: DEFAULT_TYPE_COLOUR, imageRecognitionEnabled: false, randomAttendanceEnabled: false, approvalRequired: false, isBypassed: false, bypassMessage: "" },
];

export const DEFAULT_REGULARIZATION_REASON_OPTIONS: RegularizationReasonOptionForm[] = [
  { key: "forgot_to_punch", label: "Forgot to Punch", isActive: true, displayOrder: 1, requiresRemarks: false },
  { key: "system_biometric_error", label: "System / Biometric Error", isActive: true, displayOrder: 2, requiresRemarks: false },
  { key: "client_visit_offsite", label: "Client Visit / Offsite", isActive: true, displayOrder: 3, requiresRemarks: false },
  { key: "work_from_home", label: "Work From Home", isActive: true, displayOrder: 4, requiresRemarks: false },
  { key: "on_duty_field_work", label: "On Duty - Field Work", isActive: true, displayOrder: 5, requiresRemarks: false },
  { key: "emergency_medical", label: "Emergency / Medical", isActive: true, displayOrder: 6, requiresRemarks: false },
  { key: "transport_issue", label: "Transport Issue", isActive: true, displayOrder: 7, requiresRemarks: false },
  { key: "other", label: "Other", isActive: true, displayOrder: 99, requiresRemarks: true },
];

export const DEFAULT_MISSED_RANDOM_ATTENDANCE_REASON_OPTIONS: RegularizationReasonOptionForm[] = [
  { key: "app_not_loaded", label: "Was at store, app didn't load", isActive: true, displayOrder: 1, requiresRemarks: false },
  { key: "network_issue", label: "Network / connectivity issue", isActive: true, displayOrder: 2, requiresRemarks: false },
  { key: "phone_silent", label: "Phone was on silent", isActive: true, displayOrder: 3, requiresRemarks: false },
  { key: "client_meeting", label: "Was in meeting with client", isActive: true, displayOrder: 4, requiresRemarks: false },
  { key: "battery_died", label: "Battery died / phone off", isActive: true, displayOrder: 5, requiresRemarks: false },
  { key: "gps_error", label: "GPS location error", isActive: true, displayOrder: 6, requiresRemarks: false },
  { key: "other", label: "Other", isActive: true, displayOrder: 99, requiresRemarks: true },
];

function mapReasonOptionsToForm(
  options: RegularizationReasonOptionDto[] | undefined,
): RegularizationReasonOptionForm[] {
  return Array.isArray(options)
    ? options.map((option) => ({
        key: option.key ?? "",
        label: option.label ?? "",
        isActive: option.isActive ?? true,
        displayOrder: option.displayOrder,
        requiresRemarks: Boolean(option.requiresRemarks),
        originalKey: option.key ?? "",
      }))
    : [];
}

function mapReasonOptionsToDto(
  options: RegularizationReasonOptionForm[],
): RegularizationReasonOptionDto[] {
  return options.map((option) => ({
    key: option.key.trim(),
    label: option.label.trim(),
    isActive: option.isActive ?? true,
    displayOrder: Number.isFinite(Number(option.displayOrder))
      ? Number(option.displayOrder)
      : undefined,
    requiresRemarks: Boolean(option.requiresRemarks),
  }));
}

export const DEFAULT_CONFIG_FORM: AttendanceConfigForm = {
  id: undefined,
  name: "",
  applicableDesignations: [],

  isModuleEnabled: false,
  requireCheckInToAccessModules: false,

  checkInEnabled: true,
  checkInLabel: "",
  checkOutEnabled: true,
  checkOutLabel: "",
  showDateField: false,

  types: DEFAULT_ATTENDANCE_TYPES.map((t) => ({ ...t })),

  geoFenceRadius: 100,
  geoFenceBypassWhenStoreUnavailable: false,

  photoDirection: "Both",
  photoSource: "Both",

  remarksEnabled: true,
  remarksMandatory: false,

  cutoffEnabled: false,
  cutoffTime: "10:00",
  alertEnabled: false,
  alertFrom: "09:00",
  alertTill: "10:00",

  workingHoursEnabled: true,
  presentThresholdHrs: 9,
  absentThresholdHrs: 4.5,
  halfDayMinHrs: 4.5,
  halfDayMaxHrs: 9,
  singlePunchFullDay: false,
  missedCheckOutAbsent: false,
  nightCycleResetBufferMinutes: 180,
  shiftManagementEnabled: false,
  shiftAssignmentMode: "USER_MASTER",
  zeroHoursBypassEnabled: true,
  shiftBypassAttendanceTypes: [],
  maxWorkingHoursTimerLimitEnabled: false,
  imageRecognitionEnabled: false,
  groomingResultEnabled: false,
  groomingChecks: ["hair", "beard", "shoes"],
  randomAttendanceEnabled: false,
  randomAttendanceFromTime: "10:00",
  randomAttendanceTillTime: "18:00",
  randomAttendanceTiming: "FIXED_WINDOW",
  randomAttendanceHoursAfterCheckIn: 4,
  randomAttendanceAudience: "ALL",
  randomAttendanceEmployeeCodes: "",
  randomAttendanceSavedEmployeeCodes: [],
  randomAttendanceMaxNotificationsPerDay: 1,
  randomAttendanceResponseWindowMinutes: 15,
  randomAttendanceRepeatAlertCount: 1,
  randomAttendanceRepeatIntervalMinutes: 5,
  randomAttendanceExpiredWindowMessage: DEFAULT_RANDOM_ATTENDANCE_EXPIRED_MESSAGE,
  randomMissedRegEnabled: false,
  randomMissedRegReasonOptions: [],

  autoCheckoutEnabled: false,
  autoCheckoutTime: "23:00",

  locationTimingsEnabled: false,

  regularizationEnabled: false,
  regWindowType: "Days",
  regTminusDays: 7,
  regDateFrom: 16,
  regDateTo: 16,
  regMaxRequestsEnabled: false,
  regMaxRequestCount: 5,
  regMaximumResubmissionAttempts: "0",
  regApprovalEnabled: true,
  regNotifyApproverOnRoute: false,
  approvalLevels: [],
  regReasonOptions: [],
  regAutoActionsFromLegacy: false,
  rejectionReasons: emptyRejectionReasons(),

  autoWeekOffEnabled: false,
  weekStartDay: "Sunday",
  weekOffAutoApplyEnabled: false,
  weekOffLimitPeriod: "None",
  weekOffMax: 1,
  weekOffRulesSaved: false,
};

function isStructuredRuleEnabled(rule: unknown): boolean {
  return Boolean(rule && typeof rule === "object" && (rule as { isEnabled?: unknown }).isEnabled === true);
}

/** Days of a legacy rule the backend actually ran: { isEnabled: true, afterDays >= 0 }. */
function executableLegacyRuleDays(rule: unknown): number | null {
  if (!isStructuredRuleEnabled(rule)) return null;
  const days = (rule as { afterDays?: unknown }).afterDays;
  return typeof days === "number" && days >= 0 ? days : null;
}

function approvalLevel(
  designationId: string,
  autoAction: RegularizationAutoAction,
  autoActionDays: number,
): ApprovalLevelForm {
  return {
    designationId,
    designationName: "",
    autoAction,
    autoActionDays: autoAction === "None" ? 0 : autoActionDays,
  };
}

/**
 * A level from 2 up may take over from the level before it, only when that level has no auto
 * action. A level with no auto action keeps its days only while the next level takes over:
 * they are the wait before the request moves on.
 */
export function normalizeTakeOver(levels: ApprovalLevelForm[]): ApprovalLevelForm[] {
  const withFlags = levels.map((level, index) => ({
    ...level,
    takeOverFromPreviousLevel:
      index > 0 && level.takeOverFromPreviousLevel === true && levels[index - 1].autoAction === "None",
  }));
  return withFlags.map((level, index) =>
    level.autoAction === "None" && !withFlags[index + 1]?.takeOverFromPreviousLevel
      ? { ...level, autoActionDays: 0 }
      : level,
  );
}

/**
 * Approval levels with their auto actions. Configs saved before per-level actions carry one
 * project-wide rule pair, mapped onto the levels the way the backend ran it: the rule with
 * fewer days fires first (approve on a tie). "Approve all remaining levels" still gives every
 * level the full days: 0-day levels would leave the Project Admin 0 days too, auto-rejecting
 * the request at once. A free-text reject rule never ran.
 */
function approvalLevelsToForm(
  reg: RegularizationConfigDto | undefined,
): { levels: ApprovalLevelForm[]; fromLegacy: boolean } {
  const hierarchy = Array.isArray(reg?.approvalHierarchy) ? reg.approvalHierarchy : [];

  if (Array.isArray(reg?.approvalLevelAutoActions)) {
    const entries = reg.approvalLevelAutoActions;
    return {
      levels: normalizeTakeOver(hierarchy.map((id, index) => {
        const entry = entries.find((candidate) => candidate.level === index + 1);
        return {
          designationId: id,
          designationName: "",
          autoAction: entry?.autoAction ?? "None",
          autoActionDays: Number(entry?.autoActionDays) || 0,
          takeOverFromPreviousLevel: entry?.takeOverFromPreviousLevel === true,
        };
      })),
      fromLegacy: false,
    };
  }

  const approveDays = executableLegacyRuleDays(reg?.autoApprovalRules);
  const rejectDays = executableLegacyRuleDays(reg?.autoRejectRules);
  const levels = hierarchy.map((id) => {
    if (rejectDays !== null && (approveDays === null || rejectDays < approveDays)) {
      return approvalLevel(id, "AutoReject", rejectDays);
    }
    if (approveDays !== null) {
      return approvalLevel(id, "AutoApprove", approveDays);
    }
    return approvalLevel(id, "None", 0);
  });
  return { levels, fromLegacy: hierarchy.length > 0 && (approveDays !== null || rejectDays !== null) };
}

function approvalLevelsToDto(levels: ApprovalLevelForm[]): Pick<
  RegularizationConfigDto,
  "approvalHierarchy" | "approvalLevelAutoActions" | "autoApprovalRules" | "autoRejectRules"
> {
  // Levels without a designation are dropped, so number the rest after filtering.
  const kept = normalizeTakeOver(levels.filter((level) => level.designationId.trim()));
  return {
    approvalHierarchy: kept.map((level) => level.designationId.trim()),
    approvalLevelAutoActions: kept.map((level, index) => ({
      level: index + 1,
      autoAction: level.autoAction,
      autoActionDays: Number(level.autoActionDays) || 0,
      ...(level.takeOverFromPreviousLevel && { takeOverFromPreviousLevel: true }),
    })),
    // Per-level actions replace the old project-wide rules.
    autoApprovalRules: { isEnabled: false, afterDays: 0, approveAllLevels: false },
    autoRejectRules: { isEnabled: false, afterDays: 0 },
  };
}

// ─────────────────────────────────────────────────────────────
// Mappers: backend doc → UI form
// ─────────────────────────────────────────────────────────────

export function docToForm(doc: AttendanceConfigDoc | null): AttendanceConfigForm {
  if (!doc) return { ...DEFAULT_CONFIG_FORM, types: DEFAULT_ATTENDANCE_TYPES.map((t) => ({ ...t })) };

  const wh = doc.workingHours;
  const reg = doc.regularization;
  const approvalLevels = approvalLevelsToForm(reg);
  const rootIrEnabled = Boolean(doc.imageRecognition?.isEnabled);
  const groomingChecks = doc.imageRecognition?.complianceChecks ?? [];
  const rootRandomEnabled = Boolean(doc.randomAttendance?.isEnabled);

  const types: AttendanceTypeForm[] =
    Array.isArray(doc.attendanceTypes) && doc.attendanceTypes.length
      ? doc.attendanceTypes.map((t) => {
          const isBypassed = Boolean(t.isBypassed);
          return {
            name: t.name,
            isCustom: Boolean(t.isCustom),
            active: Boolean(t.isActive),
            geoTagged: isBypassed ? false : Boolean(t.isGeoTagged),
            geoFenced: isBypassed ? false : Boolean(t.isGeoFenced),
            photoRequired: isBypassed ? false : Boolean(t.isPhotoRequired),
            colour: normalizeTypeColour(t.colour ?? t.color),
            imageRecognitionEnabled:
              !isBypassed && rootIrEnabled && Boolean(t.isImageRecognitionEnabled),
            randomAttendanceEnabled:
              !isBypassed &&
              rootRandomEnabled &&
              Boolean(t.isActive) &&
              Boolean(t.isRandomAttendanceEnabled),
            approvalRequired: Boolean(t.isActive) && Boolean(t.isApprovalRequired),
            isBypassed,
            bypassMessage: typeof t.bypassMessage === "string" ? t.bypassMessage : "",
          };
        })
      : DEFAULT_ATTENDANCE_TYPES.map((t) => ({ ...t }));

  const weekOffRules = doc.leaveModule?.weekOffRules;
  return {
    id: doc._id ?? doc.id,
    name: doc.name ?? "",
    applicableDesignations: Array.isArray(doc.applicableDesignations)
      ? doc.applicableDesignations.filter(Boolean)
      : [],

    isModuleEnabled: Boolean(doc.isModuleEnabled),
    requireCheckInToAccessModules: Boolean(doc.requireCheckInToAccessModules),

    checkInEnabled: doc.checkInLabel?.isEnabled ?? true,
    checkInLabel: doc.checkInLabel?.label ?? "",
    checkOutEnabled: doc.checkOutLabel?.isEnabled ?? true,
    checkOutLabel: doc.checkOutLabel?.label ?? "",
    showDateField: Boolean(doc.showDateField),

    types,

    geoFenceRadius: doc.geoFencing?.radius ?? DEFAULT_CONFIG_FORM.geoFenceRadius,
    geoFenceBypassWhenStoreUnavailable: Boolean(doc.geoFencing?.bypassWhenStoreUnavailable),

    photoDirection: doc.photoCapture?.direction ?? DEFAULT_CONFIG_FORM.photoDirection,
    photoSource: doc.photoCapture?.source ?? DEFAULT_CONFIG_FORM.photoSource,

    remarksEnabled: doc.remarks?.isEnabled ?? DEFAULT_CONFIG_FORM.remarksEnabled,
    remarksMandatory: Boolean(doc.remarks?.isMandatory),

    cutoffEnabled: Boolean(doc.checkInCutOff?.isEnabled),
    cutoffTime: doc.checkInCutOff?.time ?? DEFAULT_CONFIG_FORM.cutoffTime,
    alertEnabled: Boolean(doc.inAppAlert?.isEnabled),
    alertFrom: doc.inAppAlert?.alertFrom ?? DEFAULT_CONFIG_FORM.alertFrom,
    alertTill: doc.inAppAlert?.alertTill ?? DEFAULT_CONFIG_FORM.alertTill,

    workingHoursEnabled: wh?.isEnabled ?? DEFAULT_CONFIG_FORM.workingHoursEnabled,
    presentThresholdHrs: wh?.presentLogic?.hours ?? DEFAULT_CONFIG_FORM.presentThresholdHrs,
    absentThresholdHrs: wh?.absentLogic?.hours ?? DEFAULT_CONFIG_FORM.absentThresholdHrs,
    halfDayMinHrs: wh?.halfDayLogic?.minHours ?? DEFAULT_CONFIG_FORM.halfDayMinHrs,
    halfDayMaxHrs: wh?.halfDayLogic?.maxHours ?? DEFAULT_CONFIG_FORM.halfDayMaxHrs,
    singlePunchFullDay: Boolean(wh?.enableSinglePunchLogic),
    missedCheckOutAbsent: Boolean(wh?.markAbsentOnMissedCheckOut),
    nightCycleResetBufferMinutes: doc.shiftManagement?.nightCycleResetBufferMinutes ?? 180,
    shiftManagementEnabled: Boolean(doc.shiftManagement?.isEnabled),
    shiftAssignmentMode: doc.shiftManagement?.assignmentMode ?? DEFAULT_CONFIG_FORM.shiftAssignmentMode,
    zeroHoursBypassEnabled:
      doc.shiftManagement?.zeroHoursBypassEnabled ??
      DEFAULT_CONFIG_FORM.zeroHoursBypassEnabled,
    shiftBypassAttendanceTypes: Array.isArray(doc.shiftManagement?.bypassAttendanceTypes)
      ? doc.shiftManagement.bypassAttendanceTypes.filter(Boolean)
      : [],
    maxWorkingHoursTimerLimitEnabled: Boolean(wh?.enableTimerLimit),
    imageRecognitionEnabled: rootIrEnabled,
    groomingResultEnabled: groomingChecks.length > 0,
    groomingChecks: groomingChecks.length > 0 ? groomingChecks : DEFAULT_CONFIG_FORM.groomingChecks,
    randomAttendanceEnabled: rootRandomEnabled,
    randomAttendanceFromTime:
      doc.randomAttendance?.fromTime ?? DEFAULT_CONFIG_FORM.randomAttendanceFromTime,
    randomAttendanceTillTime:
      doc.randomAttendance?.tillTime ?? DEFAULT_CONFIG_FORM.randomAttendanceTillTime,
    randomAttendanceTiming:
      doc.randomAttendance?.timing ?? DEFAULT_CONFIG_FORM.randomAttendanceTiming,
    randomAttendanceHoursAfterCheckIn:
      doc.randomAttendance?.hoursAfterCheckIn ??
      DEFAULT_CONFIG_FORM.randomAttendanceHoursAfterCheckIn,
    randomAttendanceAudience:
      doc.randomAttendance?.audience ?? DEFAULT_CONFIG_FORM.randomAttendanceAudience,
    randomAttendanceEmployeeCodes: (doc.randomAttendance?.employeeCodes ?? []).join("\n"),
    randomAttendanceSavedEmployeeCodes: doc.randomAttendance?.employeeCodes ?? [],
    randomAttendanceMaxNotificationsPerDay:
      doc.randomAttendance?.maxNotificationsPerDay ??
      DEFAULT_CONFIG_FORM.randomAttendanceMaxNotificationsPerDay,
    randomAttendanceResponseWindowMinutes:
      doc.randomAttendance?.responseWindowMinutes ??
      DEFAULT_CONFIG_FORM.randomAttendanceResponseWindowMinutes,
    randomAttendanceRepeatAlertCount:
      doc.randomAttendance?.repeatAlertCount ??
      DEFAULT_CONFIG_FORM.randomAttendanceRepeatAlertCount,
    randomAttendanceRepeatIntervalMinutes:
      doc.randomAttendance?.repeatIntervalMinutes ??
      DEFAULT_CONFIG_FORM.randomAttendanceRepeatIntervalMinutes,
    randomAttendanceExpiredWindowMessage:
      doc.randomAttendance?.expiredWindowMessage ??
      DEFAULT_CONFIG_FORM.randomAttendanceExpiredWindowMessage,
    randomMissedRegEnabled: Boolean(doc.randomAttendance?.missedRegularization?.isEnabled),
    randomMissedRegReasonOptions: mapReasonOptionsToForm(
      doc.randomAttendance?.missedRegularization?.reasonOptions,
    ),

    autoCheckoutEnabled: Boolean(doc.isAutoCheckOutEnabled),
    autoCheckoutTime: doc.autoCheckOutTime ?? DEFAULT_CONFIG_FORM.autoCheckoutTime,

    locationTimingsEnabled: Boolean(doc.useLocationWiseTimings),

    regularizationEnabled: Boolean(reg?.isEnabled),
    regWindowType: reg?.windowType ?? DEFAULT_CONFIG_FORM.regWindowType,
    regTminusDays: reg?.timeWindowDays ?? DEFAULT_CONFIG_FORM.regTminusDays,
    regDateFrom: reg?.startDayOfMonth ?? DEFAULT_CONFIG_FORM.regDateFrom,
    regDateTo: reg?.endDayOfMonth ?? DEFAULT_CONFIG_FORM.regDateTo,
    regMaximumResubmissionAttempts: String(reg?.maximumResubmissionAttempts ?? 0),
    regMaxRequestsEnabled: Boolean(reg?.isMaxRequestsEnabled),
    regMaxRequestCount: reg?.maxRequestsLimit ?? DEFAULT_CONFIG_FORM.regMaxRequestCount,
    regApprovalEnabled: reg?.isApprovalFlowEnabled ?? DEFAULT_CONFIG_FORM.regApprovalEnabled,
    regNotifyApproverOnRoute: Boolean(reg?.notifyApproverOnRoute),
    regApprovalWindowSaved: reg?.approvalWindow,
    regMonthlyApprovalHierarchy: reg?.monthlyApprovalHierarchy?.map(String),
    approvalLevels: approvalLevels.levels,
    regReasonOptions: mapReasonOptionsToForm(reg?.reasonOptions),
    regAutoActionsFromLegacy: approvalLevels.fromLegacy,
    rejectionReasons: rejectionReasonsToForm(reg?.rejectionReasons),

    autoWeekOffEnabled: Boolean(doc.leaveModule?.autoWeekOff),
    weekStartDay: weekOffRules?.weekStartDay ?? DEFAULT_CONFIG_FORM.weekStartDay,
    weekOffAutoApplyEnabled: Boolean(weekOffRules?.isAutoApplyEnabled),
    weekOffLimitPeriod: weekOffRules?.limitPeriod ?? DEFAULT_CONFIG_FORM.weekOffLimitPeriod,
    weekOffMax: weekOffRules?.maxWeekOffs ?? DEFAULT_CONFIG_FORM.weekOffMax,
    weekOffRulesSaved: Boolean(weekOffRules),
  };
}

// ─────────────────────────────────────────────────────────────
// Mappers: UI form → backend body
// ─────────────────────────────────────────────────────────────

function label(value: string, fallback: string): LabelConfigDto {
  const trimmed = value.trim();
  return { isEnabled: true, label: trimmed || fallback };
}

/**
 * The backend rejects fields it does not know, so rules are sent only once a project uses them.
 * That keeps saving working for everyone else on a backend without INF2-3196.
 */
function weekOffRulesToDto(form: AttendanceConfigForm): Pick<LeaveModuleConfigDto, "weekOffRules"> {
  const isDefault =
    form.weekStartDay === DEFAULT_CONFIG_FORM.weekStartDay &&
    !form.weekOffAutoApplyEnabled &&
    form.weekOffLimitPeriod === "None";
  if (isDefault && !form.weekOffRulesSaved) return {};
  return {
    weekOffRules: {
      weekStartDay: form.weekStartDay,
      isAutoApplyEnabled: form.weekOffAutoApplyEnabled,
      limitPeriod: form.weekOffLimitPeriod,
      ...(form.weekOffLimitPeriod !== "None" && { maxWeekOffs: form.weekOffMax }),
    },
  };
}

export const WEEKLY_OFF_TYPE = "Weekly Off";

/**
 * True when week-offs can be recorded but Weekly Off is not bypassed, so they are saved as check-ins.
 * Automatic week-offs are recorded even when the type is inactive.
 */
export function weeklyOffNeedsBypass(
  form: Pick<AttendanceConfigForm, "types" | "weekOffAutoApplyEnabled" | "autoWeekOffEnabled">,
): boolean {
  const type = form.types.find((t) => t.name.trim() === WEEKLY_OFF_TYPE);
  if (!type || type.isBypassed) return false;
  return type.active || form.weekOffAutoApplyEnabled || form.autoWeekOffEnabled;
}

/** Error text for the week-off limit, or undefined when it is valid or not used. */
export function weekOffLimitError(
  form: Pick<AttendanceConfigForm, "weekOffLimitPeriod" | "weekOffMax">,
): string | undefined {
  if (form.weekOffLimitPeriod === "None") return undefined;
  const highest = form.weekOffLimitPeriod === "Weekly" ? 7 : 31;
  return Number.isInteger(form.weekOffMax) && form.weekOffMax >= 1 && form.weekOffMax <= highest
    ? undefined
    : `Enter a whole number from 1 to ${highest}.`;
}

export function formToDto(form: AttendanceConfigForm): AttendanceConfigDto {
  const buffer = form.nightCycleResetBufferMinutes ?? 180;
  if (!Number.isInteger(buffer) || buffer < 0 || buffer > 180) {
    throw new Error("Night attendance buffer must be between 0 and 180 whole minutes.");
  }
  const anyGeoFenced = form.types.some((t) => !t.isBypassed && t.geoFenced);
  const activeTypeNames = new Set(
    form.types.filter((t) => t.active).map((t) => t.name.trim()).filter(Boolean),
  );

  return {
    name: form.name.trim() || undefined,
    applicableDesignations: form.applicableDesignations,
    isModuleEnabled: form.isModuleEnabled,
    requireCheckInToAccessModules: form.requireCheckInToAccessModules,
    checkInLabel: { ...label(form.checkInLabel, "Check-In"), isEnabled: form.checkInEnabled },
    checkOutLabel: {
      ...label(form.checkOutLabel, "Check-Out"),
      isEnabled: form.checkOutEnabled,
    },
    showDateField: form.showDateField,
    attendanceTypes: form.types.map((t) => ({
      name: t.name,
      isActive: t.active,
      isGeoTagged: t.isBypassed ? false : t.geoTagged,
      isGeoFenced: t.isBypassed ? false : t.geoFenced,
      isPhotoRequired: t.isBypassed ? false : t.photoRequired,
      isCustom: t.isCustom,
      colour: normalizeTypeColour(t.colour),
      isImageRecognitionEnabled:
        !t.isBypassed &&
        form.imageRecognitionEnabled &&
        t.active &&
        t.photoRequired &&
        t.imageRecognitionEnabled,
      isRandomAttendanceEnabled:
        !t.isBypassed && form.randomAttendanceEnabled && t.active && t.randomAttendanceEnabled,
      // Gated on t.active only — the backend applies the same rule. Deliberately not
      // gated on isBypassed: bypassed types are the main use case for approval.
      isApprovalRequired: t.active && t.approvalRequired,
      isBypassed: t.isBypassed,
      bypassMessage:
        t.isBypassed && t.bypassMessage.trim() ? t.bypassMessage.trim() : null,
    })),
    geoFencing: {
      isEnabled: anyGeoFenced,
      radius: form.geoFenceRadius,
      bypassWhenStoreUnavailable: form.geoFenceBypassWhenStoreUnavailable,
    },
    photoCapture: { direction: form.photoDirection, source: form.photoSource },
    remarks: { isEnabled: form.remarksEnabled, isMandatory: form.remarksMandatory },
    checkInCutOff: { isEnabled: form.cutoffEnabled, time: form.cutoffTime },
    inAppAlert: {
      isEnabled: form.alertEnabled,
      alertFrom: form.alertFrom,
      alertTill: form.alertTill,
    },
    useLocationWiseTimings: form.locationTimingsEnabled,
    workingHours: {
      isEnabled: form.workingHoursEnabled,
      presentLogic: { isEnabled: form.workingHoursEnabled, hours: form.presentThresholdHrs },
      absentLogic: { isEnabled: form.workingHoursEnabled, hours: form.absentThresholdHrs },
      halfDayLogic: {
        isEnabled: form.workingHoursEnabled,
        minHours: form.halfDayMinHrs,
        maxHours: form.halfDayMaxHrs,
      },
      enableSinglePunchLogic: form.singlePunchFullDay,
      markAbsentOnMissedCheckOut: form.missedCheckOutAbsent,
      enableTimerLimit: form.maxWorkingHoursTimerLimitEnabled,
    },
    isAutoCheckOutEnabled: form.autoCheckoutEnabled,
    autoCheckOutTime: form.autoCheckoutTime,
    regularization: {
      ...(form.regularizationEnabled && form.regApprovalEnabled && form.regApprovalWindowDraft && {
        approvalWindowSelection: approvalWindowSelection(form.regApprovalWindowDraft),
      }),
      isEnabled: form.regularizationEnabled,
      maximumResubmissionAttempts: parseResubmissionAttempts(form.regMaximumResubmissionAttempts),
      windowType: form.regWindowType,
      timeWindowDays: form.regTminusDays,
      startDayOfMonth: form.regDateFrom,
      endDayOfMonth: form.regDateTo,
      isMaxRequestsEnabled: form.regMaxRequestsEnabled,
      maxRequestsLimit: form.regMaxRequestCount,
      isApprovalFlowEnabled: form.regApprovalEnabled,
      notifyApproverOnRoute: form.regNotifyApproverOnRoute,
      ...approvalLevelsToDto(form.approvalLevels),
      ...(form.regMonthlyApprovalHierarchy !== undefined ||
        (form.regApprovalEnabled && configuredApprovalWindowMode(form.regApprovalWindowDraft, form.regApprovalWindowSaved) === "Monthly")
        ? { monthlyApprovalHierarchy: form.regMonthlyApprovalHierarchy ?? form.approvalLevels.map((level) => level.designationId) }
        : {}),
      reasonOptions: mapReasonOptionsToDto(form.regReasonOptions),
      rejectionReasons: rejectionReasonsToDto(form.rejectionReasons),
    },
    leaveModule: {
      autoWeekOff: form.autoWeekOffEnabled,
      ...weekOffRulesToDto(form),
    },
    shiftManagement: {
      nightCycleResetBufferMinutes: buffer,
      isEnabled: form.shiftManagementEnabled,
      assignmentMode: form.shiftAssignmentMode,
      zeroHoursBypassEnabled: form.zeroHoursBypassEnabled,
      bypassAttendanceTypes: form.shiftBypassAttendanceTypes
        .map((name) => name.trim())
        .filter((name, index, names) => Boolean(name) && activeTypeNames.has(name) && names.indexOf(name) === index),
    },
    imageRecognition: {
      isEnabled: form.imageRecognitionEnabled,
      complianceChecks: form.groomingResultEnabled ? form.groomingChecks : [],
    },
    randomAttendance: {
      isEnabled: form.randomAttendanceEnabled,
      fromTime: form.randomAttendanceEnabled ? form.randomAttendanceFromTime || null : null,
      tillTime: form.randomAttendanceEnabled ? form.randomAttendanceTillTime || null : null,
      ...(form.randomAttendanceEnabled && {
        timing: form.randomAttendanceTiming,
        ...(form.randomAttendanceTiming === "AFTER_CHECK_IN" && {
          hoursAfterCheckIn: form.randomAttendanceHoursAfterCheckIn,
        }),
        audience: form.randomAttendanceAudience,
        ...(form.randomAttendanceAudience === "SELECTED" && {
          employeeCodes: parseEmployeeCodes(form.randomAttendanceEmployeeCodes),
        }),
      }),
      maxNotificationsPerDay: randomAlertsPerDay(form),
      responseWindowMinutes: form.randomAttendanceResponseWindowMinutes,
      repeatAlertCount: form.randomAttendanceRepeatAlertCount,
      repeatIntervalMinutes: form.randomAttendanceRepeatIntervalMinutes,
      expiredWindowMessage: form.randomAttendanceExpiredWindowMessage,
      missedRegularization: {
        isEnabled: form.randomMissedRegEnabled,
        reasonOptions: mapReasonOptionsToDto(form.randomMissedRegReasonOptions),
      },
    },
  };
}

// ─────────────────────────────────────────────────────────────
// Mock implementation (in-memory, keyed by projectId)
// ─────────────────────────────────────────────────────────────

const mockStore = new Map<string, AttendanceConfigDoc>();

function delay(ms = 400): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ─────────────────────────────────────────────────────────────
// Service
// ─────────────────────────────────────────────────────────────

/**
 * When each push of one random check goes out, in minutes after the first, and how many pushes
 * fit before the response window closes. Mirrors the backend rule: every push must be sent
 * strictly before the window ends.
 */
export function randomRepeatAlertSchedule(
  repeatAlertCount: number,
  repeatIntervalMinutes: number,
  responseWindowMinutes: number,
): { offsets: number[]; maxThatFit: number; fits: boolean } {
  const count = Math.max(1, Math.floor(repeatAlertCount || 1));
  const interval = Math.max(1, Math.floor(repeatIntervalMinutes || 1));
  const window = Math.max(1, Math.floor(responseWindowMinutes || 1));
  const maxThatFit = Math.floor((window - 1) / interval) + 1;
  const sent = Math.min(count, maxThatFit);
  return {
    offsets: Array.from({ length: sent }, (_, i) => i * interval),
    maxThatFit,
    fits: count <= maxThatFit,
  };
}

export function repeatAlertsDontFitMessage(
  maxThatFit: number,
  windowMinutes: number,
  intervalMinutes: number,
): string {
  return `Only ${maxThatFit} alert${maxThatFit === 1 ? "" : "s"} fit in a ${windowMinutes}-minute window at ${intervalMinutes}-minute gaps. Lower the count or the gap, or increase the response window.`;
}

export const RANDOM_ATTENDANCE_MAX_HOURS_AFTER_CHECK_IN = 12;

/** Codes in the order typed, without repeats. Codes match ignoring case. */
export function parseEmployeeCodes(text: string): string[] {
  const byKey = new Map<string, string>();
  for (const part of text.split(/[\n\r\t,;]+/)) {
    const code = part.trim();
    if (code && !byKey.has(code.toLowerCase())) byKey.set(code.toLowerCase(), code);
  }
  return [...byKey.values()];
}

/** A code that stops the save: it would never get an alert and is not already on the saved config. */
export function isBlockedEmployeeCode(row: RandomAttendanceEmployeeCheck, savedCodes: string[]): boolean {
  return row.status !== "OK" &&
    !savedCodes.some((code) => code.toLowerCase() === row.employeeCode.toLowerCase());
}

/** After check-in there is one alert a day; the daily maximum applies to fixed times only. */
export function randomAlertsPerDay(
  form: Pick<AttendanceConfigForm, "randomAttendanceTiming" | "randomAttendanceMaxNotificationsPerDay">,
): number {
  return form.randomAttendanceTiming === "AFTER_CHECK_IN" ? 1 : form.randomAttendanceMaxNotificationsPerDay;
}

export function isValidHoursAfterCheckIn(hours: number): boolean {
  return Number.isInteger(hours) && hours >= 1 && hours <= RANDOM_ATTENDANCE_MAX_HOURS_AFTER_CHECK_IN;
}

/** Alert and respond-by times for a check-in at `checkInTime` (HH:mm), or null if any value is invalid. */
export function randomAlertExample(
  checkInTime: string,
  hours: number,
  windowMinutes: number,
): { alertAt: string; respondBy: string } | null {
  const match = /^(\d{2}):(\d{2})/.exec(checkInTime);
  if (!match || !isValidHoursAfterCheckIn(hours) || !(windowMinutes >= 5 && windowMinutes <= 60)) return null;
  const format = (total: number) => {
    const minutes = total % 1440;
    const hour = Math.floor(minutes / 60);
    const label = `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
    return total >= 1440 ? `${label} next day` : label;
  };
  const alert = Number(match[1]) * 60 + Number(match[2]) + hours * 60;
  return { alertAt: format(alert), respondBy: format(alert + windowMinutes) };
}

export const attendanceConfigService = {
  /** Who each employee code belongs to and whether they would get the random attendance alert. */
  async checkRandomAttendanceEmployees(
    projectId: string,
    employeeCodes: string[],
    designationIds: string[],
  ): Promise<RandomAttendanceEmployeeCheck[]> {
    if (USE_MOCK_API) {
      await delay(150);
      return employeeCodes.map((employeeCode) => ({ employeeCode, name: null, designation: null, status: "OK" }));
    }
    return apiClient.post<RandomAttendanceEmployeeCheck[]>(
      `${BASE}/project/${projectId}/random-attendance/check-employees`,
      { employeeCodes, designationIds },
    );
  },

  approvalWindowPath(projectId: string, configId?: string): string {
    return configId ? `${BASE}/${configId}/approval-window` : `${BASE}/project/${projectId}/approval-window`;
  },
  async list(projectId: string): Promise<AttendanceConfigDoc[]> {
    if (USE_MOCK_API) {
      await delay(250);
      return Array.from(mockStore.values()).filter((doc) => doc.projectId === projectId);
    }
    const docs = await apiClient.get<AttendanceConfigDoc[]>(`${BASE}/list/${projectId}`);
    return Array.isArray(docs) ? docs : [];
  },

  async getById(configId: string): Promise<AttendanceConfigDoc | null> {
    if (USE_MOCK_API) {
      await delay(250);
      return mockStore.get(configId) ?? null;
    }
    try {
      const doc = await apiClient.get<AttendanceConfigDoc | null>(`${BASE}/${configId}`);
      return doc ?? null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  },

  async get(projectId: string): Promise<AttendanceConfigDoc | null> {
    if (USE_MOCK_API) {
      await delay(250);
      return Array.from(mockStore.values()).find((doc) => doc.projectId === projectId) ?? null;
    }
    try {
      const doc = await apiClient.get<AttendanceConfigDoc | null>(
        `${BASE}/get/${projectId}`,
      );
      return doc ?? null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  },

  async create(projectId: string, form: AttendanceConfigForm): Promise<AttendanceConfigDoc> {
    const body: CreateAttendanceConfigDto = { projectId, ...formToDto(form) };
    if (USE_MOCK_API) {
      await delay();
      const id = `att-config-${mockStore.size + 1}`;
      const doc = { _id: id, ...body, isActive: true } as AttendanceConfigDoc;
      mockStore.set(id, doc);
      return doc;
    }
    return apiClient.post<AttendanceConfigDoc>(`${BASE}/create`, body);
  },

  async updateById(configId: string, form: AttendanceConfigForm): Promise<AttendanceConfigDoc> {
    const body = formToDto(form);
    if (USE_MOCK_API) {
      await delay();
      const current = mockStore.get(configId) ?? {};
      const doc = { ...current, ...body, _id: configId } as AttendanceConfigDoc;
      mockStore.set(configId, doc);
      return doc;
    }
    return apiClient.put<AttendanceConfigDoc>(`${BASE}/${configId}`, body);
  },

  async update(projectId: string, form: AttendanceConfigForm): Promise<AttendanceConfigDoc> {
    const body = formToDto(form);
    if (USE_MOCK_API) {
      await delay();
      const current =
        Array.from(mockStore.entries()).find(([, doc]) => doc.projectId === projectId) ??
        [`att-config-${mockStore.size + 1}`, {} as AttendanceConfigDoc];
      const [id, currentDoc] = current;
      const doc = { ...currentDoc, projectId, ...body, _id: id } as AttendanceConfigDoc;
      mockStore.set(id, doc);
      return doc;
    }
    return apiClient.put<AttendanceConfigDoc>(`${BASE}/update/${projectId}`, body);
  },

  async activate(projectId: string): Promise<void> {
    if (USE_MOCK_API) {
      await delay(150);
      return;
    }
    await apiClient.put<void>(`${BASE}/activate/${projectId}`, {});
  },
};
