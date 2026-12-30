"use client";

import { useEffect, useState } from "react";
import type {
  ApprovalLevelForm,
  AttendanceConfigForm,
  AttendanceConfigDoc,
  AttendanceTypeForm,
  PhotoDirection,
  PhotoSource,
  RegWindowType,
  RegularizationAutoAction,
  RandomAttendanceAudience,
  RandomAttendanceTiming,
  RegularizationReasonOptionForm,
  ShiftAssignmentMode,
  WeekDay,
  WeekOffLimitPeriod,
} from "@/lib/api/attendance-config";
import {
  DEFAULT_MISSED_RANDOM_ATTENDANCE_REASON_OPTIONS,
  DEFAULT_RANDOM_ATTENDANCE_EXPIRED_MESSAGE,
  DEFAULT_REGULARIZATION_REASON_OPTIONS,
  GROOMING_CHECKS,
  REGULARIZATION_AUTO_ACTION_MAX_DAYS,
  normalizeTakeOver,
  attendanceConfigService,
  randomAlertsPerDay,
  randomRepeatAlertSchedule,
  repeatAlertsDontFitMessage,
  WEEKLY_OFF_TYPE,
  WEEK_DAYS,
  weekOffLimitError,
  weeklyOffNeedsBypass,
} from "@/lib/api/attendance-config";
import { designationService, type Designation } from "@/lib/api/designation-service";
import { ResubmissionAttemptsField } from "@/components/approval/resubmission-attempts-field";
import { RejectionReasonsSection } from "@/components/approval/rejection-reasons-section";
import { ApprovalWindowEditor } from "@/components/approval/approval-window-editor";
import { MonthlyApprovalHierarchy } from "@/components/approval/monthly-approval-hierarchy";
import { AfterCheckInSettings, SelectedEmployeesSettings } from "./random-attendance-targeting";
import { configuredApprovalWindowMode } from "@/lib/api/approval-window";

type ChangeFn = <K extends keyof AttendanceConfigForm>(
  key: K,
  value: AttendanceConfigForm[K],
) => void;

/** Form lists edited with the shared reason options table. */
type ReasonListKey = "regReasonOptions" | "randomMissedRegReasonOptions";

interface Props {
  projectId: string;
  projectName: string;
  form: AttendanceConfigForm;
  errors: Record<string, string>;
  dirty: boolean;
  saving: boolean;
  onChange: ChangeFn;
  onSave: () => void;
  onDiscard: () => void;
  /** When true, Save is disabled (no module-config:update). */
  readOnly?: boolean;
}

