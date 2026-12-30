import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG_FORM,
  docToForm,
  isBlockedEmployeeCode,
  isValidHoursAfterCheckIn,
  parseEmployeeCodes,
  randomAlertExample,
  formToDto,
  normalizeTakeOver,
  randomRepeatAlertSchedule,
  repeatAlertsDontFitMessage,
  weekOffLimitError,
  weeklyOffNeedsBypass,
  type AttendanceConfigDoc,
  type AttendanceConfigForm,
  type AttendanceTypeForm,
} from "./attendance-config";

/** INF2-2569 — per-attendance-type Approval toggle. */
describe("attendance type Approval mapping", () => {
  const type = (overrides: Partial<AttendanceTypeForm> = {}): AttendanceTypeForm => ({
    name: "Training",
    isCustom: false,
    active: true,
    geoTagged: false,
    geoFenced: false,
    photoRequired: false,
    colour: "#3377ff",
    imageRecognitionEnabled: false,
    randomAttendanceEnabled: false,
    approvalRequired: false,
    isBypassed: false,
    bypassMessage: "",
    ...overrides,
  });

  const form = (types: AttendanceTypeForm[]): AttendanceConfigForm => ({
    ...DEFAULT_CONFIG_FORM,
    types,
  });

  describe("formToDto", () => {
    it("sends the flag for an active type", () => {
      const dto = formToDto(form([type({ approvalRequired: true })]));
      expect(dto.attendanceTypes[0].isApprovalRequired).toBe(true);
    });

    it("keeps the flag on a BYPASSED type — Training and Store Closed are the use case", () => {
      const dto = formToDto(form([type({ approvalRequired: true, isBypassed: true })]));
      expect(dto.attendanceTypes[0].isApprovalRequired).toBe(true);
      // the geo/photo flags are still cleared by bypass, as before
      expect(dto.attendanceTypes[0].isGeoTagged).toBe(false);
    });

    it("forces the flag off for an inactive type", () => {
      const dto = formToDto(form([type({ approvalRequired: true, active: false })]));
      expect(dto.attendanceTypes[0].isApprovalRequired).toBe(false);
    });
  });

  describe("docToForm", () => {
    const doc = (attendanceTypes: Record<string, unknown>[]) =>
      ({ _id: "c1", attendanceTypes } as unknown as AttendanceConfigDoc);

    it("round-trips the flag", () => {
      const result = docToForm(doc([{ name: "Training", isActive: true, isApprovalRequired: true }]));
      expect(result.types[0].approvalRequired).toBe(true);
    });

    it("preserves the flag for a bypassed type", () => {
      const result = docToForm(
        doc([{ name: "Store Closed", isActive: true, isBypassed: true, isApprovalRequired: true }]),
      );
      expect(result.types[0].approvalRequired).toBe(true);
    });

    it("clears the flag for an inactive type", () => {
      const result = docToForm(doc([{ name: "Old", isActive: false, isApprovalRequired: true }]));
      expect(result.types[0].approvalRequired).toBe(false);
    });

    it("defaults to off for a config saved before the feature existed", () => {
      const result = docToForm(doc([{ name: "Present", isActive: true }]));
      expect(result.types[0].approvalRequired).toBe(false);
    });
  });

  it("round-trips through docToForm -> formToDto unchanged", () => {
    const original = docToForm(
      doc1([{ name: "Training", isActive: true, isApprovalRequired: true }]),
    );
    const dto = formToDto(original);
    expect(dto.attendanceTypes[0].isApprovalRequired).toBe(true);
  });

  function doc1(attendanceTypes: Record<string, unknown>[]) {
    return { _id: "c1", attendanceTypes } as unknown as AttendanceConfigDoc;
  }
});

