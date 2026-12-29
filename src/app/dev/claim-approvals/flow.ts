import { getApiErrorMessage } from "@/lib/api/api-response";
import type { BackendUser } from "@/lib/api/types";

export type Role = "Employee" | "L1" | "L2";
export type Session = { accessToken: string; user: BackendUser };
export type Sessions = Partial<Record<Role, Session>>;
type Route = {
  isEnabled: boolean;
  levels: { level: number; approverName: string; timeLimitDays: number }[];
  skippedLevels: number[];
  routesToProjectAdmin: boolean;
};
type Step = { level: number; action: string; approverName: string; actionDate: string };
type Approval = {
  currentLevel: number;
  totalLevels: number;
  workflowStatusLabel?: string;
  pendingApproverName?: string;
  pendingProjectAdminApproval?: boolean;
  slaDeadline?: string;
  approvalWorkflow?: Route;
  approvalHistorySummary?: Step[];
};
export type Claim = Approval & {
  static: { claimId: string; claimNumber: string; claimTypeName: string; amount: number; status: string; workflowStatusLabel?: string };
};
export type Inbox = Approval & {
  module: string;
  requestId: string;
  inboxItemId: string;
  currentStatus: string;
  monthlyApprovalCutoffAt?: string;
  availableActions?: { actionKey: string; enabled: boolean; remarksRequired?: boolean }[];
};
export type ClaimType = { claimTypeId: string; name: string; fixedCap?: number; capType: string };
export type Field = {
  fieldKey: string; label: string; type: string; status?: boolean; required?: boolean;
  config?: { options?: (string | {value: string; label: string})[] };
};
export type Schema = {
  udfFields: Field[];
  perKmRateConfig?: { isEnabled: boolean; kmFieldKey: string; ratePerKm: number };
};
export type Envelope<T> = { data: T; approvalWorkflow?: Route };
export type Report = { claims: Claim[]; pagination: { totalPages: number } };
export type Decision = "approve" | "reject";
export const nameOf = (user: BackendUser) => [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email;
export const message = (e: unknown) => e instanceof Error ? e.message : "Request failed";

// This tab can use three different identities. Do not send the portal cookie or
// store a test login in the normal apiClient (which also unwraps /claims/types).
export async function request<T>(path: string, session?: Session, body?: unknown, method = "POST"): Promise<Envelope<T>> {
  const response = await fetch("/api/v1" + path, {
    credentials: "omit", cache: "no-store", redirect: "error",
    method: body === undefined ? "GET" : method,
    headers: {
      ...(session && { Authorization: "Bearer " + session.accessToken }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`${response.status} · ${getApiErrorMessage(payload, "Check that Infield Core is running.")}`);
  if (!payload || typeof payload !== "object" || !("data" in payload)) throw new Error("Expected the Infield API response envelope.");
  return payload;
}

export function checkSession(sessions: Sessions, role: Role, next: Session) {
  const { user, accessToken } = next;
  if (!accessToken || !user?.projectId || !(user._id || user.id)) throw new Error("Choose a user with an active project.");
  for (const [key, other] of Object.entries(sessions)) {
    if (key === role) continue;
    if (other.user.projectId !== user.projectId) throw new Error("Use accounts in the same project.");
    if ((other.user._id || other.user.id) === (user._id || user.id)) throw new Error("That user is already connected as " + key + ".");
  }
}

export const getReport = (session: Session, page: number) =>
  request<Report>(`/claims/my-report?page=${page}&limit=20&sortBy=createdAt&sortOrder=desc`, session);

// Search list pages by requestId. Never assume row zero is the selected claim.
export async function findInbox(session: Session, feed: "assigned-to-me" | "raised-by-me", claimId: string) {
  const query = new URLSearchParams({ projectId: session.user.projectId!, module: "claims", pageSize: "50",
    sortBy: "submittedDate", sortDirection: "desc" });
  for (let page = 1; ; page++) {
    query.set("page", String(page));
    const { data } = await request<{ items: Inbox[]; pagination: { totalPages: number } }>(`/inbox/${feed}?${query}`, session);
    const item = data.items.find(row => row.module === "claims" && row.requestId === claimId);
    if (item || !data.items.length || page >= (data.pagination?.totalPages || 1)) return item;
  }
}

export function flowWarning(claim: Claim, items: Partial<Record<Role, Inbox | undefined>>) {
  const status = claim.static.status;
  const pending = status === "Submitted" || status === "Under_Review";
  const expected = pending ? "Pending_Approval" : status === "Withdrawn" ? "Cancelled" : status === "Settled" ? "Approved" : status;
  for (const [role, item] of Object.entries(items)) {
    if (!item) continue;
    const source = role === "Employee" ? "Raised by Me" : role + " Inbox";
    if (item.currentStatus !== expected)
      return `The report shows ${status}, but ${source} shows ${item.currentStatus}. Refresh to check again.`;
    if (pending && (item.currentLevel !== claim.currentLevel ||
        !!item.pendingProjectAdminApproval !== !!claim.pendingProjectAdminApproval))
      return `The report and ${source} disagree on the pending approval step.`;
  }
  const history = claim.approvalHistorySummary ?? [];
  if (status === "Approved" && claim.approvalWorkflow?.levels.some(l => l.level === 2) &&
      history.some(h => h.level === 1 && h.action === "Approved") && !history.some(h => h.level === 2))
    return "The report shows Approved after L1. The saved route includes L2, but the history has no L2 entry.";
  if (pending && !items.Employee) return "This pending claim could not be verified in Raised by Me.";
  if (pending && !claim.pendingProjectAdminApproval) {
    const role = claim.currentLevel === 1 ? "L1" : claim.currentLevel === 2 ? "L2" : undefined;
    if (role && role in items && !items[role]) return `Pending ${role}. Check the connected ${role} account. Its Inbox did not return this claim.`;
  }
}

export function canDecide(item: Inbox | undefined, claimId: string, role: Role, action: Decision) {
  if (!item || item.module !== "claims" || !claimId || item.requestId !== claimId || !item.inboxItemId ||
      item.currentStatus !== "Pending_Approval" || role === "Employee") return false;
  if (!item.pendingProjectAdminApproval && role !== "L" + item.currentLevel) return false;
  if (item.monthlyApprovalCutoffAt && Date.parse(item.monthlyApprovalCutoffAt) <= Date.now()) return false;
  return item.availableActions?.some(a => a.actionKey === action && a.enabled === true) === true;
}

export function fieldValue(field: Field, raw: string) {
  if (field.type === "NUMBER") return Number(raw);
  if (field.type === "BOOLEAN") return raw === "true";
  if (["REPEATABLE_GROUP", "CASCADING_SELECT", "API_SELECT"].includes(field.type) ||
      (["IMAGE", "FILE"].includes(field.type) && raw.trim().startsWith("["))) {
    try { return JSON.parse(raw); } catch { throw new Error("Invalid JSON for " + field.label); }
  }
  return raw;
}
