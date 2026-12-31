export type Manager = "MANAGER_1" | "MANAGER_2";
type Fallback = "PROJECT_ADMIN" | "AUTO_APPROVE" | "AUTO_REJECT";
export interface ManagerLevel {
  name: string;
  approverType: Manager;
  approverSource?: "REPORTEE_MAP" | "APPROVER_MAPPING";
  mode: "App" | "Web" | "Both";
  timeLimitDays: number;
  timeoutAction?: Fallback | "MOVE_TO_NEXT";
  noNextLevelAction?: Fallback;
  missingApproverAction?: "SKIP" | "PROJECT_ADMIN" | "BLOCK_SUBMISSION";
  deactivatedApproverAction?: "MOVE_TO_NEXT" | "PROJECT_ADMIN";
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
export function readLevel(raw: Record<string, unknown>, module?: "claims"): ManagerLevel | undefined {
  const { mode } = raw;
  const approverType = module === "claims" && raw.approverType === "DIRECT_MANAGER"
    ? "MANAGER_1"
    : raw.approverType;
  if (approverType !== "MANAGER_1" && approverType !== "MANAGER_2") return;
  const { timeoutAction, noNextLevelAction, missingApproverAction, deactivatedApproverAction } =
    raw as Partial<ManagerLevel>;
  if (module !== "claims" && (!timeoutAction || !missingApproverAction || !deactivatedApproverAction))
    throw Error("Incomplete manager rules. Reload the configuration before editing.");
  return {
    name: String(raw.name ?? raw.label ?? ""),
    approverType,
    ...(module === "claims" && approverType === "MANAGER_2" &&
      (raw.approverSource === "APPROVER_MAPPING" || raw.approverSource === "REPORTEE_MAP") &&
      { approverSource: raw.approverSource }),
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
      changes.push(name + " doesn’t act in time → Auto-reject");
      l.timeoutAction = "AUTO_REJECT";
    }
    if (l.noNextLevelAction === "PROJECT_ADMIN") {
      changes.push(name + " moves on with no next level → Auto-reject");
      l.noNextLevelAction = "AUTO_REJECT";
    }
    if (l.missingApproverAction === "PROJECT_ADMIN") {
      changes.push(name + " not mapped → Skip to the next level");
      l.missingApproverAction = "SKIP";
    }
    if (l.deactivatedApproverAction === "PROJECT_ADMIN") {
      changes.push(name + " deactivated → Move to the next level");
      l.deactivatedApproverAction = "MOVE_TO_NEXT";
    }
    return l;
  });
  const next = { ...r, levels, projectAdminEscalationEnabled: false };
  if (next.allLevelsSkippedAction === "PROJECT_ADMIN") {
    changes.push("Every manager level skipped → Block submission");
    next.allLevelsSkippedAction = "BLOCK_SUBMISSION";
  }
  return { changes, next };
}
export function validateRules(r: Rules, finance?: string) {
  const errors: string[] = [];
  if (!r.levels.length) errors.push("With no manager level, every claim would be blocked. Add a manager level.");
  if (r.levels.length > 2) errors.push("Use at most two manager levels.");
  const names = new Set<string>();
  const duplicateManager = r.levels.length === 2 && r.levels[0].approverType === r.levels[1].approverType;
  if (duplicateManager) {
    errors.push(`Two levels use Manager ${r.levels[0].approverType === "MANAGER_1" ? 1 : 2}.`);
  }
  r.levels.forEach((l, i) => {
    const name = l.name.trim();
    const prefix = "Level " + (i + 1);
    const label = name || prefix;
    if (!name) errors.push(prefix + " has no name.");
    else if (name.length > 100) errors.push(prefix + " needs a name of 100 characters or fewer.");
    else if (names.has(name.toLowerCase())) errors.push(`Two levels are called “${name}”.`);
    names.add(name.toLowerCase());
    if (l.approverSource === "APPROVER_MAPPING" && (i !== 1 || l.approverType !== "MANAGER_2"))
      errors.push("Uploaded approvers are available only at level 2.");
    if (!duplicateManager && l.approverType !== "MANAGER_" + (i + 1))
      errors.push(prefix + " must use Manager " + (i + 1) + ".");
    if (!Number.isInteger(l.timeLimitDays) || l.timeLimitDays < 1 || l.timeLimitDays > 30)
      errors.push(label + " needs 1 to 30 days.");
    if (!r.projectAdminEscalationEnabled && [
      l.timeoutAction, l.noNextLevelAction, l.missingApproverAction, l.deactivatedApproverAction,
    ].includes("PROJECT_ADMIN")) {
      errors.push(label + " sends claims to the Project Admin, but Project Admin escalation is off.");
    }
    if (
      !l.timeoutAction ||
      !l.missingApproverAction ||
      !l.deactivatedApproverAction ||
      (l.timeoutAction === "MOVE_TO_NEXT" && !l.noNextLevelAction)
    )
      errors.push(prefix + " needs all applicable rules.");
  });
  if (!r.projectAdminEscalationEnabled && r.allLevelsSkippedAction === "PROJECT_ADMIN")
    errors.push("“Every level skipped” sends claims to the Project Admin, but Project Admin escalation is off.");
  if (r.allLevelsSkippedAction === "V5_FINANCE" && !finance)
    errors.push("V5 Finance requires Payout Tracking with a Finance designation.");
  if (blocking(r) && !r.blockMessage.trim())
    errors.push("Enter the message shown when submission is blocked.");
  return errors.map((e) => "Approval Levels: " + e);
}