describe("regularization per-level auto actions", () => {
  const doc = (regularization: Record<string, unknown>) =>
    ({ _id: "c1", attendanceTypes: [], regularization } as unknown as AttendanceConfigDoc);
  const actions = (form: AttendanceConfigForm) =>
    form.approvalLevels.map((level) => [level.autoAction, level.autoActionDays]);

  describe("docToForm", () => {
    it("reads per-level actions, defaulting a level without an entry to no action", () => {
      const form = docToForm(doc({
        approvalHierarchy: ["d1", "d2", "d3"],
        approvalLevelAutoActions: [
          { level: 1, autoAction: "AutoApprove", autoActionDays: 3 },
          { level: 2, autoAction: "AutoReject", autoActionDays: 4 },
        ],
      }));

      expect(actions(form)).toEqual([["AutoApprove", 3], ["AutoReject", 4], ["None", 0]]);
      expect(form.regAutoActionsFromLegacy).toBe(false);
    });

    it("maps a legacy auto-approval rule onto every level", () => {
      const form = docToForm(doc({
        approvalHierarchy: ["d1", "d2"],
        autoApprovalRules: { isEnabled: true, afterDays: 3, approveAllLevels: false },
      }));

      expect(actions(form)).toEqual([["AutoApprove", 3], ["AutoApprove", 3]]);
      expect(form.regAutoActionsFromLegacy).toBe(true);
    });

    it("gives every level the full days for approve-all-levels, so the Project Admin keeps them too", () => {
      const form = docToForm(doc({
        approvalHierarchy: ["d1", "d2", "d3"],
        autoApprovalRules: { isEnabled: true, afterDays: 3, approveAllLevels: true },
      }));

      expect(actions(form)).toEqual([["AutoApprove", 3], ["AutoApprove", 3], ["AutoApprove", 3]]);
      expect(form.regAutoActionsFromLegacy).toBe(true);
    });

    it("uses the legacy rule that fired first: reject when it has fewer days, approve on a tie", () => {
      const rejectFirst = docToForm(doc({
        approvalHierarchy: ["d1", "d2"],
        autoApprovalRules: { isEnabled: true, afterDays: 5 },
        autoRejectRules: { isEnabled: true, afterDays: 2 },
      }));
      const tie = docToForm(doc({
        approvalHierarchy: ["d1"],
        autoApprovalRules: { isEnabled: true, afterDays: 3 },
        autoRejectRules: { isEnabled: true, afterDays: 3 },
      }));

      expect(actions(rejectFirst)).toEqual([["AutoReject", 2], ["AutoReject", 2]]);
      expect(actions(tie)).toEqual([["AutoApprove", 3]]);
    });

    it("treats disabled or free-text legacy rules as no action", () => {
      const form = docToForm(doc({
        approvalHierarchy: ["d1"],
        autoApprovalRules: { isEnabled: false, afterDays: 3 },
        autoRejectRules: "Reject after 3 days",
      }));

      expect(actions(form)).toEqual([["None", 0]]);
      expect(form.regAutoActionsFromLegacy).toBe(false);
    });
  });

  describe("formToDto", () => {
    it("sends per-level actions numbered after dropping empty levels, with the legacy rules disabled", () => {
      const dto = formToDto({
        ...DEFAULT_CONFIG_FORM,
        approvalLevels: [
          { designationId: "d1", designationName: "", autoAction: "AutoApprove", autoActionDays: 3 },
          { designationId: " ", designationName: "", autoAction: "AutoReject", autoActionDays: 9 },
          { designationId: "d2", designationName: "", autoAction: "AutoReject", autoActionDays: 4 },
          { designationId: "d3", designationName: "", autoAction: "None", autoActionDays: 7 },
        ],
      });

      expect(dto.regularization.approvalHierarchy).toEqual(["d1", "d2", "d3"]);
      expect(dto.regularization.approvalLevelAutoActions).toEqual([
        { level: 1, autoAction: "AutoApprove", autoActionDays: 3 },
        { level: 2, autoAction: "AutoReject", autoActionDays: 4 },
        { level: 3, autoAction: "None", autoActionDays: 0 },
      ]);
      expect(dto.regularization.autoApprovalRules).toEqual({ isEnabled: false, afterDays: 0, approveAllLevels: false });
      expect(dto.regularization.autoRejectRules).toEqual({ isEnabled: false, afterDays: 0 });
    });

    it("round-trips per-level actions through docToForm -> formToDto", () => {
      const levels = [
        { level: 1, autoAction: "AutoApprove", autoActionDays: 3 },
        { level: 2, autoAction: "AutoReject", autoActionDays: 4 },
      ];
      const dto = formToDto(docToForm(doc({ approvalHierarchy: ["d1", "d2"], approvalLevelAutoActions: levels })));

      expect(dto.regularization.approvalLevelAutoActions).toEqual(levels);
    });
  });

  describe("level take-over", () => {
    const level = (autoAction: "None" | "AutoApprove" | "AutoReject", autoActionDays: number, takeOver = false) => ({
      designationId: "d",
      designationName: "",
      autoAction,
      autoActionDays,
      takeOverFromPreviousLevel: takeOver,
    });

    it("reads the flag and keeps the previous level's days as its wait", () => {
      const form = docToForm(doc({
        approvalHierarchy: ["d1", "d2"],
        approvalLevelAutoActions: [
          { level: 1, autoAction: "None", autoActionDays: 3 },
          { level: 2, autoAction: "AutoReject", autoActionDays: 2, takeOverFromPreviousLevel: true },
        ],
      }));

      expect(actions(form)).toEqual([["None", 3], ["AutoReject", 2]]);
      expect(form.approvalLevels.map((l) => l.takeOverFromPreviousLevel)).toEqual([false, true]);
    });

    it("sends the flag only when it is on, with the previous level's days", () => {
      const dto = formToDto({
        ...DEFAULT_CONFIG_FORM,
        approvalLevels: [
          { ...level("None", 3), designationId: "d1" },
          { ...level("AutoReject", 2, true), designationId: "d2" },
          { ...level("None", 5), designationId: "d3" },
        ],
      });

      expect(dto.regularization.approvalLevelAutoActions).toEqual([
        { level: 1, autoAction: "None", autoActionDays: 3 },
        { level: 2, autoAction: "AutoReject", autoActionDays: 2, takeOverFromPreviousLevel: true },
        { level: 3, autoAction: "None", autoActionDays: 0 },
      ]);
    });

    it("round-trips a take-over through docToForm -> formToDto", () => {
      const levels = [
        { level: 1, autoAction: "None", autoActionDays: 3 },
        { level: 2, autoAction: "None", autoActionDays: 4, takeOverFromPreviousLevel: true },
        { level: 3, autoAction: "AutoApprove", autoActionDays: 1, takeOverFromPreviousLevel: true },
      ];
      const dto = formToDto(docToForm(doc({ approvalHierarchy: ["d1", "d2", "d3"], approvalLevelAutoActions: levels })));

      expect(dto.regularization.approvalLevelAutoActions).toEqual(levels);
    });

    it("drops a flag on the first level or after a level with an auto action, and zeroes days nobody waits on", () => {
      expect(normalizeTakeOver([
        level("None", 3, true),
        level("AutoApprove", 2),
        level("None", 4, true),
      ])).toEqual([
        level("None", 0),
        level("AutoApprove", 2),
        level("None", 0),
      ]);
    });

    it("clears a flag when a removed level leaves an auto action before it", () => {
      const remaining = [level("AutoReject", 2), level("None", 0, true)];

      expect(normalizeTakeOver(remaining).map((l) => l.takeOverFromPreviousLevel)).toEqual([false, false]);
    });
  });
});

