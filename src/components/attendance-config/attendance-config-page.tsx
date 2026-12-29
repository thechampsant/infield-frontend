"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Copy, FilePenLine, Plus, Trash2 } from "lucide-react";
import {
  attendanceFormSchemaService,
  designationService,
  featureConfigService,
  featureWizardService,
  formatApiError,
  getWizardFlow,
  isWizardFlowComplete,
  type AttendanceFormType,
  type Designation,
  type FeatureConfigDto,
  type FeatureWizardDocument,
  type UdfSchemaField,
} from "@/lib/api";
import {
  REGULARIZATION_AUTO_ACTION_MAX_DAYS,
  attendanceConfigService,
  docToForm,
  isBlockedEmployeeCode,
  isValidHoursAfterCheckIn,
  parseEmployeeCodes,
  RANDOM_ATTENDANCE_MAX_HOURS_AFTER_CHECK_IN,
  randomRepeatAlertSchedule,
  repeatAlertsDontFitMessage,
  weekOffLimitError,
  type AttendanceConfigDoc,
  type AttendanceConfigForm,
} from "@/lib/api/attendance-config";
import { ApiError } from "@/lib/api/api-client";
import { approvalWindowValidationError, configuredApprovalWindowMode } from "@/lib/api/approval-window";
import { resubmissionAttemptsError } from "@/lib/approval/resubmission-attempts";
import { If2Toast, type ToastState } from "@/components/accounts/if2-toast";
import { AttendanceConfigEdit } from "./attendance-config-edit";
import { AttendanceFormBuilder } from "./attendance-form-builder";
import { validateAttendanceVisibility } from "@/lib/attendance/visibility";
import { Allow } from "@/components/auth/allow";
import { useAuth } from "@/lib/auth/auth-context";
import { canManageModules } from "@/lib/auth/permissions";
import { validateRejectionReasons } from "@/lib/approval/rejection-reasons";

interface Props {
  projectId: string;
  projectName: string;
  modulesHref?: string;
}

type EditorTarget = { mode: "create" } | { mode: "edit"; configId: string };

type StepId = "configuration" | "forms" | "review";
type FormErrors = Partial<Record<AttendanceFormType, string | null>>;
type FormSaving = Partial<Record<AttendanceFormType, boolean>>;
type FormValidation = Partial<Record<AttendanceFormType, string[]>>;

const EMPTY_FORM_ERRORS: FormErrors = { "check-in": null, "check-out": null };

