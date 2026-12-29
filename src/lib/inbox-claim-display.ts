const automaticActions = new Map([
  ["MovedToNext", "Moved to L2"],
  ["AutoApproved", "Auto-approved"],
  ["AutoRejected", "Auto-rejected"],
]);

export function historyAction(action: string) {
  return automaticActions.get(action) ?? action;
}

export function historyActor(action: string, name?: string) {
  return automaticActions.has(action) ? "System" : name || "Approver";
}

interface ClaimRow {
  currentStatus: string;
  currentLevel: number;
  workflowStatusLabel?: string;
  approvalHistorySummary?: { action: string }[];
}

export function movementLabel(item: ClaimRow, history?: { action: string }[]) {
  if (item.currentStatus !== "Pending_Approval" || item.currentLevel !== 2) return;
  const last = (history ?? item.approvalHistorySummary)?.at(-1);
  if (item.workflowStatusLabel === "Moved to L2" || last?.action === "MovedToNext") return "Moved to L2";
}

export function claimDeactivationNotice(item: ClaimRow & { module: string; moduleData: Record<string, unknown> }) {
  if (item.module !== "claims" || item.currentStatus !== "Pending_Approval" || item.currentLevel !== 2
      || item.moduleData.pendingProjectAdminApproval) return;
  const { movedChipLabel, movedBanner } = item.moduleData;
  return {
    chip: typeof movedChipLabel === "string" ? movedChipLabel.trim() : "",
    message: typeof movedBanner === "string" ? movedBanner.trim() : "",
  };
}

const istDateTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export function managerDeadline(item: {
  module: string;
  currentStatus: string;
  moduleData: Record<string, unknown>;
  slaDeadline?: string;
  routingReason?: string;
  monthlyApprovalCutoffAt?: string;
}) {
  if (item.currentStatus !== "Pending_Approval" || !item.slaDeadline || item.monthlyApprovalCutoffAt ||
      (item.routingReason && item.routingReason !== "manager") || item.moduleData.pendingProjectAdminApproval ||
      !["claims", "visit"].includes(item.module) || !item.moduleData.rulesLabel) return;
  const due = Date.parse(item.slaDeadline);
  if (!Number.isFinite(due)) return;
  // Manager timeouts run at the first instant after the final permitted IST day.
  const midnight = new Date(due + 330 * 60_000).toISOString().endsWith("T00:00:00.000Z");
  return istDateTime.format(midnight ? due - 1 : due) + " IST";
}