describe("night checkout buffer mapping", () => {
  it.each([0, 90, 180])("preserves %i minutes through edit serialization", (minutes) => {
    const form = docToForm({ _id: "c1", shiftManagement: { isEnabled: true, assignmentMode: "USER_MASTER", zeroHoursBypassEnabled: true, bypassAttendanceTypes: [], nightCycleResetBufferMinutes: minutes } } as AttendanceConfigDoc);
    expect(form.nightCycleResetBufferMinutes).toBe(minutes);
    expect(formToDto(form).shiftManagement.nightCycleResetBufferMinutes).toBe(minutes);
  });
  it("defaults to three hours without replacing explicit zero", () => {
    expect(docToForm(null).nightCycleResetBufferMinutes).toBe(180);
  });
  it.each([-1, 181, 1.5])("rejects invalid buffer %s", (minutes) => {
    expect(() => formToDto({ ...DEFAULT_CONFIG_FORM, nightCycleResetBufferMinutes: minutes })).toThrow();
  });
});

describe("Attendance additional-submission limit mapping", () => {
  it("defaults older configurations to zero", () => {
    expect(docToForm(null).regMaximumResubmissionAttempts).toBe("0");
  });

  it.each([0, 4])("round-trips %s independently of regularization/monthly toggles", (limit) => {
    const loaded = docToForm({ regularization: { maximumResubmissionAttempts: limit } } as AttendanceConfigDoc);
    expect(loaded.regMaximumResubmissionAttempts).toBe(String(limit));
    const payload = formToDto({ ...loaded, regularizationEnabled: false, regMaxRequestsEnabled: false });
    expect(payload.regularization.maximumResubmissionAttempts).toBe(limit);
  });

  it("rejects blank/fractional state rather than sending an implicit zero", () => {
    for (const value of ["", "1.5"]) {
      expect(() => formToDto({ ...DEFAULT_CONFIG_FORM, regMaximumResubmissionAttempts: value })).toThrow();
    }
  });
});