export function AttendanceConfigPage({ projectId, projectName, modulesHref }: Props) {
  const [configs, setConfigs] = useState<AttendanceConfigDoc[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [target, setTarget] = useState<EditorTarget | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const { user } = useAuth();
  const manageModules = canManageModules(user, "attendance");

  const loadList = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [nextConfigs, nextDesignations] = await Promise.all([
        attendanceConfigService.list(projectId),
        designationService.listByProject(projectId),
      ]);
      setConfigs(nextConfigs);
      setDesignations(nextDesignations);
    } catch (err) {
      setLoadError(formatApiError(err, "Failed to load attendance configurations"));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (!target) void loadList();
  }, [loadList, target]);

  if (target) {
    return (
      <AttendanceConfigEditor
        key={target.mode === "edit" ? target.configId : "new"}
        projectId={projectId}
        projectName={projectName}
        target={target}
        onBack={() => setTarget(null)}
        onSaved={() => void loadList()}
      />
    );
  }

  return (
    <>
      <AttendanceConfigList
        configs={configs}
        designations={designations}
        loading={loading}
        error={loadError}
        modulesHref={modulesHref}
        canCreate={manageModules}
        onRetry={() => void loadList()}
        onCreate={() => setTarget({ mode: "create" })}
        onEdit={(configId) => setTarget({ mode: "edit", configId })}
        onUnavailable={(action) =>
          setToast({
            message: `${action} is not supported by the current attendance API yet.`,
            type: "error",
          })
        }
      />
      <If2Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

function AttendanceConfigEditor({
  projectId,
  projectName,
  target,
  onBack,
  onSaved,
}: Props & {
  target: EditorTarget;
  onBack: () => void;
  onSaved: () => void;
}) {
  const [step, setStep] = useState<StepId>("configuration");
  const [form, setForm] = useState<AttendanceConfigForm | null>(null);
  const [saved, setSaved] = useState<AttendanceConfigForm | null>(null);
  const [exists, setExists] = useState(false);
  const [configId, setConfigId] = useState(target.mode === "edit" ? target.configId : "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [activating, setActivating] = useState(false);
  const [featureConfig, setFeatureConfig] = useState<FeatureConfigDto | null>(null);
  const [featureWizard, setFeatureWizard] = useState<FeatureWizardDocument | null>(null);

  const [schemas, setSchemas] = useState<Record<AttendanceFormType, UdfSchemaField[]>>({
    "check-in": [],
    "check-out": [],
  });
  const [savedSchemas, setSavedSchemas] = useState<Record<AttendanceFormType, UdfSchemaField[]>>({
    "check-in": [],
    "check-out": [],
  });
  const [formErrors, setFormErrors] = useState<FormErrors>(EMPTY_FORM_ERRORS);
  const [formSaving, setFormSaving] = useState<FormSaving>({});
  const [formValidation, setFormValidation] = useState<FormValidation>({});
  const { user } = useAuth();
  const manageModules = canManageModules(user, "attendance");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      if (target.mode === "create") {
        const [nextFeatureConfig, nextFeatureWizard] = await Promise.all([
          featureConfigService.getRawByProject(projectId),
          featureWizardService.getByProject(projectId),
        ]);
        const next = docToForm(null);
        setForm(next);
        setSaved(next);
        setExists(false);
        setConfigId("");
        setFeatureConfig(nextFeatureConfig);
        setFeatureWizard(nextFeatureWizard);
        setSchemas({ "check-in": [], "check-out": [] });
        setSavedSchemas({ "check-in": [], "check-out": [] });
        return;
      }

      const doc = await attendanceConfigService.getById(target.configId);
      const nextConfigId = doc?._id ?? doc?.id ?? target.configId;
      const [checkInSchema, checkOutSchema, nextFeatureConfig, nextFeatureWizard] =
        await Promise.all([
        attendanceFormSchemaService.get(projectId, "check-in", undefined, {
          attendanceConfigId: nextConfigId,
        }),
        attendanceFormSchemaService.get(projectId, "check-out", undefined, {
          attendanceConfigId: nextConfigId,
        }),
        featureConfigService.getRawByProject(projectId),
        featureWizardService.getByProject(projectId),
      ]);
      const next = docToForm(doc);
      setForm(next);
      setSaved(next);
      setExists(Boolean(doc));
      setConfigId(nextConfigId);
      setFeatureConfig(nextFeatureConfig);
      setFeatureWizard(nextFeatureWizard);
      setSchemas({
        "check-in": checkInSchema?.fields ?? [],
        "check-out": checkOutSchema?.fields ?? [],
      });
      setSavedSchemas({
        "check-in": checkInSchema?.fields ?? [],
        "check-out": checkOutSchema?.fields ?? [],
      });
    } catch (err) {
      setLoadError(formatApiError(err, "Failed to load attendance configuration"));
    } finally {
      setLoading(false);
    }
  }, [projectId, target]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!form?.checkOutEnabled) {
      setFormValidation((prev) => ({ ...prev, "check-out": [] }));
      setFormErrors((prev) => ({ ...prev, "check-out": null }));
    }
  }, [form?.checkOutEnabled]);

  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(saved),
    [form, saved],
  );

  const configComplete = exists && !dirty && Object.keys(errors).length === 0;
  const remarksRequired = Boolean(form?.remarksEnabled);
  const checkInComplete = savedSchemas["check-in"].length > 0;
  const checkOutRequired = form?.checkOutEnabled ?? true;
  const checkOutComplete = !checkOutRequired || savedSchemas["check-out"].length > 0;
  const formsComplete = checkInComplete && checkOutComplete;
  const onboardingComplete = isWizardFlowComplete(featureWizard, "onboarding");
  const attendanceFlow = getWizardFlow(featureWizard, "attendance");
  const storeFlowComplete = isWizardFlowComplete(featureWizard, "store");
  const attendanceWizardComplete = isWizardFlowComplete(featureWizard, "attendance");
  const attendanceModuleActive = Boolean(
    featureConfig?.modules.find((module) => module.key === "attendance")?.isActive,
  );
  const reviewReady =
    configComplete && formsComplete && onboardingComplete && attendanceWizardComplete;

  const stepItems: Array<{ id: StepId; title: string; complete: boolean; available: boolean }> = [
    {
      id: "configuration",
      title: "Configuration",
      complete: configComplete,
      available: true,
    },
    {
      id: "forms",
      title: "Form Builder",
      complete: formsComplete,
      available: exists,
    },
    {
      id: "review",
      title: "Review & Activate",
      complete: false,
      available: reviewReady,
    },
  ];

  const handleChange = useCallback(
    <K extends keyof AttendanceConfigForm>(key: K, value: AttendanceConfigForm[K]) => {
      setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
      setErrors((prev) => {
        if (Object.keys(prev).length === 0) return prev;
        return {};
      });
    },
    [],
  );

  const handleDiscard = useCallback(() => {
    setForm(saved);
    setErrors({});
  }, [saved]);

  const handleSaveConfiguration = useCallback(async () => {
    if (!manageModules) {
      setToast({
        message: "You do not have permission to change module configuration.",
        type: "error",
      });
      return false;
    }
    if (!form) return false;
    const validation = validateConfig(form);
    if (Object.keys(validation).length > 0) {
      setErrors(validation);
      setToast({ message: "Please fix the highlighted fields", type: "error" });
      return false;
    }
    setErrors({});
    setSaving(true);
    try {
      if (form.randomAttendanceEnabled && form.randomAttendanceAudience === "SELECTED") {
        const rows = await attendanceConfigService.checkRandomAttendanceEmployees(
          projectId,
          parseEmployeeCodes(form.randomAttendanceEmployeeCodes),
          form.applicableDesignations,
        );
        if (rows.some((row) => isBlockedEmployeeCode(row, form.randomAttendanceSavedEmployeeCodes))) {
          setErrors({ randomAttendanceEmployeeCodes: "Fix or remove the codes marked in red." });
          setToast({ message: "Please fix the highlighted fields", type: "error" });
          return false;
        }
      }
      if (exists) {
        if (configId) {
          const doc = await attendanceConfigService.updateById(configId, form);
          const next = docToForm(doc);
          setForm(next);
          setSaved(next);
          setConfigId(next.id ?? configId);
        } else {
          const doc = await attendanceConfigService.update(projectId, form);
          const next = docToForm(doc);
          setForm(next);
          setSaved(next);
        }
      } else {
        const doc = await attendanceConfigService.create(projectId, form);
        const next = docToForm(doc);
        setForm(next);
        setSaved(next);
        setConfigId(next.id ?? "");
        setExists(true);
      }
      const [nextFeatureWizard, nextFeatureConfig] = await Promise.all([
        featureWizardService.getByProject(projectId),
        featureConfigService.getRawByProject(projectId),
      ]);
      setFeatureWizard(nextFeatureWizard);
      setFeatureConfig(nextFeatureConfig);
      onSaved();
      setToast({ message: "Attendance configuration saved", type: "success" });
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const conflictingIds = Array.isArray(err.details?.conflictingDesignationIds)
          ? err.details.conflictingDesignationIds.map(String).filter(Boolean)
          : [];
        if (conflictingIds.length > 0) {
          setErrors((prev) => ({
            ...prev,
            applicableDesignations: conflictingIds.join(","),
          }));
        }
      }
      setToast({ message: formatApiError(err, "Failed to save"), type: "error" });
      return false;
    } finally {
      setSaving(false);
    }
  }, [configId, exists, form, manageModules, onSaved, projectId]);

  function handleSchemaChange(formType: AttendanceFormType, nextFields: UdfSchemaField[]) {
    setSchemas((prev) => ({ ...prev, [formType]: nextFields }));
    setFormValidation((prev) => ({ ...prev, [formType]: [] }));
    setFormErrors((prev) => ({ ...prev, [formType]: null }));
  }

  async function handleSchemaSave(formType: AttendanceFormType) {
    if (formType === "check-out" && !checkOutRequired) {
      return;
    }
    const fields = normalizeStaticOptionMultiple(schemas[formType]);
    const validation = validateAttendanceSchema(fields, {
      remarksRequired,
    });
    validation.push(...validateAttendanceVisibility(fields, remarksRequired, savedSchemas[formType]));
    if (validation.length > 0) {
      setFormValidation((prev) => ({ ...prev, [formType]: validation }));
      return;
    }

    setFormValidation((prev) => ({ ...prev, [formType]: [] }));
    setFormSaving((prev) => ({ ...prev, [formType]: true }));
    setFormErrors((prev) => ({ ...prev, [formType]: null }));

    try {
      await attendanceFormSchemaService.save(formType, {
        projectId,
        ...(configId ? { attendanceConfigId: configId } : {}),
        fields,
      });
      setSchemas((prev) => ({ ...prev, [formType]: fields }));
      setSavedSchemas((prev) => ({ ...prev, [formType]: fields }));
      const [nextFeatureWizard, nextFeatureConfig] = await Promise.all([
        featureWizardService.getByProject(projectId),
        featureConfigService.getRawByProject(projectId),
      ]);
      setFeatureWizard(nextFeatureWizard);
      setFeatureConfig(nextFeatureConfig);
      setToast({
        message: `${labelForFormType(formType)} form schema saved`,
        type: "success",
      });
    } catch (err) {
      setFormErrors((prev) => ({
        ...prev,
        [formType]: formatApiError(err, `Failed to save ${labelForFormType(formType)} form`),
      }));
    } finally {
      setFormSaving((prev) => ({ ...prev, [formType]: false }));
    }
  }

  async function handleActivate() {
    if (!reviewReady) {
      setToast({
        message: activationBlockReason({
          onboardingComplete,
          attendanceWizardComplete,
          storeFlowComplete,
          geoFencingEnabled: Boolean(form?.types.some((type) => type.geoFenced)),
        }),
        type: "error",
      });
      return;
    }

    setActivating(true);
    try {
      await attendanceConfigService.activate(projectId);
      const [nextFeatureWizard, nextFeatureConfig] = await Promise.all([
        featureWizardService.getByProject(projectId),
        featureConfigService.getRawByProject(projectId),
      ]);
      setFeatureWizard(nextFeatureWizard);
      setFeatureConfig(nextFeatureConfig);
      setToast({ message: "Attendance module activated successfully", type: "success" });
    } catch (err) {
      setToast({
        message: formatApiError(err, "Module could not be activated"),
        type: "error",
      });
    } finally {
      setActivating(false);
    }
  }

  if (loading) {
    return (
      <div className="att-config-page">
        <div className="edit-skeleton">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-section" />
          ))}
        </div>
      </div>
    );
  }

  if (loadError || !form) {
    return (
      <div className="att-config-page">
        <div className="config-load-error">
          <p>{loadError ?? "Configuration unavailable."}</p>
          <button className="btn btn-secondary btn-sm" onClick={() => void load()}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="att-config-page">
        <button className="att-editor-back" type="button" onClick={onBack}>
          <ChevronLeft size={16} />
          Back to Configurations
        </button>
        <div className="att-setup-shell">
          <div className="att-setup-stepper">
            {stepItems.map((item, index) => (
              <button
                key={item.id}
                type="button"
                className={`att-setup-stepper__item${step === item.id ? " active" : ""}${
                  item.complete ? " complete" : ""
                }`}
                onClick={() => item.available && setStep(item.id)}
                disabled={!item.available}
              >
                <span className="att-setup-stepper__index">
                  {item.complete ? "✓" : index + 1}
                </span>
                <span className="att-setup-stepper__label">{item.title}</span>
              </button>
            ))}
          </div>

          {step === "configuration" ? (
            <div className="att-setup-panel">
              <AttendanceConfigEdit
                projectId={projectId}
                projectName={projectName}
                form={form}
                errors={errors}
                dirty={dirty}
                saving={saving}
                readOnly={!manageModules}
                onChange={handleChange}
                onSave={() => void handleSaveConfiguration()}
                onDiscard={handleDiscard}
              />
              <div className="att-setup-panel__footer">
                <div className="att-setup-panel__footerCopy">
                  Save the attendance configuration before defining check-in and check-out forms.
                  {!form.checkOutEnabled
                    ? " Check-out is disabled, so only the check-in form will be required."
                    : ""}
                </div>
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    const ok = await handleSaveConfiguration();
                    if (ok) setStep("forms");
                  }}
                  disabled={saving || !manageModules}
                >
                  Save & Continue to Form Builder
                </button>
              </div>
            </div>
          ) : null}

          {step === "forms" ? (
            <div className="att-setup-panel">
              <div className="att-form-tabs">
                {(["check-in", "check-out"] as AttendanceFormType[])
                  .filter((formType) => formType === "check-in" || checkOutRequired)
                  .map((formType) => (
                  <button
                    key={formType}
                    type="button"
                    className={`att-form-tabs__chip${
                      schemas[formType].length > 0 ? " saved" : ""
                    }`}
                    onClick={() => setFormValidation((prev) => ({ ...prev, [formType]: [] }))}
                  >
                    {labelForFormType(formType)}
                    <span>{savedSchemas[formType].length} fields</span>
                  </button>
                  ))}
              </div>

              <AttendanceFormBuilder
                projectId={projectId}
                formType="check-in"
                title="Check-In Form"
                fields={schemas["check-in"]}
                savedFields={savedSchemas["check-in"]}
                loading={false}
                saving={Boolean(formSaving["check-in"])}
                requirements={{ remarksRequired }}
                error={formErrors["check-in"] ?? null}
                validationErrors={formValidation["check-in"] ?? []}
                onChange={(fields) => handleSchemaChange("check-in", fields)}
                onSave={() => void handleSchemaSave("check-in")}
              />

              {checkOutRequired ? (
                <AttendanceFormBuilder
                  projectId={projectId}
                  formType="check-out"
                  title="Check-Out Form"
                  fields={schemas["check-out"]}
                  savedFields={savedSchemas["check-out"]}
                  loading={false}
                  saving={Boolean(formSaving["check-out"])}
                  requirements={{ remarksRequired }}
                  error={formErrors["check-out"] ?? null}
                  validationErrors={formValidation["check-out"] ?? []}
                  onChange={(fields) => handleSchemaChange("check-out", fields)}
                  onSave={() => void handleSchemaSave("check-out")}
                />
              ) : (
                <div className="att-form-skip-card">
                  <strong>Check-Out form not required</strong>
                  <p>
                    Check-out is disabled in attendance configuration, so this schema step is
                    skipped automatically.
                  </p>
                </div>
              )}

              <div className="att-setup-panel__footer">
                <div className="att-setup-panel__footerCopy">
                  Each form schema must satisfy the attendance rules for remarks.
                </div>
                <button
                  className="btn btn-primary"
                  onClick={() => setStep("review")}
                  disabled={!formsComplete}
                >
                  Continue to Review
                </button>
              </div>
            </div>
          ) : null}

          {step === "review" ? (
            <div className="att-review">
              <div className="att-review__head">
                <div className="page-eyebrow">Step 3</div>
                <h2 className="page-title">Review & Activate</h2>
                <p className="page-desc">
                  Confirm the attendance setup is complete, then activate the module for this
                  project.
                </p>
              </div>

              <div className="att-review__grid">
                <ReviewCard
                  title="Configuration"
                  status={configComplete ? "Complete" : exists ? "Unsaved changes" : "Missing"}
                  tone={configComplete ? "success" : "warning"}
                  details={[
                    `${form.types.length} attendance types configured`,
                    remarksRequired ? "Remarks enabled" : "Remarks disabled",
                    form.types.some((type) => type.geoFenced)
                      ? storeFlowComplete
                        ? "Store flow complete for geo-fencing"
                        : "Store flow incomplete for geo-fencing"
                      : "Geo-fencing not enabled",
                  ]}
                />
                <ReviewCard
                  title="Check-In Form"
                  status={checkInComplete ? "Ready" : "Missing"}
                  tone={checkInComplete ? "success" : "warning"}
                  details={[
                    `${savedSchemas["check-in"].length} fields saved`,
                    remarksRequired ? 'Requires "remarks"' : "No mandatory remarks field",
                  ]}
                />
                <ReviewCard
                  title="Check-Out Form"
                  status={!checkOutRequired ? "Skipped" : checkOutComplete ? "Ready" : "Missing"}
                  tone={!checkOutRequired || checkOutComplete ? "success" : "warning"}
                  details={[
                    !checkOutRequired
                      ? "Check-out disabled in configuration"
                      : `${savedSchemas["check-out"].length} fields saved`,
                    !checkOutRequired
                      ? "No check-out schema required"
                      : remarksRequired
                        ? 'Requires "remarks"'
                        : "No mandatory remarks field",
                    !checkOutRequired ? "Wizard auto-completes this step" : "Photo fields optional",
                  ]}
                />
              </div>

              <div className="att-review__callout">
                Module activation is only available after configuration plus all required
                attendance form schemas are saved successfully.
              </div>

              <div className="att-review__wizardGrid">
                <WizardFlowCard
                  title="Onboarding Flow"
                  flow={getWizardFlow(featureWizard, "onboarding")}
                />
                <WizardFlowCard
                  title="Attendance Flow"
                  flow={attendanceFlow}
                />
                <WizardFlowCard
                  title="Store Flow"
                  flow={getWizardFlow(featureWizard, "store")}
                />
              </div>

              <div className="att-review__callout">
                {attendanceModuleActive
                  ? "Attendance is already active for this project."
                  : activationBlockReason({
                      onboardingComplete,
                      attendanceWizardComplete,
                      storeFlowComplete,
                      geoFencingEnabled: Boolean(form.types.some((type) => type.geoFenced)),
                    })}
              </div>

              <div className="att-setup-panel__footer">
                <div className="att-setup-panel__footerCopy">
                  {attendanceModuleActive
                    ? "Attendance is already active. You can still review the wizard state above."
                    : reviewReady
                      ? "Everything is in place. You can activate attendance now."
                      : "Finish the required wizard steps before activating the attendance module."}
                </div>
                <Allow adminOnly>
                  <button
                    className="btn btn-primary"
                    onClick={() => void handleActivate()}
                    disabled={!reviewReady || activating || attendanceModuleActive}
                  >
                    {attendanceModuleActive
                      ? "Attendance Already Active"
                      : activating
                        ? "Activating…"
                        : "Activate Attendance Module"}
                  </button>
                </Allow>
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <If2Toast toast={toast} onDismiss={() => setToast(null)} />
    </>
  );
}

