"use client";

import { useEffect, useId, useState } from "react";
import {
  attendanceConfigService,
  isBlockedEmployeeCode,
  parseEmployeeCodes,
  RANDOM_ATTENDANCE_MAX_HOURS_AFTER_CHECK_IN,
  randomAlertExample,
  type AttendanceConfigForm,
  type RandomAttendanceEmployeeCheck,
} from "@/lib/api/attendance-config";

interface Props {
  form: AttendanceConfigForm;
  errors: Record<string, string>;
  onChange: <K extends keyof AttendanceConfigForm>(key: K, value: AttendanceConfigForm[K]) => void;
}

const STATUS_LABEL: Record<RandomAttendanceEmployeeCheck["status"], string> = {
  OK: "Will get the alert",
  NOT_FOUND: "Code not found",
  INACTIVE: "Inactive employee",
  NOT_IN_CONFIG: "Not in this configuration",
};

export function AfterCheckInSettings({ form, errors, onChange }: Props) {
  const id = useId();
  const [checkInTime, setCheckInTime] = useState("10:00");
  const example = randomAlertExample(
    checkInTime,
    form.randomAttendanceHoursAfterCheckIn,
    form.randomAttendanceResponseWindowMinutes,
  );

  return (
    <div className="form-row-2">
      <div className="form-group">
        <label className="form-label" htmlFor={`${id}-hours`}>
          Hours after check-in<span className="req"> *</span>
        </label>
        <input
          id={`${id}-hours`}
          type="number"
          className="form-input"
          min={1}
          max={RANDOM_ATTENDANCE_MAX_HOURS_AFTER_CHECK_IN}
          step={1}
          value={form.randomAttendanceHoursAfterCheckIn || ""}
          onChange={(e) => onChange("randomAttendanceHoursAfterCheckIn", Number(e.target.value))}
        />
        {errors.randomAttendanceHoursAfterCheckIn && (
          <p className="field-error" role="alert">{errors.randomAttendanceHoursAfterCheckIn}</p>
        )}
        <p className="setting-hint">Once a day. No alert if they check out first.</p>
      </div>
      <div className="form-group">
        <label className="form-label" htmlFor={`${id}-example`}>Try a check-in time</label>
        <input
          id={`${id}-example`}
          type="time"
          className="form-input"
          value={checkInTime}
          onChange={(e) => setCheckInTime(e.target.value)}
        />
        <p className="setting-hint" aria-live="polite">
          {example
            ? `Alert at ${example.alertAt}, respond by ${example.respondBy}`
            : "Enter valid values to see the alert time"}
        </p>
      </div>
    </div>
  );
}

export function SelectedEmployeesSettings({ form, errors, onChange, projectId }: Props & { projectId: string }) {
  const id = useId();
  const [result, setResult] = useState<{ key: string; rows?: RandomAttendanceEmployeeCheck[] } | null>(null);
  const codes = parseEmployeeCodes(form.randomAttendanceEmployeeCodes);
  const requestKey = JSON.stringify([projectId, codes, form.applicableDesignations]);

  useEffect(() => {
    const [project, employeeCodes, designationIds] = JSON.parse(requestKey) as [string, string[], string[]];
    if (employeeCodes.length === 0) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      attendanceConfigService
        .checkRandomAttendanceEmployees(project, employeeCodes, designationIds)
        .then((rows) => !cancelled && setResult({ key: requestKey, rows }))
        .catch(() => !cancelled && setResult({ key: requestKey }));
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [requestKey]);

  const current = result?.key === requestKey ? result : null;
  const rows = codes.length > 0 ? current?.rows : undefined;
  const willGet = rows?.filter((row) => row.status === "OK").length ?? 0;
  const blocked = rows?.filter((row) => isBlockedEmployeeCode(row, form.randomAttendanceSavedEmployeeCodes)).length ?? 0;
  const stopped = (rows?.length ?? 0) - willGet - blocked;

  return (
    <div className="form-group">
      <label className="form-label" htmlFor={`${id}-codes`}>
        Employee codes<span className="req"> *</span>
      </label>
      <textarea
        id={`${id}-codes`}
        className="form-input"
        rows={4}
        value={form.randomAttendanceEmployeeCodes}
        onChange={(e) => onChange("randomAttendanceEmployeeCodes", e.target.value)}
      />
      <p className="setting-hint">Paste from Excel, one code per line or separated by commas.</p>
      {errors.randomAttendanceEmployeeCodes && (
        <p className="field-error" role="alert">{errors.randomAttendanceEmployeeCodes}</p>
      )}
      {codes.length > 0 && (
        <p aria-live="polite" style={{ fontSize: 13, fontWeight: 600, margin: "12px 0 6px" }}>
          {rows
            ? [
                `${willGet} will get the alert`,
                blocked > 0 && `${blocked} need fixing`,
                stopped > 0 && `${stopped} no longer get it`,
              ].filter(Boolean).join(", ")
            : current
              ? "Couldn't check the codes. They will be checked when you save."
              : "Checking codes…"}
        </p>
      )}
      {rows && (
        <ul style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 240, overflowY: "auto" }}>
          {rows.map((row) => (
            <li
              key={row.employeeCode}
              style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 13, padding: "7px 0", borderTop: "1px solid #e5e7eb" }}
            >
              <span>{[row.employeeCode, row.name, row.designation].filter(Boolean).join(" · ")}</span>
              <span
                style={{
                  color:
                    row.status === "OK"
                      ? "#15803d"
                      : isBlockedEmployeeCode(row, form.randomAttendanceSavedEmployeeCodes)
                        ? "#dc2626"
                        : "#b45309",
                }}
              >
                {STATUS_LABEL[row.status]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