describe("random attendance repeat alerts", () => {
  it("defaults to a single alert every 5 minutes for configs saved before the setting", () => {
    const form = docToForm({ randomAttendance: { isEnabled: true, responseWindowMinutes: 15 } } as unknown as AttendanceConfigDoc);
    expect(form.randomAttendanceRepeatAlertCount).toBe(1);
    expect(form.randomAttendanceRepeatIntervalMinutes).toBe(5);
  });

  it("loads stored values and sends them back on save", () => {
    const form = docToForm({
      randomAttendance: { isEnabled: true, responseWindowMinutes: 15, repeatAlertCount: 3, repeatIntervalMinutes: 4 },
    } as unknown as AttendanceConfigDoc);
    expect(form.randomAttendanceRepeatAlertCount).toBe(3);
    expect(form.randomAttendanceRepeatIntervalMinutes).toBe(4);
    const dto = formToDto(form);
    expect(dto.randomAttendance.repeatAlertCount).toBe(3);
    expect(dto.randomAttendance.repeatIntervalMinutes).toBe(4);
  });

  it("lists the alert times that fit before the window closes", () => {
    expect(randomRepeatAlertSchedule(3, 5, 15)).toEqual({ offsets: [0, 5, 10], maxThatFit: 3, fits: true });
    expect(randomRepeatAlertSchedule(1, 5, 15)).toEqual({ offsets: [0], maxThatFit: 3, fits: true });
  });

  it("flags repeats that reach the end of the window, matching the backend rule", () => {
    const schedule = randomRepeatAlertSchedule(4, 5, 15);
    expect(schedule.fits).toBe(false);
    expect(schedule.maxThatFit).toBe(3);
    expect(randomRepeatAlertSchedule(3, 7, 15).fits).toBe(true); // 0, 7, 14
    expect(randomRepeatAlertSchedule(3, 8, 15).fits).toBe(false); // 16 >= 15
  });

  it("explains how many alerts fit", () => {
    expect(repeatAlertsDontFitMessage(3, 15, 5)).toBe(
      "Only 3 alerts fit in a 15-minute window at 5-minute gaps. Lower the count or the gap, or increase the response window.",
    );
    expect(repeatAlertsDontFitMessage(1, 5, 10)).toContain("Only 1 alert fit");
  });
});