function AttendanceConfigList({
  configs,
  designations,
  loading,
  error,
  modulesHref,
  canCreate = true,
  onRetry,
  onCreate,
  onEdit,
  onUnavailable,
}: {
  configs: AttendanceConfigDoc[];
  designations: Designation[];
  loading: boolean;
  error: string | null;
  modulesHref?: string;
  canCreate?: boolean;
  onRetry: () => void;
  onCreate: () => void;
  onEdit: (configId: string) => void;
  onUnavailable: (action: string) => void;
}) {
  const designationNameById = useMemo(
    () => new Map(designations.map((designation) => [designation.id, designation.name] as const)),
    [designations],
  );

  if (loading) {
    return (
      <div className="att-config-page">
        <div className="edit-skeleton">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton-section" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="att-config-page">
        <div className="config-load-error">
          <p>{error}</p>
          <button className="btn btn-secondary btn-sm" onClick={onRetry}>
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="att-config-page">
      <div className="att-config-list-head">
        <div>
          <p className="page-eyebrow">Attendance Module</p>
          <h1 className="page-title">Attendance Configurations</h1>
          <p className="page-desc">
            Manage multiple attendance configurations for different designations.
          </p>
        </div>
        {modulesHref ? (
          <Link href={modulesHref} className="att-back-modules">
            <ChevronLeft size={16} />
            Back to Modules
          </Link>
        ) : null}
      </div>

      <div className="att-config-list">
        {configs.map((config, index) => {
          const configId = config._id ?? config.id ?? "";
          const assignedIds = Array.isArray(config.applicableDesignations)
            ? config.applicableDesignations
            : [];
          const assignedNames = assignedIds
            .map((id) => designationNameById.get(id) ?? id)
            .filter(Boolean);
          const title =
            config.name?.trim() ||
            (assignedNames[0] ? `${assignedNames[0]} Config` : "Legacy Attendance Config");
          const subtitle =
            assignedNames.length > 0
              ? summarizeNames(assignedNames)
              : "No designations assigned";

          return (
            <div className="att-config-card" key={configId || index}>
              <div className="att-config-card__number">{index + 1}</div>
              <button
                className="att-config-card__main"
                type="button"
                onClick={() => configId && onEdit(configId)}
                disabled={!configId}
              >
                <strong>{title}</strong>
                <span>{subtitle}</span>
              </button>
              <div className="att-config-card__actions">
                <button
                  className="att-card-action"
                  type="button"
                  title="Clone is not supported yet"
                  onClick={() => onUnavailable("Clone")}
                >
                  <Copy size={15} />
                  Clone
                </button>
                <button
                  className="att-card-action"
                  type="button"
                  onClick={() => configId && onEdit(configId)}
                  disabled={!configId}
                >
                  <FilePenLine size={15} />
                  Edit
                </button>
                <button
                  className="att-card-action danger"
                  type="button"
                  title="Delete is not supported yet"
                  onClick={() => onUnavailable("Delete")}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          );
        })}

        {configs.length === 0 ? (
          <div className="att-empty-list">
            No attendance configurations found. Add one to get started.
          </div>
        ) : null}

        {canCreate ? (
          <button className="att-add-config" type="button" onClick={onCreate}>
            <Plus size={22} />
            Add New Configuration
          </button>
        ) : (
          <div className="att-empty-list">
            You do not have permission to create or change attendance configuration.
          </div>
        )}
      </div>
    </div>
  );
}

function summarizeNames(names: string[]): string {
  if (names.length <= 3) return names.join(", ");
  return `${names.slice(0, 3).join(", ")} +${names.length - 3} more`;
}

function activationBlockReason({
  onboardingComplete,
  attendanceWizardComplete,
  storeFlowComplete,
  geoFencingEnabled,
}: {
  onboardingComplete: boolean;
  attendanceWizardComplete: boolean;
  storeFlowComplete: boolean;
  geoFencingEnabled: boolean;
}): string {
  if (!onboardingComplete) {
    return "Complete onboarding setup before activating attendance.";
  }
  if (geoFencingEnabled && !storeFlowComplete) {
    return "Complete the store flow before activating geo-fenced attendance.";
  }
  if (!attendanceWizardComplete) {
    return "Complete the attendance wizard steps before activating the module.";
  }
  return "Everything is in place. You can activate attendance now.";
}

function labelForFormType(formType: AttendanceFormType): string {
  return formType === "check-in" ? "Check-In" : "Check-Out";
}

function validateConfig(form: AttendanceConfigForm): Record<string, string> {
  const errors: Record<string, string> = {};
  const monthlyApproval = configuredApprovalWindowMode(form.regApprovalWindowDraft, form.regApprovalWindowSaved) === "Monthly";
  if (form.regularizationEnabled && form.regApprovalEnabled) {
    const approvalWindowError = approvalWindowValidationError(form.regApprovalWindowDraft);
    if (approvalWindowError) errors.regApprovalWindowDraft = approvalWindowError;
  }
  const retryError = resubmissionAttemptsError(form.regMaximumResubmissionAttempts);
  if (retryError) errors.regMaximumResubmissionAttempts = retryError;

  if (form.types.some((t) => t.geoFenced)) {
    if (form.geoFenceRadius < 10 || form.geoFenceRadius > 5000) {
      errors.geoFenceRadius = "Radius must be between 10 and 5000 metres.";
    }
  }

  if (form.workingHoursEnabled) {
    if (form.presentThresholdHrs <= 0 || form.presentThresholdHrs > 24) {
      errors.presentThresholdHrs = "Present hours must be between 0 and 24.";
    }
    if (form.absentThresholdHrs <= 0 || form.absentThresholdHrs > 24) {
      errors.absentThresholdHrs = "Absent hours must be between 0 and 24.";
    }
    if (
      form.halfDayMinHrs <= 0 ||
      form.halfDayMaxHrs > 24 ||
      form.halfDayMinHrs >= form.halfDayMaxHrs
    ) {
      errors.halfDay = "Half-day range must be valid (min < max, within 0–24).";
    }
  }

  if (form.regularizationEnabled) {
    if (form.regWindowType === "Days") {
      if (form.regTminusDays < 1 || form.regTminusDays > 90) {
        errors.regTminusDays = "Days must be between 1 and 90.";
      }
    } else if (
      !Number.isInteger(form.regDateFrom) ||
      !Number.isInteger(form.regDateTo) ||
      form.regDateFrom < 1 ||
      form.regDateFrom > 31 ||
      form.regDateTo < 1 ||
      form.regDateTo > 31
    ) {
      errors.regDateRange = "Day of month must be a whole number between 1 and 31.";
    }

    if (form.regMaxRequestsEnabled && form.regMaxRequestCount < 1) {
      errors.regMaxRequestCount = "Max requests must be at least 1.";
    }

    if (
      form.regApprovalEnabled && !monthlyApproval &&
      form.approvalLevels.filter((level) => level.designationId.trim()).length === 0
    ) {
      errors.approvalLevels = "Add at least one approval level.";
    }

    // Also flag any levels where no designation was selected
    if (
      form.regApprovalEnabled && !monthlyApproval &&
      form.approvalLevels.some((level) => !level.designationId.trim())
    ) {
      errors.approvalLevels = "All approval levels must have a designation selected.";
    }

    // INF2-2569: attendance-type approval routes through the Regularization approval
    // flow, so enabling it without a configured chain would strand entries as Pending
    // with no approver — and a pending day does not count in reports or leave accrual.
    if (
      form.types.some((t) => t.active && t.approvalRequired) &&
      (!form.regApprovalEnabled ||
        form.approvalLevels.filter((level) => level.designationId.trim()).length === 0)
    ) {
      errors.approvalLevels =
        "Approval is enabled for one or more attendance types. Turn on the Regularization approval flow and add at least one approval level.";
    }

    if (form.regApprovalEnabled && monthlyApproval) {
      const approvers = form.regMonthlyApprovalHierarchy ?? form.approvalLevels.map((level) => level.designationId);
      if (!approvers.length || approvers.some((id) => !id.trim())) {
        errors.regMonthlyApprovalHierarchy = "Select a designation for each monthly level, with at least one level.";
      }
    }

    if (form.regApprovalEnabled && !monthlyApproval) {
      form.approvalLevels.forEach((level, index) => {
        const days = Number(level.autoActionDays);
        // A level with no auto action still has days while the next level waits to take over.
        const hasWait =
          level.autoAction !== "None" || form.approvalLevels[index + 1]?.takeOverFromPreviousLevel === true;
        if (
          hasWait &&
          (!Number.isInteger(days) || days < 0 || days > REGULARIZATION_AUTO_ACTION_MAX_DAYS)
        ) {
          errors[`approvalLevels.${index}.autoActionDays`] =
            `Level ${index + 1}: days must be a whole number between 0 and ${REGULARIZATION_AUTO_ACTION_MAX_DAYS}.`;
        }
      });
    }

    const regReasonError = validateReasonOptions(form.regReasonOptions, "Regularization");
    if (regReasonError) {
      errors.regReasonOptions = regReasonError;
    }

    const [rejectionReasonError] = validateRejectionReasons(form.rejectionReasons);
    if (rejectionReasonError) {
      errors.rejectionReasons = rejectionReasonError;
    }
  }

  if (
    form.imageRecognitionEnabled &&
    form.groomingResultEnabled &&
    form.groomingChecks.length === 0
  ) {
    errors.groomingChecks = "Select at least one check, or turn off the Pass/Fail result.";
  }

  const weekOffMaxError = weekOffLimitError(form);
  if (weekOffMaxError) errors.weekOffMax = weekOffMaxError;

  if (form.randomAttendanceEnabled) {
    if (form.randomAttendanceTiming === "AFTER_CHECK_IN") {
      if (!isValidHoursAfterCheckIn(form.randomAttendanceHoursAfterCheckIn)) {
        errors.randomAttendanceHoursAfterCheckIn = `Enter whole hours from 1 to ${RANDOM_ATTENDANCE_MAX_HOURS_AFTER_CHECK_IN}.`;
      }
    } else {
      const fromMinutes = parseTimeToMinutes(form.randomAttendanceFromTime);
      const tillMinutes = parseTimeToMinutes(form.randomAttendanceTillTime);

      if (fromMinutes === null || tillMinutes === null) {
        errors.randomAttendanceTimeWindow = "From and till time are required in HH:mm format.";
      } else if (tillMinutes <= fromMinutes) {
        errors.randomAttendanceTimeWindow = "Till time must be after from time.";
      }

      if (
        form.randomAttendanceMaxNotificationsPerDay < 1 ||
        form.randomAttendanceMaxNotificationsPerDay > 10
      ) {
        errors.randomAttendanceMaxNotificationsPerDay =
          "Max notifications per day must be between 1 and 10.";
      }
    }

    if (
      form.randomAttendanceAudience === "SELECTED" &&
      parseEmployeeCodes(form.randomAttendanceEmployeeCodes).length === 0
    ) {
      errors.randomAttendanceEmployeeCodes = "Add at least one employee code.";
    }

    if (
      form.randomAttendanceResponseWindowMinutes < 5 ||
      form.randomAttendanceResponseWindowMinutes > 60
    ) {
      errors.randomAttendanceResponseWindowMinutes =
        "Response window must be between 5 and 60 minutes.";
    }

    const repeatCount = form.randomAttendanceRepeatAlertCount;
    const repeatInterval = form.randomAttendanceRepeatIntervalMinutes;
    if (!Number.isInteger(repeatCount) || repeatCount < 1 || repeatCount > 10) {
      errors.randomAttendanceRepeatAlertCount = "Enter a whole number from 1 to 10.";
    }
    if (!Number.isInteger(repeatInterval) || repeatInterval < 1 || repeatInterval > 60) {
      errors.randomAttendanceRepeatIntervalMinutes = "Enter a whole number from 1 to 60.";
    }
    if (
      !errors.randomAttendanceRepeatAlertCount &&
      !errors.randomAttendanceRepeatIntervalMinutes &&
      !errors.randomAttendanceResponseWindowMinutes
    ) {
      const schedule = randomRepeatAlertSchedule(
        repeatCount,
        repeatInterval,
        form.randomAttendanceResponseWindowMinutes,
      );
      if (!schedule.fits) {
        errors.randomAttendanceRepeatAlerts = repeatAlertsDontFitMessage(
          schedule.maxThatFit,
          form.randomAttendanceResponseWindowMinutes,
          repeatInterval,
        );
      }
    }

    const missedReasonError = validateReasonOptions(
      form.randomMissedRegReasonOptions,
      "Missed random check",
    );
    if (missedReasonError) {
      errors.randomMissedRegReasonOptions = missedReasonError;
    } else if (
      form.randomMissedRegEnabled &&
      !form.randomMissedRegReasonOptions.some((reason) => reason.isActive ?? true)
    ) {
      errors.randomMissedRegReasonOptions =
        "Add at least one active reason to allow regularization for missed random checks.";
    }
  }

  return errors;
}

function validateReasonOptions(
  options: AttendanceConfigForm["regReasonOptions"],
  subject: string,
): string | null {
  let error: string | null = null;
  const seenReasonKeys = new Set<string>();
  const duplicateReasonKeys = new Set<string>();
  for (const reason of options) {
    const key = reason.key.trim();
    const label = reason.label.trim();
    if (!label) {
      error = `${subject} reason labels are required.`;
      break;
    }
    if (!key) {
      error = `${subject} reason keys are required.`;
      break;
    }
    if (!/^[a-z0-9_]+$/.test(key)) {
      error = `${subject} reason keys can use only lowercase letters, numbers, and underscores.`;
      break;
    }
    if (seenReasonKeys.has(key)) {
      duplicateReasonKeys.add(key);
    }
    seenReasonKeys.add(key);
  }
  if (duplicateReasonKeys.size > 0) {
    error = `Duplicate ${subject.toLowerCase()} reason key: ${Array.from(duplicateReasonKeys).join(", ")}`;
  }
  return error;
}

function parseTimeToMinutes(value: string): number | null {
  if (!/^\d{2}:\d{2}$/.test(value)) return null;
  const [hoursText, minutesText] = value.split(":");
  const hours = Number(hoursText);
  const minutes = Number(minutesText);
  if (!Number.isInteger(hours) || !Number.isInteger(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function validateAttendanceSchema(
  fields: UdfSchemaField[],
  rules: { remarksRequired: boolean },
): string[] {
  const errors: string[] = [];
  const keys = new Set<string>();
  const orders = new Set<number>();

  if (fields.length === 0) {
    errors.push("Add at least one field before saving this form.");
    return errors;
  }

  fields.forEach((field, index) => {
    const fieldKey = field.fieldKey.trim();
    const label = field.label.trim();
    const order = field.order ?? index + 1;

    if (!fieldKey) errors.push(`Field ${index + 1}: field key is required.`);
    if (!label) errors.push(`Field ${index + 1}: label is required.`);

    if (fieldKey) {
      if (keys.has(fieldKey)) errors.push(`Duplicate field key: ${fieldKey}`);
      keys.add(fieldKey);
    }

    if (orders.has(order)) errors.push(`Duplicate order value: ${order}`);
    orders.add(order);

    const config =
      field.config && typeof field.config === "object"
        ? (field.config as Record<string, unknown>)
        : {};

    if (field.type === "DROPDOWN" || field.type === "SELECT") {
      const options = Array.isArray(config.options) ? config.options : [];
      if (options.length === 0) {
        errors.push(`${label || fieldKey}: add at least one option.`);
      }
    }

    if (field.type === "API_SELECT") {
      if (!String(config.sourceKey ?? "").trim()) {
        errors.push(`${label || fieldKey}: source key is required.`);
      }
      if (!String(config.labelKey ?? "").trim()) {
        errors.push(`${label || fieldKey}: label key is required.`);
      }
      if (!String(config.valueKey ?? "").trim()) {
        errors.push(`${label || fieldKey}: value key is required.`);
      }
    }
  });

  if (rules.remarksRequired && !keys.has("remarks")) {
    errors.push('This form must include a field with fieldKey "remarks".');
  }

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

function ReviewCard({
  title,
  status,
  tone,
  details,
}: {
  title: string;
  status: string;
  tone: "success" | "warning";
  details: string[];
}) {
  return (
    <div className={`att-review__card ${tone}`}>
      <div className="att-review__cardHead">
        <strong>{title}</strong>
        <span>{status}</span>
      </div>
      <ul className="att-review__list">
        {details.map((detail) => (
          <li key={detail}>{detail}</li>
        ))}
      </ul>
    </div>
  );
}

function WizardFlowCard({
  title,
  flow,
}: {
  title: string;
  flow: FeatureWizardDocument["flows"][number] | null;
}) {
  const steps = flow?.steps ?? [];
  const completed = steps.filter((step) => step.status === "COMPLETED").length;
  const total = steps.length;

  return (
    <div className="att-review__flowCard">
      <div className="att-review__flowHead">
        <strong>{title}</strong>
        <span>
          {completed}/{total || 0} complete
        </span>
      </div>
      <div className="att-review__flowSteps">
        {steps.length === 0 ? (
          <div className="att-review__flowStep pending">No flow data available</div>
        ) : (
          steps.map((step, index) => {
            const previousDone = steps
              .slice(0, index)
              .every((item) => item.status === "COMPLETED");
            const className =
              step.status === "COMPLETED"
                ? "completed"
                : previousDone
                  ? "active"
                  : "blocked";
            return (
              <div key={step.key} className={`att-review__flowStep ${className}`}>
                <span className="att-review__flowDot">
                  {step.status === "COMPLETED" ? "✓" : index + 1}
                </span>
                <div>
                  <strong>{humanizeStepKey(step.key)}</strong>
                  <p>
                    {step.status === "COMPLETED"
                      ? "Completed"
                      : previousDone
                        ? "Current step"
                        : "Waiting for previous step"}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function humanizeStepKey(key: string): string {
  return key
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
