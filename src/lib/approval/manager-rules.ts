export type Manager = "MANAGER_1" | "MANAGER_2";
type Fallback = "PROJECT_ADMIN" | "AUTO_APPROVE" | "AUTO_REJECT";
export interface ManagerLevel {
  name: string;
  approverType: Manager;
  mode: "App" | "Web" | "Both";
  timeLimitDays: number;
  timeoutAction: Fallback | "MOVE_TO_NEXT";
  noNextLevelAction?: Fallback;
  missingApproverAction: "SKIP" | "PROJECT_ADMIN" | "BLOCK_SUBMISSION";
  deactivatedApproverAction: "MOVE_TO_NEXT" | "PROJECT_ADMIN";
}
export interface Escalation {
  projectAdminEscalationEnabled?: boolean;
  allLevelsSkippedAction?: "BLOCK_SUBMISSION" | "PROJECT_ADMIN" | "V5_FINANCE";
  blockMessage?: string;
}
export interface Rules extends Required<Escalation> {
  levels: ManagerLevel[];
  notifyApproverOnRoute: boolean;
}

export function newLevel(index: number): ManagerLevel {
  return {
    name: "L" + (index + 1) + " Manager",
    approverType: index === 0 ? "MANAGER_1" : "MANAGER_2",
    mode: "Both",
    timeLimitDays: 10,
    timeoutAction: "AUTO_REJECT",
    missingApproverAction: "SKIP",
    deactivatedApproverAction: "MOVE_TO_NEXT",
  };
}
export function newRules(): Rules {
  return {
    levels: [newLevel(0)],
    notifyApproverOnRoute: false,
    projectAdminEscalationEnabled: true,
    allLevelsSkippedAction: "PROJECT_ADMIN",
    blockMessage: "",
  };
}
export function settings({
  projectAdminEscalationEnabled,
  allLevelsSkippedAction,
  blockMessage,
}: Escalation): Escalation {
  return { projectAdminEscalationEnabled, allLevelsSkippedAction, blockMessage };
}
export function readSettings(raw: Record<string, unknown>): Escalation {
  const skipped = raw.allLevelsSkippedAction;
  return {
    projectAdminEscalationEnabled: raw.projectAdminEscalationEnabled !== false,
    allLevelsSkippedAction:
      skipped === "PROJECT_ADMIN" || skipped === "BLOCK_SUBMISSION" || skipped === "V5_FINANCE"
        ? skipped
        : undefined,
    blockMessage: typeof raw.blockMessage === "string" ? raw.blockMessage : undefined,
  };
}
export function readLevel(raw: Record<string, unknown>): ManagerLevel | undefined {
  const { approverType, mode } = raw;
  if (approverType !== "MANAGER_1" && approverType !== "MANAGER_2") return;
  const { timeoutAction, noNextLevelAction, missingApproverAction, deactivatedApproverAction } =
    raw as Partial<ManagerLevel>;
  if (!timeoutAction || !missingApproverAction || !deactivatedApproverAction)
    throw Error("Incomplete manager rules. Reload the configuration before editing.");
  return {
    name: String(raw.name ?? raw.label ?? ""),
    approverType,
    mode: mode === "Web" || mode === "App" ? mode : "Both",
    timeLimitDays: Number(raw.timeLimitDays),
    timeoutAction,
    noNextLevelAction,
    missingApproverAction,
    deactivatedApproverAction,
  };
}
export function loadRules(config: Escalation, levels: ManagerLevel[], notify = false): Rules | undefined {
  if (!levels.length) return;
  return {
    levels,
    notifyApproverOnRoute: notify,
    projectAdminEscalationEnabled: config.projectAdminEscalationEnabled !== false,
    allLevelsSkippedAction: config.allLevelsSkippedAction ?? "PROJECT_ADMIN",
    blockMessage: config.blockMessage ?? "",
  };
}
export function cleanLevel(l: ManagerLevel) {
  return {
    ...l,
    name: l.name.trim(),
    noNextLevelAction: l.timeoutAction === "MOVE_TO_NEXT" ? l.noNextLevelAction : undefined,
  };
}
export function blocking(r: Rules) {
  return (
    r.allLevelsSkippedAction === "BLOCK_SUBMISSION" ||
    r.levels.some((l) => l.missingApproverAction === "BLOCK_SUBMISSION")
  );
}
export function disableAdmin(r: Rules) {
  const changes: string[] = [];
  const levels = r.levels.map((source, i) => {
    const l = { ...source };
    const name = l.name || "Level " + (i + 1);
    if (l.timeoutAction === "PROJECT_ADMIN") {
      changes.push(name + " timeout → Auto-reject");
      l.timeoutAction = "AUTO_REJECT";
    }
    if (l.noNextLevelAction === "PROJECT_ADMIN") {
      changes.push(name + " with no next manager → Auto-reject");
      l.noNextLevelAction = "AUTO_REJECT";
    }
    if (l.missingApproverAction === "PROJECT_ADMIN") {
      changes.push(name + " not mapped → Skip");
      l.missingApproverAction = "SKIP";
    }
    if (l.deactivatedApproverAction === "PROJECT_ADMIN") {
      changes.push(name + " deactivated → Move to next level");
      l.deactivatedApproverAction = "MOVE_TO_NEXT";
    }
    return l;
  });
  const next = { ...r, levels, projectAdminEscalationEnabled: false };
  if (next.allLevelsSkippedAction === "PROJECT_ADMIN") {
    changes.push("All skipped → Block submission");
    next.allLevelsSkippedAction = "BLOCK_SUBMISSION";
  }
  return { changes, next };
}
export function validateRules(r: Rules, finance?: string) {
  const errors: string[] = [];
  if (!r.levels.length || r.levels.length > 2) errors.push("Choose one or two manager levels.");
  const names = new Set<string>();
  r.levels.forEach((l, i) => {
    const name = l.name.trim().toLowerCase(),
      prefix = "Level " + (i + 1);
    if (!name || name.length > 100) errors.push(prefix + " needs a name of 1–100 characters.");
    else if (names.has(name)) errors.push("Duplicate level name " + l.name + ".");
    names.add(name);
    if (l.approverType !== "MANAGER_" + (i + 1)) errors.push(prefix + " must use Manager " + (i + 1) + ".");
    if (!Number.isInteger(l.timeLimitDays) || l.timeLimitDays < 1 || l.timeLimitDays > 30)
      errors.push(prefix + " needs 1–30 calendar days.");
    if (
      !l.timeoutAction ||
      !l.missingApproverAction ||
      !l.deactivatedApproverAction ||
      (l.timeoutAction === "MOVE_TO_NEXT" && !l.noNextLevelAction)
    )
      errors.push(prefix + " needs all applicable rules.");
  });
  if (!r.projectAdminEscalationEnabled && disableAdmin(r).changes.length)
    errors.push("Remove Project Admin actions while escalation is off.");
  if (r.allLevelsSkippedAction === "V5_FINANCE" && !finance)
    errors.push("V5 Finance requires Payout Tracking with a Finance designation.");
  if (blocking(r) && !r.blockMessage.trim())
    errors.push("Enter the message shown when submission is blocked.");
  return errors.map((e) => "Approval Levels: " + e);
}