describe("week-off rules (INF2-3196)", () => {
  const rules = { weekStartDay: "Sunday", isAutoApplyEnabled: true, limitPeriod: "Weekly", maxWeekOffs: 1 };
  const doc = (leaveModule?: unknown) => ({ _id: "c1", leaveModule } as unknown as AttendanceConfigDoc);

  it("sends nothing new for a project that does not use the rules", () => {
    expect(formToDto(docToForm(doc({ autoWeekOff: true }))).leaveModule).toEqual({ autoWeekOff: true });
    expect(formToDto(DEFAULT_CONFIG_FORM).leaveModule).toEqual({ autoWeekOff: false });
  });

  it("round-trips saved rules", () => {
    expect(formToDto(docToForm(doc({ autoWeekOff: false, weekOffRules: rules }))).leaveModule)
      .toEqual({ autoWeekOff: false, weekOffRules: rules });
  });

  it("sends the rules once an admin changes any of them", () => {
    for (const change of [
      { weekStartDay: "Monday" },
      { weekOffAutoApplyEnabled: true },
      { weekOffLimitPeriod: "Monthly", weekOffMax: 4 },
    ] as Partial<AttendanceConfigForm>[]) {
      expect(formToDto({ ...DEFAULT_CONFIG_FORM, ...change }).leaveModule?.weekOffRules).toBeDefined();
    }
  });

  it("sends switched-off rules when some are stored, because the backend keeps omitted ones", () => {
    const form = {
      ...docToForm(doc({ autoWeekOff: false, weekOffRules: rules })),
      weekOffAutoApplyEnabled: false,
      weekOffLimitPeriod: "None" as const,
    };
    expect(formToDto(form).leaveModule?.weekOffRules)
      .toEqual({ weekStartDay: "Sunday", isAutoApplyEnabled: false, limitPeriod: "None" });
  });

  it("checks the limit only when one is set", () => {
    expect(weekOffLimitError({ weekOffLimitPeriod: "None", weekOffMax: 0 })).toBeUndefined();
    expect(weekOffLimitError({ weekOffLimitPeriod: "Weekly", weekOffMax: 7 })).toBeUndefined();
    expect(weekOffLimitError({ weekOffLimitPeriod: "Monthly", weekOffMax: 8 })).toBeUndefined();
    for (const weekOffMax of [0, 1.5, 8]) {
      expect(weekOffLimitError({ weekOffLimitPeriod: "Weekly", weekOffMax })).toBe("Enter a whole number from 1 to 7.");
    }
  });

  it("flags Weekly Off without Bypass only when week-offs can be recorded", () => {
    const form = (type: Partial<AttendanceTypeForm>, rest: Partial<AttendanceConfigForm> = {}) => ({
      ...DEFAULT_CONFIG_FORM,
      ...rest,
      types: DEFAULT_CONFIG_FORM.types.map((t) => (t.name === "Weekly Off" ? { ...t, ...type } : t)),
    });
    expect(weeklyOffNeedsBypass(DEFAULT_CONFIG_FORM)).toBe(false);
    expect(weeklyOffNeedsBypass(form({ isBypassed: false }))).toBe(true);
    expect(weeklyOffNeedsBypass(form({ isBypassed: false, active: false }))).toBe(false);
    expect(weeklyOffNeedsBypass(form({ isBypassed: false, active: false }, { weekOffAutoApplyEnabled: true }))).toBe(true);
    expect(weeklyOffNeedsBypass(form({ isBypassed: false, active: false }, { autoWeekOffEnabled: true }))).toBe(true);
    expect(weeklyOffNeedsBypass({ ...DEFAULT_CONFIG_FORM, types: [] })).toBe(false);
  });
});

/** INF2-3203 — grooming checks chosen per project. */
describe("grooming checks mapping", () => {
  const doc = (complianceChecks?: string[]) =>
    ({ _id: "c1", attendanceTypes: [], imageRecognition: { isEnabled: true, complianceChecks } }) as unknown as AttendanceConfigDoc;

  it("round-trips the saved checks", () => {
    const form = docToForm(doc(["hair", "logo", "beard", "shoes"]));
    expect(form.groomingResultEnabled).toBe(true);
    expect(formToDto(form).imageRecognition).toEqual({
      isEnabled: true,
      complianceChecks: ["hair", "logo", "beard", "shoes"],
    });
  });

  it("stays off when nothing is saved, and suggests every check except the logo", () => {
    for (const saved of [undefined, []]) {
      const form = docToForm(doc(saved));
      expect(form.groomingResultEnabled).toBe(false);
      expect(form.groomingChecks).toEqual(["hair", "beard", "shoes"]);
      expect(formToDto(form).imageRecognition.complianceChecks).toEqual([]);
    }
  });
});