export function AttendanceConfigEdit({
  projectId,
  projectName,
  form,
  errors,
  dirty,
  saving,
  onChange,
  onSave,
  onDiscard,
  readOnly = false,
}: Props) {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    scope: true,
    basic: true,
  });
  const [addTypeModal, setAddTypeModal] = useState(false);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [configs, setConfigs] = useState<AttendanceConfigDoc[]>([]);

  useEffect(() => {
    designationService.listByProject(projectId).then(setDesignations).catch(() => {});
    attendanceConfigService.list(projectId).then(setConfigs).catch(() => {});
  }, [projectId]);

  const toggleSection = (id: string) =>
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));

  const anyGeoFenced = form.types.some((t) => !t.isBypassed && t.geoFenced);
  const irEnabledTypes = form.types.filter(
    (t) => !t.isBypassed && t.active && t.photoRequired && t.imageRecognitionEnabled,
  );
  const hasIrEnabledTypes = irEnabledTypes.length > 0;
  const randomEnabledTypes = form.types.filter(
    (t) => !t.isBypassed && t.active && t.randomAttendanceEnabled,
  );
  const activeTypeNames = form.types
    .filter((t) => t.active && t.name.trim())
    .map((t) => t.name.trim());
  const shiftAppliedTypeNames = activeTypeNames.filter(
    (name) => !form.shiftBypassAttendanceTypes.includes(name),
  );
  const storeShiftCopy = form.shiftAssignmentMode === "STORE_MASTER";
  const irGalleryWarning =
    form.imageRecognitionEnabled &&
    hasIrEnabledTypes &&
    (form.photoSource === "Gallery" || form.photoSource === "Both");
  const usedDesignations = new Map<string, string>();
  configs.forEach((config, index) => {
    const configId = config._id ?? config.id ?? "";
    if (configId && form.id && configId === form.id) return;
    const configName = config.name?.trim() || `Configuration ${index + 1}`;
    (config.applicableDesignations ?? []).forEach((designationId) => {
      usedDesignations.set(designationId, configName);
    });
  });

  function toggleApplicableDesignation(designationId: string) {
    const selected = form.applicableDesignations.includes(designationId);
    onChange(
      "applicableDesignations",
      selected
        ? form.applicableDesignations.filter((id) => id !== designationId)
        : [...form.applicableDesignations, designationId],
    );
  }

  return (
    <div className="att-config-page">
      <div className="page-header">
        <div>
          <p className="page-eyebrow">Attendance Module</p>
          <h1 className="page-title">Attendance Configuration</h1>
          <p className="page-desc">
            Configure check-in/out behaviour, attendance types, geo-fencing,
            photo capture, working hours, and regularization for {projectName}.
          </p>
        </div>
      </div>

      <Section
        id="scope"
        title="Configuration scope"
        description="Name and assigned designations"
        open={openSections.scope}
        onToggle={() => toggleSection("scope")}
      >
        <div className="section-inner">
          <FormGroup label="Configuration name">
            <input
              className="form-input"
              value={form.name}
              onChange={(e) => onChange("name", e.target.value)}
              placeholder="e.g. ISP Executive Config"
            />
          </FormGroup>
          <FieldError message={errors.name} />

          <div className="section-divider">Applicable designations</div>
          {designations.length > 0 ? (
            <div className="att-designation-grid">
              {designations.map((designation) => {
                const selected = form.applicableDesignations.includes(designation.id);
                const usedBy = usedDesignations.get(designation.id);
                const disabled = Boolean(usedBy && !selected);
                return (
                  <label
                    key={designation.id}
                    className={`att-designation-option${selected ? " selected" : ""}${
                      disabled ? " disabled" : ""
                    }${errors.applicableDesignations?.includes(designation.id) ? " conflict" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      disabled={disabled}
                      onChange={() => toggleApplicableDesignation(designation.id)}
                    />
                    <span>{designation.name}</span>
                    {usedBy ? <small>Assigned to {usedBy}</small> : null}
                  </label>
                );
              })}
            </div>
          ) : (
            <div className="flat-mode-note">
              No designations found for this project. You can save this as an unassigned
              configuration and assign designations later.
            </div>
          )}
          {form.applicableDesignations.length === 0 ? (
            <div className="flat-mode-note">
              This configuration has no assigned designations yet. Legacy project-level configs
              can stay unassigned during rollout.
            </div>
          ) : null}
          <FieldError
            message={
              errors.applicableDesignations &&
              !errors.applicableDesignations.includes("DESIGNATION")
                ? "One or more selected designations conflict with another active attendance configuration."
                : errors.applicableDesignations
            }
          />
        </div>
      </Section>

      <div className="module-banner">
        <div>
          <p className="setting-name">Enable attendance module</p>
          <p className="setting-hint">
            When off, attendance features are hidden from the app and web portal.
          </p>
        </div>
        <Toggle
          checked={form.isModuleEnabled}
          onChange={(v) => {
            onChange("isModuleEnabled", v);
            if (!v) onChange("requireCheckInToAccessModules", false);
          }}
        />
      </div>

      <div className="module-banner">
        <div>
          <p className="setting-name">Require check-in to access other modules</p>
          <p className="setting-hint">
            When on, field users can open Visit, Forms, Sales, and other mobile
            modules only after they check in today. Web portal is not affected.
          </p>
        </div>
        <Toggle
          checked={form.requireCheckInToAccessModules}
          onChange={(v) => onChange("requireCheckInToAccessModules", v)}
          disabled={!form.isModuleEnabled || !form.checkInEnabled}
        />
      </div>

      <Section
        id="basic"
        title="Basic settings"
        description="Module names and date field"
        open={openSections.basic}
        onToggle={() => toggleSection("basic")}
      >
        <div className="section-inner">
          <div className="form-row-2">
            <FormGroup label="Check-in module name">
              <div className="att-checkout-setting">
                <SettingRow
                  label="Enable check-in"
                  checked={form.checkInEnabled}
                  onChange={(v) => {
                    onChange("checkInEnabled", v);
                    if (!v) onChange("requireCheckInToAccessModules", false);
                  }}
                />
                <input
                  className="form-input"
                  value={form.checkInLabel}
                  onChange={(e) => onChange("checkInLabel", e.target.value)}
                  placeholder="Default: Check-In"
                  disabled={!form.checkInEnabled}
                />
              </div>
            </FormGroup>
            <FormGroup label="Check-out module name">
              <div className="att-checkout-setting">
                <SettingRow
                  label="Enable check-out"
                  checked={form.checkOutEnabled}
                  onChange={(v) => onChange("checkOutEnabled", v)}
                />
                <input
                  className="form-input"
                  value={form.checkOutLabel}
                  onChange={(e) => onChange("checkOutLabel", e.target.value)}
                  placeholder="Default: Check-Out"
                  disabled={!form.checkOutEnabled}
                />
              </div>
            </FormGroup>
          </div>
          <SettingRow
            label="Show date field"
            hint="If off, current date is auto-captured"
            checked={form.showDateField}
            onChange={(v) => onChange("showDateField", v)}
          />
        </div>
      </Section>

      <Section
        id="types"
        title="Attendance types"
        description="Active, geo-tag, geo-fence, photo per type"
        open={openSections.types}
        onToggle={() => toggleSection("types")}
      >
        <div className="section-inner">
          <div className="att-type-table-wrap">
            <table className="att-type-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Active</th>
                  <th>Geo-tagged</th>
                  <th>Geo-fenced</th>
                  <th>Photo</th>
                  <th>Approval</th>
                  {form.imageRecognitionEnabled && <th>IR</th>}
                  {form.randomAttendanceEnabled && <th>Random</th>}
                  <th>Bypass</th>
                  <th>
                    <span className="att-type-header-wrap">Bypass message</span>
                  </th>
                  <th>Color</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {form.types.map((t, i) => (
                  <tr key={`${t.name}-${i}`}>
                    <td>
                      <div className="att-type-name-cell">
                        <input
                          className="form-input att-type-name-input"
                          value={t.name}
                          onChange={(e) => updateTypeName(form, onChange, i, e.target.value)}
                          aria-label={`Attendance type name ${i + 1}`}
                        />
                        <span className={`type-badge ${t.isCustom ? "custom" : "default"}`}>
                          {t.isCustom ? "Custom" : "Default"}
                        </span>
                      </div>
                    </td>
                    <td>
                      <Toggle
                        checked={t.active}
                        onChange={(v) => updateType(form, onChange, i, "active", v)}
                      />
                    </td>
                    <td>
                      <Toggle
                        checked={!t.isBypassed && t.geoTagged}
                        disabled={t.isBypassed}
                        onChange={(v) => updateType(form, onChange, i, "geoTagged", v)}
                      />
                    </td>
                    <td>
                      <Toggle
                        checked={!t.isBypassed && t.geoFenced}
                        disabled={t.isBypassed}
                        onChange={(v) => updateType(form, onChange, i, "geoFenced", v)}
                      />
                    </td>
                    <td>
                      <Toggle
                        checked={!t.isBypassed && t.photoRequired}
                        disabled={t.isBypassed}
                        onChange={(v) => updateType(form, onChange, i, "photoRequired", v)}
                      />
                    </td>
                    <td>
                      <Toggle
                        checked={t.active && t.approvalRequired}
                        disabled={!t.active}
                        onChange={(v) => updateType(form, onChange, i, "approvalRequired", v)}
                      />
                    </td>
                    {form.imageRecognitionEnabled && (
                      <td>
                        {t.isBypassed ? (
                          <span className="setting-hint">Bypassed</span>
                        ) : t.photoRequired ? (
                          <Toggle
                            checked={t.imageRecognitionEnabled}
                            disabled={!t.active}
                            onChange={(v) =>
                              updateType(form, onChange, i, "imageRecognitionEnabled", v)
                            }
                          />
                        ) : (
                          <span className="setting-hint">Needs Photo</span>
                        )}
                      </td>
                    )}
                    {form.randomAttendanceEnabled && (
                      <td>
                        <Toggle
                          checked={!t.isBypassed && t.active && t.randomAttendanceEnabled}
                          disabled={t.isBypassed || !t.active}
                          onChange={(v) =>
                            updateType(form, onChange, i, "randomAttendanceEnabled", v)
                          }
                        />
                      </td>
                    )}
                    <td>
                      <Toggle
                        checked={t.isBypassed}
                        onChange={(v) => updateType(form, onChange, i, "isBypassed", v)}
                      />
                    </td>
                    <td className="att-type-bypass-message-cell">
                      {t.isBypassed ? (
                        <textarea
                          className="form-input att-type-bypass-message"
                          value={t.bypassMessage}
                          onChange={(e) =>
                            updateTypeMessage(form, onChange, i, e.target.value)
                          }
                          placeholder="Message shown for bypassed marking"
                          rows={2}
                        />
                      ) : (
                        <span className="setting-hint att-type-bypass-off">Off</span>
                      )}
                    </td>
                    <td>
                      <div className="att-type-color">
                        <input
                          type="color"
                          className="att-type-color__picker"
                          value={normalizeHexColour(t.colour)}
                          onChange={(e) => updateTypeColor(form, onChange, i, e.target.value)}
                          aria-label={`${t.name} color`}
                        />
                        <input
                          className="form-input att-type-color__hex"
                          value={normalizeHexColour(t.colour)}
                          onChange={(e) => updateTypeColor(form, onChange, i, e.target.value)}
                        />
                      </div>
                    </td>
                    <td>
                      <button
                        className="btn btn-sm btn-danger-ghost"
                        onClick={() => removeType(form, onChange, i)}
                        disabled={form.types.length <= 1}
                        type="button"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {form.types.some((t) => t.active && t.approvalRequired) &&
            (!form.regApprovalEnabled ||
              form.approvalLevels.filter((l) => l.designationId.trim()).length === 0) && (
              <div className="flat-mode-note" style={{ color: "#b45309" }}>
                Approval is enabled for one or more attendance types, but no approval levels
                are configured. Those entries would stay pending with no approver — set the
                levels up under Regularization &rarr; Approval flow.
              </div>
            )}
          <button className="btn btn-secondary btn-sm" onClick={() => setAddTypeModal(true)}>
            + Add custom type
          </button>
        </div>
      </Section>

      <Section
        id="random"
        title="Random Attendance"
        description="Randomized push verification checks"
        open={openSections.random}
        onToggle={() => toggleSection("random")}
      >
        <div className="section-inner">
          <SettingRow
            label="Enable Random Attendance"
            hint="Plans randomized verification notifications after successful normal check-in for Random-enabled attendance types."
            checked={form.randomAttendanceEnabled}
            onChange={(v) => setRandomAttendanceEnabled(form, onChange, v)}
          />
          {!form.randomAttendanceEnabled ? (
            <div className="flat-mode-note">
              Per-type Random flags are treated as off while this master setting is disabled.
            </div>
          ) : (
            <>
              <FormGroup label="When the alert goes out" required>
                <RadioPillGroup
                  name="random-attendance-timing"
                  options={[
                    { label: "Between fixed times", value: "FIXED_WINDOW" },
                    { label: "After check-in", value: "AFTER_CHECK_IN" },
                  ]}
                  value={form.randomAttendanceTiming}
                  onChange={(v) => onChange("randomAttendanceTiming", v as RandomAttendanceTiming)}
                />
              </FormGroup>
              {form.randomAttendanceTiming === "AFTER_CHECK_IN" ? (
                <AfterCheckInSettings form={form} errors={errors} onChange={onChange} />
              ) : (
                <>
                  <div className="form-row-2">
                    <FormGroup label="From time" required>
                      <input
                        type="time"
                        className="form-input"
                        value={form.randomAttendanceFromTime}
                        onChange={(e) => onChange("randomAttendanceFromTime", e.target.value)}
                      />
                    </FormGroup>
                    <FormGroup label="Till time" required>
                      <input
                        type="time"
                        className="form-input"
                        value={form.randomAttendanceTillTime}
                        onChange={(e) => onChange("randomAttendanceTillTime", e.target.value)}
                      />
                    </FormGroup>
                  </div>
                  <FieldError message={errors.randomAttendanceTimeWindow} />
                </>
              )}
              <div className="form-row-2">
                {form.randomAttendanceTiming === "FIXED_WINDOW" && (
                  <FormGroup label="Max notifications per day" required>
                    <input
                      type="number"
                      className="form-input"
                      min={1}
                      max={10}
                      value={form.randomAttendanceMaxNotificationsPerDay}
                      onChange={(e) =>
                        onChange(
                          "randomAttendanceMaxNotificationsPerDay",
                          numberValue(e.target.value),
                        )
                      }
                    />
                  </FormGroup>
                )}
                <FormGroup label="Response window minutes" required>
                  <input
                    type="number"
                    className="form-input"
                    min={5}
                    max={60}
                    value={form.randomAttendanceResponseWindowMinutes}
                    onChange={(e) =>
                      onChange(
                        "randomAttendanceResponseWindowMinutes",
                        numberValue(e.target.value),
                      )
                    }
                  />
                </FormGroup>
              </div>
              <FieldError message={errors.randomAttendanceMaxNotificationsPerDay} />
              <FieldError message={errors.randomAttendanceResponseWindowMinutes} />
              <RepeatAlertSettings form={form} errors={errors} onChange={onChange} />
              <FormGroup label="Who gets the alert" required>
                <RadioPillGroup
                  name="random-attendance-audience"
                  options={[
                    { label: "Everyone in this configuration", value: "ALL" },
                    { label: "Selected employees", value: "SELECTED" },
                  ]}
                  value={form.randomAttendanceAudience}
                  onChange={(v) => onChange("randomAttendanceAudience", v as RandomAttendanceAudience)}
                />
              </FormGroup>
              {form.randomAttendanceAudience === "SELECTED" && (
                <SelectedEmployeesSettings form={form} errors={errors} onChange={onChange} projectId={projectId} />
              )}
              <FormGroup label="Expired window message">
                <textarea
                  className="form-input"
                  rows={3}
                  value={form.randomAttendanceExpiredWindowMessage}
                  onChange={(e) =>
                    onChange("randomAttendanceExpiredWindowMessage", e.target.value)
                  }
                  placeholder={DEFAULT_RANDOM_ATTENDANCE_EXPIRED_MESSAGE}
                />
              </FormGroup>
              <div className="flat-mode-note">
                <strong>Random enabled for:</strong>{" "}
                {randomEnabledTypes.length
                  ? summarizeNames(randomEnabledTypes.map((type) => type.name))
                  : "No active attendance types"}
              </div>
              <MissedRandomRegularizationSettings
                form={form}
                errors={errors}
                onChange={onChange}
              />
            </>
          )}
        </div>
      </Section>

      <Section
        id="geofence"
        title="Geo-fencing"
        description="Location validation radius"
        open={openSections.geofence}
        onToggle={() => toggleSection("geofence")}
      >
        <div className="section-inner">
          {anyGeoFenced ? (
            <InfoBanner>
              Lat/Long is auto-pulled from Store Master. Stores must have lat-long
              data for geo-fencing to work.
            </InfoBanner>
          ) : (
            <div className="flat-mode-note">
              Enable Geo-fenced on an attendance type to apply radius validation.
            </div>
          )}
          <div className="flat-mode-note">
            GPS coordinates are still required whenever geo-tagging or geo-fencing
            applies. If usable mapped store coordinates exist, radius validation
            still runs.
          </div>
          <SettingRow
            label="Bypass Geo-Fencing if Store Not Mapped"
            hint="When enabled, radius validation is skipped if no usable mapped store coordinate exists. If disabled, missing or invalid store mapping fails geo-fence validation."
            checked={form.geoFenceBypassWhenStoreUnavailable}
            onChange={(v) => onChange("geoFenceBypassWhenStoreUnavailable", v)}
          />
          <FormGroup label="Distance (metres)" required>
            <input
              type="number"
              className="form-input form-input-narrow"
              value={form.geoFenceRadius}
              min={10}
              max={5000}
              onChange={(e) => onChange("geoFenceRadius", numberValue(e.target.value))}
            />
          </FormGroup>
          <FieldError message={errors.geoFenceRadius} />
        </div>
      </Section>

      <Section
        id="photo"
        title="Photo settings"
        description="Camera direction and source"
        open={openSections.photo}
        onToggle={() => toggleSection("photo")}
      >
        <div className="section-inner">
          {form.imageRecognitionEnabled && (
            <>
              <InfoBanner>
                Image Recognition Photo Labels - For IR-enabled attendance types,
                mobile must capture two camera photos: Capture Selfie and Full Body
                Picture.
              </InfoBanner>
              <div className="form-row-2">
                <div className="flat-mode-note">
                  <strong>Front/Selfie:</strong> Capture Selfie
                </div>
                <div className="flat-mode-note">
                  <strong>Back/Full Body:</strong> Full Body Picture
                </div>
              </div>
              {irGalleryWarning && (
                <div className="flat-mode-note" style={{ color: "var(--amber-700, #b45309)" }}>
                  Gallery uploads are not valid for IR-enabled attendance types. Mobile
                  must enforce camera-only capture for IR types.
                </div>
              )}
            </>
          )}
          <FormGroup label="Direction">
            <RadioPillGroup
              name="photoDirection"
              options={[
                { label: "Front", value: "Front" },
                { label: "Back", value: "Back" },
                { label: "Both", value: "Both" },
              ]}
              value={form.photoDirection}
              onChange={(v) => onChange("photoDirection", v as PhotoDirection)}
            />
          </FormGroup>
          <FormGroup label="Source">
            <RadioPillGroup
              name="photoSource"
              options={[
                { label: "Camera", value: "Camera" },
                { label: "Gallery", value: "Gallery" },
                { label: "Both", value: "Both" },
              ]}
              value={form.photoSource}
              onChange={(v) => onChange("photoSource", v as PhotoSource)}
            />
          </FormGroup>
        </div>
      </Section>

      <Section
        id="ir"
        title="Image Recognition"
        description="Photo analysis for verification"
        open={openSections.ir}
        onToggle={() => toggleSection("ir")}
      >
        <div className="section-inner">
          <SettingRow
            label="Enable Image Recognition"
            hint="AI-powered analysis of attendance photos for verification. Enable IR per attendance type in the Attendance Types table. Photo must be ON for that type."
            checked={form.imageRecognitionEnabled}
            onChange={(v) => setImageRecognitionEnabled(form, onChange, v)}
          />
          {form.imageRecognitionEnabled && (
            <>
              <div className="flat-mode-note">
                {hasIrEnabledTypes
                  ? `Active for: ${summarizeNames(irEnabledTypes.map((type) => type.name))}`
                  : "No attendance types have IR enabled yet."}
              </div>
              <InfoBanner>
                For IR projects, User Master must have a UDF field with key city.
                The backend sends this value as the user&apos;s location to Vision Attire.
              </InfoBanner>
              <div className="flat-mode-note">
                Photo Capture: Capture Selfie and Full Body Picture. API Analysis:
                Mobile calls the backend IR endpoint before check-in. Reports store
                the summary on attendance and detailed analysis in Vision Analysis.
              </div>
              <SettingRow
                label="Show Pass/Fail result for grooming"
                hint="Employees see the result after taking their photos, and managers see their team's results in Overview. A failed result does not stop check-in."
                checked={form.groomingResultEnabled}
                onChange={(v) => onChange("groomingResultEnabled", v)}
              />
              {form.groomingResultEnabled && (
                <FormGroup label="Checks that must pass" required>
                  <div className="att-designation-grid">
                    {GROOMING_CHECKS.map(({ value, label, passesWhen }) => {
                      const selected = form.groomingChecks.includes(value);
                      return (
                        <label
                          key={value}
                          className={`att-designation-option${selected ? " selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() =>
                              onChange(
                                "groomingChecks",
                                GROOMING_CHECKS.map((check) => check.value).filter((check) =>
                                  check === value ? !selected : form.groomingChecks.includes(check),
                                ),
                              )
                            }
                          />
                          <span style={{ whiteSpace: "normal" }}>
                            {label}
                            <span className="setting-hint" style={{ display: "block", whiteSpace: "normal" }}>
                              {passesWhen}
                            </span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  <FieldError message={errors.groomingChecks} />
                </FormGroup>
              )}
            </>
          )}
        </div>
      </Section>

      <Section
        id="remarks"
        title="Remarks"
        description="Optional or mandatory remarks"
        open={openSections.remarks}
        onToggle={() => toggleSection("remarks")}
      >
        <div className="section-inner">
          <SettingRow
            label="Enable remarks"
            checked={form.remarksEnabled}
            onChange={(v) => onChange("remarksEnabled", v)}
          />
          {form.remarksEnabled && (
            <FormGroup label="Type">
              <RadioPillGroup
                name="remarksType"
                options={[
                  { label: "Optional", value: "false" },
                  { label: "Mandatory", value: "true" },
                ]}
                value={String(form.remarksMandatory)}
                onChange={(v) => onChange("remarksMandatory", v === "true")}
              />
            </FormGroup>
          )}
        </div>
      </Section>

      <Section
        id="cutoff"
        title="Cut-off & alerts"
        description="Cut-off time and alert window"
        open={openSections.cutoff}
        onToggle={() => toggleSection("cutoff")}
      >
        <div className="section-inner">
          <div className="form-row-2">
            <div>
              <SettingRow
                label="Cut-off time"
                checked={form.cutoffEnabled}
                onChange={(v) => onChange("cutoffEnabled", v)}
              />
              {form.cutoffEnabled && (
                <input
                  type="time"
                  className="form-input form-input-narrow mt-8"
                  value={form.cutoffTime}
                  onChange={(e) => onChange("cutoffTime", e.target.value)}
                />
              )}
            </div>
            <div>
              <SettingRow
                label="In-app alerts"
                checked={form.alertEnabled}
                onChange={(v) => onChange("alertEnabled", v)}
              />
              {form.alertEnabled && (
                <div className="form-row-2 mt-8">
                  <input
                    type="time"
                    className="form-input"
                    value={form.alertFrom}
                    onChange={(e) => onChange("alertFrom", e.target.value)}
                  />
                  <input
                    type="time"
                    className="form-input"
                    value={form.alertTill}
                    onChange={(e) => onChange("alertTill", e.target.value)}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </Section>

      <Section
        id="wh"
        title="Working hours"
        description="Auto-categorize by hours worked"
        open={openSections.wh}
        onToggle={() => toggleSection("wh")}
      >
        <div className="section-inner">
          <SettingRow
            label="Enable working hours"
            checked={form.workingHoursEnabled}
            onChange={(v) => onChange("workingHoursEnabled", v)}
          />
          {form.workingHoursEnabled && (
            <>
              <WhRow
                label={"Present \u2265"}
                value={form.presentThresholdHrs}
                onChange={(v) => onChange("presentThresholdHrs", v)}
              />
              <FieldError message={errors.presentThresholdHrs} />
              <WhRow
                label="Absent <"
                value={form.absentThresholdHrs}
                onChange={(v) => onChange("absentThresholdHrs", v)}
              />
              <FieldError message={errors.absentThresholdHrs} />
              <div className="wh-row">
                <span className="wh-label">Half day between</span>
                <input
                  type="number"
                  step={0.5}
                  className="wh-input"
                  value={form.halfDayMinHrs}
                  onChange={(e) => onChange("halfDayMinHrs", numberValue(e.target.value))}
                />
                <span className="wh-unit">&amp;</span>
                <input
                  type="number"
                  step={0.5}
                  className="wh-input"
                  value={form.halfDayMaxHrs}
                  onChange={(e) => onChange("halfDayMaxHrs", numberValue(e.target.value))}
                />
                <span className="wh-unit">hrs</span>
              </div>
              <FieldError message={errors.halfDay} />
              <SettingRow
                label="Single punch = full day (no check-out)"
                checked={form.singlePunchFullDay}
                onChange={(v) => {
                  onChange("singlePunchFullDay", v);
                  if (v) onChange("missedCheckOutAbsent", false);
                }}
              />
              <SettingRow
                label="Maximum working hours timer limit"
                checked={form.maxWorkingHoursTimerLimitEnabled}
                onChange={(v) => onChange("maxWorkingHoursTimerLimitEnabled", v)}
              />
            </>
          )}
          <SettingRow
            label="Missed check-out = Absent"
            hint="A day with a check-in but no check-out is marked Absent overnight. Works even when working hours are off."
            checked={form.missedCheckOutAbsent}
            onChange={(v) => {
              onChange("missedCheckOutAbsent", v);
              if (v) onChange("singlePunchFullDay", false);
            }}
          />
        </div>
      </Section>

      <Section
        id="autoout"
        title="Auto check-out"
        description="Auto close open check-ins"
        open={openSections.autoout}
        onToggle={() => toggleSection("autoout")}
      >
        <div className="section-inner">
          <SettingRow
            label="Enable auto check-out"
            checked={form.autoCheckoutEnabled}
            onChange={(v) => onChange("autoCheckoutEnabled", v)}
          />
          {form.autoCheckoutEnabled && (
            <FormGroup label="Time">
              <input
                type="time"
                className="form-input form-input-narrow"
                value={form.autoCheckoutTime}
                onChange={(e) => onChange("autoCheckoutTime", e.target.value)}
              />
            </FormGroup>
          )}
        </div>
      </Section>

      <Section
        id="shift"
        title="Shift & Timing"
        description="Shift source and timing bypass rules"
        open={openSections.shift}
        onToggle={() => toggleSection("shift")}
      >
        <div className="section-inner">
          <SettingRow
            label="Enable Shift-Based Timing"
            checked={form.shiftManagementEnabled}
            onChange={(v) => onChange("shiftManagementEnabled", v)}
          />
          <div className="flat-mode-note">
            <strong>Night Attendance Cycle Reset Buffer</strong>
            <p>Extra checkout time after the scheduled Night end. Maximum 3 hours; 0 means no extra wait.
              Expiry leaves checkout missing for regularization and does not add working hours.</p>
            <div style={{ display: "flex", gap: 12 }}>
              <label>Hours <input type="number" className="form-input" min={0} max={3} step={1} disabled={readOnly}
                value={Math.floor((form.nightCycleResetBufferMinutes ?? 180) / 60)}
                onChange={(e) => {
                  const hours = Math.max(0, Math.min(3, Math.trunc(Number(e.target.value) || 0)));
                  onChange("nightCycleResetBufferMinutes", hours * 60 + (hours === 3 ? 0 : (form.nightCycleResetBufferMinutes ?? 180) % 60));
                }} /></label>
              <label>Minutes <input type="number" className="form-input" min={0}
                max={(form.nightCycleResetBufferMinutes ?? 180) >= 180 ? 0 : 59} step={1} disabled={readOnly}
                value={(form.nightCycleResetBufferMinutes ?? 180) % 60}
                onChange={(e) => {
                  const hours = Math.floor((form.nightCycleResetBufferMinutes ?? 180) / 60);
                  const minutes = hours === 3 ? 0 : Math.max(0, Math.min(59, Math.trunc(Number(e.target.value) || 0)));
                  onChange("nightCycleResetBufferMinutes", hours * 60 + minutes);
                }} /></label>
            </div>
            {errors.nightCycleResetBufferMinutes && <p role="alert">{errors.nightCycleResetBufferMinutes}</p>}
          </div>
          {!form.shiftManagementEnabled ? (
            <div className="flat-mode-note">
              Working hours are calculated from raw check-in to check-out duration.
            </div>
          ) : (
            <>
              <FormGroup label="Map shifts via">
                <RadioPillGroup
                  name="shiftAssignmentMode"
                  options={[
                    { label: "User Master", value: "USER_MASTER" },
                    { label: "Store Master", value: "STORE_MASTER" },
                  ]}
                  value={form.shiftAssignmentMode}
                  onChange={(v) => onChange("shiftAssignmentMode", v as ShiftAssignmentMode)}
                />
              </FormGroup>
              <div className="flat-mode-note">
                {storeShiftCopy
                  ? "Uses all Day/Night timings and Night eligibility from one selected mapped Store Master record."
                  : "Uses all Day/Night timings and Night eligibility from User Master; never mixed with Store fields."}
              </div>
              <InfoBanner>
                No mapping = no shift logic. If no usable shift timing is found,
                working hours fall back to flat check-in to check-out duration.
              </InfoBanner>
              <SettingRow
                label="Bypass Shift if Timing is 00:00"
                hint={
                  storeShiftCopy
                    ? "Skip shift logic when shift hours are set to 00:00 against a store."
                    : "Skip shift logic when shift hours are set to 00:00 against a user."
                }
                checked={form.zeroHoursBypassEnabled}
                onChange={(v) => onChange("zeroHoursBypassEnabled", v)}
              />
              <div className="flat-mode-note">
                {form.zeroHoursBypassEnabled
                  ? "If shift from/to is 00:00 - 00:00, shift validation is skipped and working hours are calculated using flat check-in to check-out."
                  : "00:00 entries are treated as unusable for shift calculation. If no usable timing remains, backend falls back to flat duration."}
              </div>
              <FormGroup label="Bypass attendance types">
                <div className="att-designation-grid">
                  {activeTypeNames.map((name) => {
                    const selected = form.shiftBypassAttendanceTypes.includes(name);
                    return (
                      <label
                        key={name}
                        className={`att-designation-option${selected ? " selected" : ""}`}
                      >
                        <input
                          type="checkbox"
                          checked={selected}
                          onChange={() => toggleShiftBypassType(form, onChange, name)}
                        />
                        <span>{name}</span>
                      </label>
                    );
                  })}
                </div>
              </FormGroup>
              <div className="flat-mode-note">
                <strong>Shift bypassed:</strong>{" "}
                {form.shiftBypassAttendanceTypes.length
                  ? summarizeNames(form.shiftBypassAttendanceTypes)
                  : "None"}
                <br />
                <strong>Shift applied to:</strong>{" "}
                {shiftAppliedTypeNames.length
                  ? summarizeNames(shiftAppliedTypeNames)
                  : "No active attendance types"}
              </div>
              <InfoBanner>
                {storeShiftCopy
                  ? "Store Master shift timings come from optional Store UDF fields with exact keys shiftStartTime and shiftEndTime."
                  : "User Master shift timings come from optional User UDF fields with exact keys shiftStartTime and shiftEndTime."}
              </InfoBanner>
            </>
          )}
        </div>
      </Section>

      <Section
        id="reg"
        title="Regularization"
        description="Correction requests & approvals"
        open={openSections.reg}
        onToggle={() => toggleSection("reg")}
      >
        <RegularizationSettings projectId={projectId} form={form} errors={errors} designations={designations} onChange={onChange} readOnly={readOnly} saving={saving} />
      </Section>

      <Section
        id="weekoff"
        title="Weekoff Rules"
        description="Week, automatic week-off, limits and approval"
        open={openSections.weekoff}
        onToggle={() => toggleSection("weekoff")}
      >
        <div className="section-inner">
          <WeekOffRulesSettings form={form} onChange={onChange} />
        </div>
      </Section>

      <SaveBar
        dirty={dirty}
        saving={saving}
        readOnly={readOnly}
        onSave={onSave}
        onDiscard={onDiscard}
      />

      {addTypeModal && (
        <AddAttendanceTypeModal
          onClose={() => setAddTypeModal(false)}
          onAdd={(t) => {
            onChange("types", [...form.types, t]);
            setAddTypeModal(false);
          }}
        />
      )}
    </div>
  );
}

function updateTypeColor(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  idx: number,
  colour: string,
) {
  const next = form.types.map((t, i) =>
    i === idx ? { ...t, colour: normalizeHexColour(colour) } : t,
  );
  onChange("types", next);
}

function updateTypeName(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  idx: number,
  name: string,
) {
  const oldName = form.types[idx]?.name.trim();
  const newName = name.trim();
  const next = form.types.map((t, i) => (i === idx ? { ...t, name } : t));
  onChange("types", next);
  if (oldName && newName && oldName !== newName) {
    onChange(
      "shiftBypassAttendanceTypes",
      form.shiftBypassAttendanceTypes.map((typeName) =>
        typeName === oldName ? newName : typeName,
      ),
    );
  }
}

function removeType(form: AttendanceConfigForm, onChange: ChangeFn, idx: number) {
  if (form.types.length <= 1) return;
  const removedName = form.types[idx]?.name.trim();
  onChange(
    "types",
    form.types.filter((_, i) => i !== idx),
  );
  if (removedName) {
    onChange(
      "shiftBypassAttendanceTypes",
      form.shiftBypassAttendanceTypes.filter((name) => name !== removedName),
    );
  }
}

function normalizeHexColour(value: string): string {
  const raw = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw;
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw}`;
  return "#3377ff";
}

function updateType(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  idx: number,
  field: keyof Pick<
    AttendanceTypeForm,
    | "active"
    | "geoTagged"
    | "geoFenced"
    | "photoRequired"
    | "imageRecognitionEnabled"
    | "randomAttendanceEnabled"
    | "approvalRequired"
    | "isBypassed"
  >,
  value: boolean,
) {
  const next = form.types.map((t, i) => {
    if (i !== idx) return t;
    const updated = { ...t, [field]: value };
    if (field === "isBypassed" && value) {
      updated.geoTagged = false;
      updated.geoFenced = false;
      updated.photoRequired = false;
      updated.imageRecognitionEnabled = false;
      updated.randomAttendanceEnabled = false;
    }
    if (field === "photoRequired" && !value) {
      updated.imageRecognitionEnabled = false;
    }
    if (field === "active" && !value) {
      updated.imageRecognitionEnabled = false;
      updated.randomAttendanceEnabled = false;
      updated.approvalRequired = false;
    }
    return updated;
  });
  onChange("types", next);
}

function updateTypeMessage(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  idx: number,
  bypassMessage: string,
) {
  onChange(
    "types",
    form.types.map((t, i) => (i === idx ? { ...t, bypassMessage } : t)),
  );
}

function setImageRecognitionEnabled(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  enabled: boolean,
) {
  onChange("imageRecognitionEnabled", enabled);
  if (!enabled) {
    onChange(
      "types",
      form.types.map((type) => ({ ...type, imageRecognitionEnabled: false })),
    );
  }
}

function setRandomAttendanceEnabled(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  enabled: boolean,
) {
  onChange("randomAttendanceEnabled", enabled);
  if (!enabled) {
    onChange(
      "types",
      form.types.map((type) => ({ ...type, randomAttendanceEnabled: false })),
    );
  }
}

function toggleShiftBypassType(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  name: string,
) {
  const selected = form.shiftBypassAttendanceTypes.includes(name);
  onChange(
    "shiftBypassAttendanceTypes",
    selected
      ? form.shiftBypassAttendanceTypes.filter((typeName) => typeName !== name)
      : [...form.shiftBypassAttendanceTypes, name],
  );
}

function summarizeNames(names: string[]): string {
  const unique = Array.from(new Set(names.filter(Boolean)));
  if (unique.length <= 3) return unique.join(", ");
  return `${unique.slice(0, 3).join(", ")} +${unique.length - 3} more`;
}

// ─── Regularization section ─────────────────────────────────────────────────

function RegularizationSettings({
  projectId,
  form,
  errors,
  designations,
  onChange,
  readOnly,
  saving,
}: {
  projectId: string;
  form: AttendanceConfigForm;
  errors: Record<string, string>;
  designations: Designation[];
  onChange: ChangeFn;
  readOnly: boolean;
  saving: boolean;
}) {
  const monthlyApproval = configuredApprovalWindowMode(form.regApprovalWindowDraft, form.regApprovalWindowSaved) === "Monthly";
  return (
    <div className="section-inner">
      <SettingRow
        label="Enable regularization"
        checked={form.regularizationEnabled}
        onChange={(v) => setRegularizationEnabled(form, onChange, v)}
      />

      <ResubmissionAttemptsField
        value={form.regMaximumResubmissionAttempts}
        onChange={(value) => onChange("regMaximumResubmissionAttempts", value)}
        disabled={readOnly}
        hint="The existing regularization window applies."
      />

      {form.regularizationEnabled && (
        <>
          <div className="section-divider">Submission window</div>
          <FormGroup label="Type">
            <RadioPillGroup
              name="regWindowType"
              options={[
                { label: "T\u2212X days", value: "Days" },
                { label: "Date range", value: "Date Range" },
              ]}
              value={form.regWindowType}
              onChange={(v) => onChange("regWindowType", v as RegWindowType)}
            />
          </FormGroup>

          {form.regWindowType === "Days" ? (
            <>
              <div className="wh-row">
                <span className="wh-label">{"T\u2212"}</span>
                <input
                  type="number"
                  className="wh-input"
                  min={1}
                  max={90}
                  value={form.regTminusDays}
                  onChange={(e) => onChange("regTminusDays", numberValue(e.target.value))}
                />
                <span className="wh-unit">days</span>
              </div>
              <FieldError message={errors.regTminusDays} />
            </>
          ) : (
            <>
              <div className="form-row-2">
                <FormGroup label="From (prev month day)">
                  <input
                    type="number"
                    className="form-input"
                    min={1}
                    max={31}
                    value={form.regDateFrom}
                    onChange={(e) => onChange("regDateFrom", numberValue(e.target.value))}
                  />
                </FormGroup>
                <FormGroup label="To (current month day)">
                  <input
                    type="number"
                    className="form-input"
                    min={1}
                    max={31}
                    value={form.regDateTo}
                    onChange={(e) => onChange("regDateTo", numberValue(e.target.value))}
                  />
                </FormGroup>
              </div>
              <FieldError message={errors.regDateRange} />
            </>
          )}

          <div className="section-divider">Reason options</div>
          {form.regReasonOptions.filter((option) => option.isActive ?? true).length === 0 ? (
            <div className="flat-mode-note" style={{ color: "var(--amber-700, #b45309)" }}>
              No active regularization reasons are configured. Mobile will not show reason buttons for report-based regularization.
            </div>
          ) : null}
          {form.regReasonOptions.length > 0 ? (
            <ReasonOptionsTable form={form} onChange={onChange} listKey="regReasonOptions" />
          ) : (
            <div className="flat-mode-note">
              Add reasons admins want mobile users to choose while raising regularization.
            </div>
          )}
          <FieldError message={errors.regReasonOptions} />
          <div className="reg-reason-actions">
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => addReasonOption(form, onChange)}
            >
              + Add reason
            </button>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={form.regReasonOptions.length > 0}
              onClick={() =>
                onChange(
                  "regReasonOptions",
                  DEFAULT_REGULARIZATION_REASON_OPTIONS.map((option) => ({ ...option })),
                )
              }
            >
              Use defaults
            </button>
          </div>

          <div className="section-divider">Max requests</div>
          <SettingRow
            label="Limit requests per period"
            checked={form.regMaxRequestsEnabled}
            onChange={(v) => onChange("regMaxRequestsEnabled", v)}
          />
          {form.regMaxRequestsEnabled && (
            <>
              <input
                type="number"
                className="wh-input"
                min={1}
                max={99}
                value={form.regMaxRequestCount}
                onChange={(e) => onChange("regMaxRequestCount", numberValue(e.target.value))}
              />
              <FieldError message={errors.regMaxRequestCount} />
            </>
          )}

          <div className="section-divider">Approval flow</div>
          <SettingRow
            label="Enable approval"
            checked={form.regApprovalEnabled}
            onChange={(v) => onChange("regApprovalEnabled", v)}
          />
          {form.regApprovalEnabled && (
            <SettingRow
              label="Email manager when request reaches Inbox"
              hint="Sends email to the current approver when the request is assigned to them."
              checked={form.regNotifyApproverOnRoute}
              onChange={(v) => onChange("regNotifyApproverOnRoute", v)}
            />
          )}
          {form.regApprovalEnabled && (
            <>
              <div className="section-divider">Approval window</div>
              <ApprovalWindowEditor
                key={`${form.id}:${JSON.stringify(form.regApprovalWindowSaved)}`}
                path={attendanceConfigService.approvalWindowPath(projectId, form.id)}
                isNew={!form.id}
                draft={form.regApprovalWindowDraft}
                onChange={(draft) => onChange("regApprovalWindowDraft", draft)}
                validationError={errors.regApprovalWindowDraft}
                readOnly={readOnly}
                disabled={saving}
                variant="attendance"
              />
              {designations.length === 0 && (
                <div className="flat-mode-note" style={{ color: "var(--amber-700, #b45309)" }}>
                  No designations found for this project. Create designations first before configuring approval levels.
                </div>
              )}
              {monthlyApproval ? (
                <MonthlyApprovalHierarchy
                  variant="attendance"
                  approvers={form.regMonthlyApprovalHierarchy ?? form.approvalLevels.map((level) => level.designationId)}
                  designations={designations}
                  onChange={(approvers) => onChange("regMonthlyApprovalHierarchy", approvers)}
                  error={errors.regMonthlyApprovalHierarchy}
                />
              ) : (
                <>
                  {form.regAutoActionsFromLegacy && (
                    <div className="flat-mode-note" style={{ color: "var(--amber-700, #b45309)" }}>
                      Converted from your previous auto approval / auto reject setting. Review each level and save to
                      apply per level.
                    </div>
                  )}
                  {form.approvalLevels.map((level, i) => {
                    const resolvedName =
                      level.designationName ||
                      designations.find((d) => d.id === level.designationId)?.name ||
                      level.designationId;
                    const patchLevel = (patch: Partial<ApprovalLevelForm>) =>
                      onChange(
                        "approvalLevels",
                        normalizeTakeOver(form.approvalLevels.map((lvl, x) => (x === i ? { ...lvl, ...patch } : lvl))),
                      );
                    // A level with no auto action still has days while the next level waits to take over.
                    const hasWait =
                      level.autoAction !== "None" || form.approvalLevels[i + 1]?.takeOverFromPreviousLevel === true;
                    const previousHasNoAction = i > 0 && form.approvalLevels[i - 1].autoAction === "None";

                    return (
                      <div key={i} className="approval-step">
                        <div className="approval-num">{i + 1}</div>
                        <div className="approval-info">
                          <select
                            className="form-input form-input-inline"
                            value={level.designationId}
                            onChange={(e) => {
                              const selected = designations.find((d) => d.id === e.target.value);
                              patchLevel({
                                designationId: selected?.id ?? '',
                                designationName: selected?.name ?? '',
                              });
                            }}
                          >
                            <option value="">— Select designation —</option>
                            {designations.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                            {level.designationId &&
                              !designations.find((d) => d.id === level.designationId) && (
                              <option value={level.designationId}>{resolvedName}</option>
                            )}
                          </select>
                          <div className="approval-auto-action">
                            <span className="wh-label">If no action</span>
                            <select
                              className="form-input form-input-inline"
                              aria-label={`Level ${i + 1} auto action`}
                              value={level.autoAction}
                              onChange={(e) => {
                                const autoAction = e.target.value as RegularizationAutoAction;
                                patchLevel({
                                  autoAction,
                                  autoActionDays: autoAction === "None" ? 0 : level.autoActionDays || 1,
                                });
                              }}
                            >
                              <option value="None">No auto action</option>
                              <option value="AutoApprove">Auto approve</option>
                              <option value="AutoReject">Auto reject</option>
                            </select>
                            <span className="wh-unit">after</span>
                            <input
                              type="number"
                              className="wh-input"
                              aria-label={`Level ${i + 1} auto action days`}
                              min={0}
                              max={REGULARIZATION_AUTO_ACTION_MAX_DAYS}
                              step={1}
                              disabled={!hasWait}
                              value={hasWait ? level.autoActionDays : 0}
                              onChange={(e) => patchLevel({ autoActionDays: numberValue(e.target.value) })}
                            />
                            <span className="wh-unit">days</span>
                          </div>
                          {i > 0 && (
                            <div className="approval-auto-action">
                              <Toggle
                                ariaLabel={`Level ${i + 1} takes over if level ${i} takes no action`}
                                checked={level.takeOverFromPreviousLevel === true}
                                disabled={!previousHasNoAction}
                                onChange={(checked) =>
                                  onChange(
                                    "approvalLevels",
                                    normalizeTakeOver(
                                      form.approvalLevels.map((lvl, x) => {
                                        if (x === i) return { ...lvl, takeOverFromPreviousLevel: checked };
                                        // The previous level's days become the wait; start it at 1.
                                        if (x === i - 1 && checked) return { ...lvl, autoActionDays: lvl.autoActionDays || 1 };
                                        return lvl;
                                      }),
                                    ),
                                  )
                                }
                              />
                              <span className="wh-label">Take over if level {i} takes no action</span>
                            </div>
                          )}
                          {i > 0 && level.takeOverFromPreviousLevel === true && (
                            <p className="setting-hint">If level {i} approves, level {i + 1} is skipped.</p>
                          )}
                          <FieldError message={errors[`approvalLevels.${i}.autoActionDays`]} />
                        </div>
                        <button
                          className="btn btn-sm btn-danger-ghost"
                          onClick={() =>
                            onChange(
                              "approvalLevels",
                              normalizeTakeOver(form.approvalLevels.filter((_, x) => x !== i)),
                            )
                          }
                        >
                          Remove
                        </button>
                      </div>
                    );
                  })}
                  <FieldError message={errors.approvalLevels} />
                  {lastLevelAutoApprovesSameDay(form.approvalLevels) && (
                    <div className="flat-mode-note" style={{ color: "var(--amber-700, #b45309)" }}>
                      The last level auto-approves after 0 days, so the Project Admin also gets 0 days: an
                      unanswered request is auto-rejected in the same run.
                    </div>
                  )}
                  <button
                    className="btn btn-secondary btn-sm"
                    disabled={designations.length === 0}
                    onClick={() =>
                      onChange("approvalLevels", [
                        ...form.approvalLevels,
                        { designationId: '', designationName: '', autoAction: "None", autoActionDays: 0 },
                      ])
                    }
                  >
                    + Add level
                  </button>
                </>
              )}
            </>
          )}

          <RejectionReasonsSection
            value={form.rejectionReasons}
            onChange={(next) => onChange("rejectionReasons", next)}
            error={errors.rejectionReasons}
            requestNoun="regularization"
          />
        </>
      )}
    </div>
  );
}

function lastLevelAutoApprovesSameDay(levels: ApprovalLevelForm[]): boolean {
  const last = levels[levels.length - 1];
  return last?.autoAction === "AutoApprove" && Number(last.autoActionDays) === 0;
}

function setRegularizationEnabled(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  enabled: boolean,
) {
  onChange("regularizationEnabled", enabled);
  if (enabled && form.regReasonOptions.length === 0) {
    onChange(
      "regReasonOptions",
      DEFAULT_REGULARIZATION_REASON_OPTIONS.map((option) => ({ ...option })),
    );
  }
}

function updateReasonOption<K extends keyof RegularizationReasonOptionForm>(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  idx: number,
  field: K,
  value: RegularizationReasonOptionForm[K],
  listKey: ReasonListKey = "regReasonOptions",
) {
  onChange(
    listKey,
    form[listKey].map((reason, i) =>
      i === idx ? { ...reason, [field]: value } : reason,
    ),
  );
}

function addReasonOption(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  listKey: ReasonListKey = "regReasonOptions",
) {
  const nextOrder =
    Math.max(0, ...form[listKey].map((reason) => Number(reason.displayOrder) || 0)) + 1;
  onChange(listKey, [
    ...form[listKey],
    {
      key: `new_reason_${nextOrder}`,
      label: "New reason",
      isActive: true,
      displayOrder: nextOrder,
      requiresRemarks: false,
    },
  ]);
}

function removeReasonOption(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  idx: number,
  listKey: ReasonListKey = "regReasonOptions",
) {
  onChange(
    listKey,
    form[listKey].filter((_, i) => i !== idx),
  );
}

function moveReasonOption(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  idx: number,
  direction: -1 | 1,
  listKey: ReasonListKey = "regReasonOptions",
) {
  const target = idx + direction;
  if (target < 0 || target >= form[listKey].length) return;
  const next = [...form[listKey]];
  const [moved] = next.splice(idx, 1);
  next.splice(target, 0, moved);
  onChange(
    listKey,
    next.map((reason, i) => ({ ...reason, displayOrder: i + 1 })),
  );
}

// ─── Shared reason options table ────────────────────────────────────────────

function ReasonOptionsTable({
  form,
  onChange,
  listKey,
  labelPlaceholder = "Forgot to Punch",
  keyPlaceholder = "forgot_to_punch",
}: {
  form: AttendanceConfigForm;
  onChange: ChangeFn;
  listKey: ReasonListKey;
  labelPlaceholder?: string;
  keyPlaceholder?: string;
}) {
  const options = form[listKey];
  return (
    <div className="att-type-table-wrap">
      <table className="att-type-table reg-reason-table">
        <thead>
          <tr>
            <th>Label</th>
            <th>Key</th>
            <th>Active</th>
            <th>Requires remarks</th>
            <th>Order</th>
            <th>Reorder</th>
            <th>Delete</th>
          </tr>
        </thead>
        <tbody>
          {options.map((reason, i) => (
            <tr key={`${reason.originalKey || reason.key || "reason"}-${i}`}>
              <td>
                <input
                  className="form-input reg-reason-label"
                  value={reason.label}
                  onChange={(e) =>
                    updateReasonOption(form, onChange, i, "label", e.target.value, listKey)
                  }
                  placeholder={labelPlaceholder}
                />
              </td>
              <td>
                <div className="reg-reason-key-cell">
                  <input
                    className="form-input reg-reason-key"
                    value={reason.key}
                    onChange={(e) =>
                      updateReasonOption(form, onChange, i, "key", e.target.value, listKey)
                    }
                    placeholder={keyPlaceholder}
                  />
                  {reason.originalKey ? (
                    <span className="reg-reason-caution">
                      Changing this saved key may affect old records/reporting. Prefer renaming the label.
                    </span>
                  ) : null}
                </div>
              </td>
              <td>
                <Toggle
                  checked={reason.isActive ?? true}
                  onChange={(v) => updateReasonOption(form, onChange, i, "isActive", v, listKey)}
                />
              </td>
              <td>
                <Toggle
                  checked={Boolean(reason.requiresRemarks)}
                  onChange={(v) =>
                    updateReasonOption(form, onChange, i, "requiresRemarks", v, listKey)
                  }
                />
              </td>
              <td>
                <input
                  type="number"
                  className="wh-input reg-reason-order"
                  min={0}
                  value={reason.displayOrder ?? i + 1}
                  onChange={(e) =>
                    updateReasonOption(
                      form,
                      onChange,
                      i,
                      "displayOrder",
                      numberValue(e.target.value),
                      listKey,
                    )
                  }
                />
              </td>
              <td>
                <div className="reg-reason-reorder">
                  <button
                    className="btn btn-sm btn-secondary"
                    type="button"
                    disabled={i === 0}
                    onClick={() => moveReasonOption(form, onChange, i, -1, listKey)}
                  >
                    Up
                  </button>
                  <button
                    className="btn btn-sm btn-secondary"
                    type="button"
                    disabled={i === options.length - 1}
                    onClick={() => moveReasonOption(form, onChange, i, 1, listKey)}
                  >
                    Down
                  </button>
                </div>
              </td>
              <td>
                <button
                  className="btn btn-sm btn-danger-ghost"
                  type="button"
                  onClick={() => removeReasonOption(form, onChange, i, listKey)}
                >
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Missed random attendance regularization ────────────────────────────────

function MissedRandomRegularizationSettings({
  form,
  errors,
  onChange,
}: {
  form: AttendanceConfigForm;
  errors: Record<string, string>;
  onChange: ChangeFn;
}) {
  const options = form.randomMissedRegReasonOptions;
  const approvalReady =
    form.regularizationEnabled && form.regApprovalEnabled && form.approvalLevels.length > 0;
  return (
    <>
      <div className="section-divider">Missed Random Attendance — Regularization</div>
      <SettingRow
        label="Allow Regularization for Missed Random Attendance"
        hint="Let users raise requests to justify missed random attendance checks."
        checked={form.randomMissedRegEnabled}
        onChange={(v) => setRandomMissedRegEnabled(form, onChange, v)}
      />
      <FieldError message={errors.randomMissedRegReasonOptions} />
      {form.randomMissedRegEnabled ? (
        <>
          <div className="flat-mode-note">
            The <strong>approval flow</strong>, <strong>time window</strong> and{" "}
            <strong>auto-approve / auto-reject</strong> rules come from the Regularization section.
            Max requests doesn&apos;t apply to these requests. Only the reasons are set here.
          </div>
          {!approvalReady ? (
            <div className="flat-mode-note" style={{ color: "var(--amber-700, #b45309)" }}>
              Users can&apos;t raise these requests until Regularization and its approval flow
              (with at least one level) are turned on.
            </div>
          ) : null}
          <div className="section-divider">Reason options</div>
          {options.length > 0 ? (
            <ReasonOptionsTable
              form={form}
              onChange={onChange}
              listKey="randomMissedRegReasonOptions"
              labelPlaceholder="Network / connectivity issue"
              keyPlaceholder="network_issue"
            />
          ) : (
            <div className="flat-mode-note">
              Add the reasons users can pick when they regularize a missed random check.
            </div>
          )}
          <div className="reg-reason-actions">
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => addReasonOption(form, onChange, "randomMissedRegReasonOptions")}
            >
              + Add reason
            </button>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => resetMissedRandomReasons(form, onChange)}
            >
              Use defaults
            </button>
          </div>
        </>
      ) : null}
    </>
  );
}

function setRandomMissedRegEnabled(
  form: AttendanceConfigForm,
  onChange: ChangeFn,
  enabled: boolean,
) {
  onChange("randomMissedRegEnabled", enabled);
  if (enabled && form.randomMissedRegReasonOptions.length === 0) {
    onChange(
      "randomMissedRegReasonOptions",
      DEFAULT_MISSED_RANDOM_ATTENDANCE_REASON_OPTIONS.map((option) => ({ ...option })),
    );
  }
}

function resetMissedRandomReasons(form: AttendanceConfigForm, onChange: ChangeFn) {
  if (
    form.randomMissedRegReasonOptions.length > 0 &&
    !window.confirm("Replace the current reasons with the default list?")
  ) {
    return;
  }
  onChange(
    "randomMissedRegReasonOptions",
    DEFAULT_MISSED_RANDOM_ATTENDANCE_REASON_OPTIONS.map((option) => ({ ...option })),
  );
}

// ─── Modal ──────────────────────────────────────────────────────────────────

function AddAttendanceTypeModal({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (t: AttendanceTypeForm) => void;
}) {
  const [name, setName] = useState("");
  const [geoTagged, setGeoTagged] = useState(false);
  const [geoFenced, setGeoFenced] = useState(false);
  const [photoRequired, setPhotoRequired] = useState(false);
  const [colour, setColour] = useState("#7c3aed");
  const trimmed = name.trim();

  return (
    <Modal title="Add custom attendance type" onClose={onClose}>
      <FormGroup label="Type name" required>
        <input
          className="form-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Client Visit"
          autoFocus
        />
      </FormGroup>
      <div className="form-row-3">
        <SettingRow label="Geo-tagged" checked={geoTagged} onChange={setGeoTagged} />
        <SettingRow label="Geo-fenced" checked={geoFenced} onChange={setGeoFenced} />
        <SettingRow label="Photo" checked={photoRequired} onChange={setPhotoRequired} />
      </div>
      <FormGroup label="Color">
        <div className="att-type-color">
          <input
            type="color"
            className="att-type-color__picker"
            value={normalizeHexColour(colour)}
            onChange={(e) => setColour(e.target.value)}
          />
          <input
            className="form-input att-type-color__hex"
            value={normalizeHexColour(colour)}
            onChange={(e) => setColour(e.target.value)}
          />
        </div>
      </FormGroup>
      <div className="modal-footer">
        <button className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          disabled={!trimmed}
          onClick={() =>
            onAdd({
              name: trimmed,
              isCustom: true,
              active: true,
              geoTagged,
              geoFenced,
              photoRequired,
              colour: normalizeHexColour(colour),
              imageRecognitionEnabled: false,
              randomAttendanceEnabled: false,
              approvalRequired: false,
              isBypassed: false,
              bypassMessage: "",
            })
          }
        >
          Add type
        </button>
      </div>
    </Modal>
  );
}

// ─── Primitives ───────────────────────────────────────────────────────────────

function Section({
  id,
  title,
  description,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  description: string;
  open?: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className={`config-section${open ? " open" : ""}`} id={`sec-${id}`}>
      <button className="config-head" onClick={onToggle}>
        <div className="config-head-left">
          <div className="config-head-icon" />
          <div>
            <p className="config-head-title">{title}</p>
            <p className="config-head-desc">{description}</p>
          </div>
        </div>
        <span className="config-chevron">&rsaquo;</span>
      </button>
      {open && <div className="config-body">{children}</div>}
    </div>
  );
}

function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="modal-overlay"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal-card">
        <div className="modal-header">
          <h2 className="modal-title">{title}</h2>
          <button className="modal-close" onClick={onClose}>
            &times;
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

function SaveBar({
  dirty,
  saving,
  readOnly = false,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  readOnly?: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  return (
    <div className="save-bar">
      <div className="save-bar-info">
        {readOnly
          ? "View only — you do not have permission to change module configuration."
          : dirty ? (
          <>
            <span className="unsaved-dot" />
            Unsaved changes
          </>
        ) : (
          "All changes saved"
        )}
      </div>
      <div className="save-bar-actions">
        <button
          className="btn btn-secondary"
          onClick={onDiscard}
          disabled={readOnly || saving || !dirty}
        >
          Discard
        </button>
        <button
          className="btn btn-primary"
          onClick={onSave}
          disabled={readOnly || saving}
        >
          {saving ? "Saving\u2026" : "Save"}
        </button>
      </div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        aria-label={ariaLabel}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="toggle-track" />
      <span className="toggle-thumb" />
    </label>
  );
}

function SettingRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="setting-row">
      <div>
        <p className="setting-name">{label}</p>
        {hint && <p className="setting-hint">{hint}</p>}
      </div>
      <Toggle checked={checked} onChange={onChange} />
    </div>
  );
}

function FormGroup({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="form-group">
      <label className="form-label">
        {label}
        {required && <span className="req"> *</span>}
      </label>
      {children}
    </div>
  );
}

function RadioPillGroup({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: { label: string; value: string }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="radio-pill-group">
      {options.map((o) => (
        <label
          key={o.value}
          className={`radio-pill${value === o.value ? " selected" : ""}`}
        >
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            onChange={() => onChange(o.value)}
          />
          {o.label}
        </label>
      ))}
    </div>
  );
}

function WhRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="wh-row">
      <span className="wh-label">{label}</span>
      <input
        type="number"
        step={0.5}
        className="wh-input"
        value={value}
        onChange={(e) => onChange(numberValue(e.target.value))}
      />
      <span className="wh-unit">hrs</span>
    </div>
  );
}

function InfoBanner({ children }: { children: React.ReactNode }) {
  return <div className="info-banner">{children}</div>;
}

function RepeatAlertSettings({
  form,
  errors,
  onChange,
}: {
  form: AttendanceConfigForm;
  errors: Record<string, string>;
  onChange: ChangeFn;
}) {
  const count = form.randomAttendanceRepeatAlertCount;
  const interval = form.randomAttendanceRepeatIntervalMinutes;
  const windowMinutes = form.randomAttendanceResponseWindowMinutes;
  const inputsValid =
    Number.isInteger(count) && count >= 1 && count <= 10 &&
    Number.isInteger(interval) && interval >= 1 && interval <= 60 &&
    windowMinutes >= 5 && windowMinutes <= 60;
  const schedule = inputsValid ? randomRepeatAlertSchedule(count, interval, windowMinutes) : null;
  const liveFitError = schedule && !schedule.fits
    ? repeatAlertsDontFitMessage(schedule.maxThatFit, windowMinutes, interval)
    : undefined;
  const perDay = Math.round(randomAlertsPerDay(form)) * (schedule?.offsets.length ?? 1);

  return (
    <>
      <div className="form-row-2">
        <FormGroup label="Send same alert up to (times)" required>
          <input
            type="number"
            className="form-input"
            min={1}
            max={10}
            step={1}
            value={count}
            onChange={(e) => onChange("randomAttendanceRepeatAlertCount", numberValue(e.target.value))}
          />
          <p className="setting-hint">Times per check, including the first. 1 means no repeats.</p>
        </FormGroup>
        <FormGroup label="Repeat every (minutes)" required>
          <input
            type="number"
            className="form-input"
            min={1}
            max={60}
            step={1}
            value={interval}
            onChange={(e) => onChange("randomAttendanceRepeatIntervalMinutes", numberValue(e.target.value))}
          />
          <p className="setting-hint">Repeats stop as soon as the employee responds.</p>
        </FormGroup>
      </div>
      <FieldError message={errors.randomAttendanceRepeatAlertCount} />
      <FieldError message={errors.randomAttendanceRepeatIntervalMinutes} />
      <FieldError message={liveFitError ?? (schedule?.fits ? undefined : errors.randomAttendanceRepeatAlerts)} />
      {schedule && schedule.fits && count > 1 && (
        <div className="flat-mode-note">
          <strong>Alerts per check:</strong>{" "}
          {schedule.offsets.map((m) => `${m} min`).join(", ")} &middot; marked missed at {windowMinutes} min.
          {" "}Up to {perDay} pushes per day per employee.
        </div>
      )}
    </>
  );
}

function WeekOffRulesSettings({ form, onChange }: { form: AttendanceConfigForm; onChange: ChangeFn }) {
  const startIndex = WEEK_DAYS.indexOf(form.weekStartDay);
  const week = WEEK_DAYS.map((_, i) => WEEK_DAYS[(startIndex + i) % 7]);
  const lastDay = week[6];
  const typeIndex = form.types.findIndex((t) => t.name.trim() === WEEKLY_OFF_TYPE);
  const weeklyOff = form.types[typeIndex];
  const approvalRequired = Boolean(weeklyOff?.active && weeklyOff.approvalRequired);

  return (
    <>
      {weeklyOffNeedsBypass(form) && (
        <div className="warning-banner" role="alert">
          <span>
            <strong>Bypass is off for {WEEKLY_OFF_TYPE}.</strong> Week-offs will be recorded like a check-in instead of
            just marking the day. To fix this, switch on Bypass for {WEEKLY_OFF_TYPE} in Attendance types.
          </span>
        </div>
      )}
      <div className="form-row-2">
        <div className="form-group">
          <label className="form-label" htmlFor="week-start-day">Week starts on</label>
          <select
            id="week-start-day"
            className="form-input"
            value={form.weekStartDay}
            onChange={(e) => onChange("weekStartDay", e.target.value as WeekDay)}
          >
            {WEEK_DAYS.map((day) => (
              <option key={day} value={day}>{day}</option>
            ))}
          </select>
        </div>
        <div className="form-group">
          <label className="form-label" htmlFor="week-end-day">Week ends on</label>
          <input id="week-end-day" className="form-input" value={lastDay} disabled readOnly />
        </div>
      </div>

      <SettingRow
        label="Apply week-off automatically on the last day"
        hint={`If an employee takes no week-off that week, ${lastDay} is marked as week-off and they can't check in that day.`}
        checked={form.weekOffAutoApplyEnabled}
        onChange={(v) => onChange("weekOffAutoApplyEnabled", v)}
      />
      {form.weekOffAutoApplyEnabled && (
        <ol className="weekoff-week" aria-label={`Week from ${form.weekStartDay} to ${lastDay}`}>
          {week.map((day, i) => (
            <li key={day} className={i === 6 ? "auto" : undefined}>
              <span>{day.slice(0, 3)}</span>
              <span>{i === 6 ? "Auto off" : "Open"}</span>
            </li>
          ))}
        </ol>
      )}

      <FormGroup label="Limit week-offs">
        <RadioPillGroup
          name="weekOffLimitPeriod"
          value={form.weekOffLimitPeriod}
          onChange={(v) => onChange("weekOffLimitPeriod", v as WeekOffLimitPeriod)}
          options={[
            { label: "No limit", value: "None" },
            { label: "Weekly", value: "Weekly" },
            { label: "Monthly", value: "Monthly" },
          ]}
        />
      </FormGroup>
      {form.weekOffLimitPeriod !== "None" && (
        <div className="form-group">
          <label className="form-label" htmlFor="week-off-max">
            Week-offs allowed per {form.weekOffLimitPeriod === "Weekly" ? "week" : "calendar month"}
            <span className="req"> *</span>
          </label>
          <input
            id="week-off-max"
            type="number"
            className="form-input"
            min={1}
            max={form.weekOffLimitPeriod === "Weekly" ? 7 : 31}
            step={1}
            value={form.weekOffMax}
            onChange={(e) => onChange("weekOffMax", numberValue(e.target.value))}
          />
          <p className="setting-hint">
            Extra week-off requests are refused.
            {form.weekOffLimitPeriod === "Monthly" && form.weekOffAutoApplyEnabled &&
              " Automatic week-offs also stop once this limit is reached."}
          </p>
          <FieldError message={weekOffLimitError(form)} />
        </div>
      )}

      <div className="setting-row">
        <div>
          <p className="setting-name">Week-off needs approval</p>
          <p className="setting-hint">
            {!weeklyOff?.active
              ? `Switch on the "${WEEKLY_OFF_TYPE}" attendance type to use this.`
              : approvalRequired
                ? "Uses the approval levels set in Regularization."
                : "Off means week-offs are approved automatically. Requests for past days still follow Regularization."}
          </p>
        </div>
        <Toggle
          ariaLabel="Week-off needs approval"
          checked={approvalRequired}
          disabled={!weeklyOff?.active}
          onChange={(v) => updateType(form, onChange, typeIndex, "approvalRequired", v)}
        />
      </div>

      <SettingRow
        label="Use fixed day from User Master"
        hint="Marks each employee's own week-off day from their User Master record."
        checked={form.autoWeekOffEnabled}
        onChange={(v) => onChange("autoWeekOffEnabled", v)}
      />
    </>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="field-error">{message}</p>;
}

function numberValue(raw: string): number {
  const n = parseFloat(raw);
  return Number.isNaN(n) ? 0 : n;
}