describe("random attendance timing and selected employees", () => {
  const doc = (randomAttendance: object) => ({ randomAttendance }) as unknown as AttendanceConfigDoc;

  it("reads a config saved before these settings as fixed times for everyone", () => {
    const form = docToForm(doc({ isEnabled: true, fromTime: "09:00", tillTime: "17:00", maxNotificationsPerDay: 3 }));
    expect(form.randomAttendanceTiming).toBe("FIXED_WINDOW");
    expect(form.randomAttendanceAudience).toBe("ALL");
    const dto = formToDto(form).randomAttendance;
    expect(dto).toMatchObject({
      timing: "FIXED_WINDOW", audience: "ALL", fromTime: "09:00", tillTime: "17:00", maxNotificationsPerDay: 3,
    });
    expect(dto).not.toHaveProperty("employeeCodes");
  });

  it("round-trips after check-in for selected employees, once a day", () => {
    const form = docToForm(doc({
      isEnabled: true, timing: "AFTER_CHECK_IN", hoursAfterCheckIn: 6, audience: "SELECTED",
      employeeCodes: ["E1", "E2"], maxNotificationsPerDay: 5,
    }));
    expect(form.randomAttendanceEmployeeCodes).toBe("E1\nE2");
    expect(formToDto(form).randomAttendance).toMatchObject({
      timing: "AFTER_CHECK_IN", hoursAfterCheckIn: 6, audience: "SELECTED", employeeCodes: ["E1", "E2"], maxNotificationsPerDay: 1,
    });
  });

  it("leaves the new settings out while random attendance is off", () => {
    const dto = formToDto(docToForm(doc({ isEnabled: false, audience: "SELECTED", employeeCodes: ["E1"] }))).randomAttendance;
    for (const field of ["timing", "hoursAfterCheckIn", "audience", "employeeCodes"]) expect(dto).not.toHaveProperty(field);
  });

  it("parses codes pasted from Excel or typed with commas, without repeats", () => {
    expect(parseEmployeeCodes("E1\r\n e2 ,E3;;\tE1\n\nE2")).toEqual(["E1", "e2", "E3"]);
    expect(parseEmployeeCodes(" \n, ")).toEqual([]);
  });

  it("blocks new bad codes but not ones already saved", () => {
    const row = { employeeCode: "E1", name: null, designation: null, status: "INACTIVE" as const };
    expect(isBlockedEmployeeCode(row, [])).toBe(true);
    expect(isBlockedEmployeeCode(row, ["e1"])).toBe(false);
    expect(isBlockedEmployeeCode({ ...row, status: "OK" }, [])).toBe(false);
  });

  it("shows the alert and respond-by time for a check-in", () => {
    expect(randomAlertExample("10:00", 4, 15)).toEqual({ alertAt: "2:00 pm", respondBy: "2:15 pm" });
    expect(randomAlertExample("21:50", 2, 15)).toEqual({ alertAt: "11:50 pm", respondBy: "12:05 am next day" });
    expect(randomAlertExample("10:00", 0, 15)).toBeNull();
    expect(randomAlertExample("", 4, 15)).toBeNull();
    expect([1, 12, 0, 13, 2.5].map(isValidHoursAfterCheckIn)).toEqual([true, true, false, false, false]);
  });
});

describe("missed check-out counts as Absent", () => {
  it("is off for configurations saved without the setting", () => {
    expect(docToForm({ workingHours: { isEnabled: false } } as AttendanceConfigDoc).missedCheckOutAbsent).toBe(false);
  });

  it("loads and saves the setting with working hours off", () => {
    const form = docToForm({
      workingHours: { isEnabled: false, markAbsentOnMissedCheckOut: true },
    } as AttendanceConfigDoc);
    expect(form.missedCheckOutAbsent).toBe(true);
    expect(formToDto(form).workingHours).toMatchObject({
      isEnabled: false,
      enableSinglePunchLogic: false,
      markAbsentOnMissedCheckOut: true,
    });
  });
});
