import { afterEach, expect, it, vi } from "vitest";
import { canDecide, checkSession, findInbox, flowWarning, getReport, request, type Claim, type Inbox } from "./flow";

const session = (id: string, projectId = "project") => ({
  accessToken: id, user: { id, projectId, email: id + "@example.test" },
});
const claim: Claim = {
  static: { claimId: "c1", claimNumber: "1", claimTypeName: "Travel", amount: 250, status: "Under_Review" },
  currentLevel: 2, totalLevels: 2,
  approvalWorkflow: { isEnabled: true, routesToProjectAdmin: false, skippedLevels: [],
    levels: [1, 2].map(level => ({ level, approverName: "Manager " + level, timeLimitDays: 10 })) },
  approvalHistorySummary: [{ level: 1, action: "Approved", approverName: "Manager 1", actionDate: "" }],
};
const inbox: Inbox = {
  module: "claims", requestId: "c1", inboxItemId: "i1", currentLevel: 2, totalLevels: 2,
  currentStatus: "Pending_Approval", availableActions: [{ actionKey: "approve", enabled: true }],
};
const response = (data: unknown) => new Response(JSON.stringify({ data }));
afterEach(() => { vi.unstubAllGlobals(); });

it("looks up the same claim across list pages using each account's bearer token", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(response({ claims: [claim] }))
    .mockResolvedValueOnce(response({ items: [inbox] }))
    .mockResolvedValueOnce(response({ items: [{ ...inbox, requestId: "c2" }], pagination: { totalPages: 2 } }))
    .mockResolvedValueOnce(response({ items: [inbox] }));
  vi.stubGlobal("fetch", fetch);
  const { data } = await getReport(session("employee"), 1);
  const id = data.claims[0].static.claimId;
  expect(await findInbox(session("employee"), "raised-by-me", id)).toEqual(inbox);
  expect(await findInbox(session("manager"), "assigned-to-me", id)).toEqual(inbox);
  expect(fetch.mock.calls.map(([path, init]) => [path.split("?")[0], init.headers.Authorization, init.credentials])).toEqual([
    ["/api/v1/claims/my-report", "Bearer employee", "omit"],
    ["/api/v1/inbox/raised-by-me", "Bearer employee", "omit"],
    ["/api/v1/inbox/assigned-to-me", "Bearer manager", "omit"],
    ["/api/v1/inbox/assigned-to-me", "Bearer manager", "omit"],
  ]);
  expect(fetch.mock.calls[3][0]).toContain("page=2");
});

it("allows L1, then L2, and stops at the final decision", () => {
  const first = { ...inbox, currentLevel: 1 };
  expect(canDecide(first, "c1", "L1", "approve")).toBe(true);
  expect(canDecide(first, "c1", "L2", "approve")).toBe(false);
  expect(flowWarning(claim, { Employee: inbox, L2: inbox })).toBeUndefined();
  expect(canDecide(inbox, "c1", "L1", "approve")).toBe(false);
  expect(canDecide(inbox, "c1", "L2", "approve")).toBe(true);
  const final = { ...inbox, currentStatus: "Approved" };
  expect(canDecide(final, "c1", "L2", "approve")).toBe(false);
  const approved = { ...claim, static: { ...claim.static, status: "Approved" }, currentLevel: 0 };
  expect(flowWarning(approved, { Employee: inbox })).toContain("Pending_Approval");
  expect(flowWarning(approved, { Employee: final })).toContain("no L2 entry");
  const history = [1, 2].map(level => ({ ...claim.approvalHistorySummary![0], level }));
  expect(flowWarning({ ...approved, approvalHistorySummary: history }, { Employee: final })).toBeUndefined();
});

it("checks the active level, assignment, expiry and enabled actions", () => {
  expect(flowWarning(claim, { Employee: inbox, L2: undefined })).toContain("Pending L2");
  expect(flowWarning(claim, { Employee: { ...inbox, currentLevel: 1 } })).toContain("disagree");
  expect(canDecide(inbox, "other", "L2", "approve")).toBe(false);
  expect(canDecide(inbox, "c1", "Employee", "approve")).toBe(false);
  expect(canDecide(inbox, "c1", "L2", "reject")).toBe(false);
  expect(canDecide({ ...inbox, monthlyApprovalCutoffAt: "2000-01-01" }, "c1", "L2", "approve")).toBe(false);
  expect(canDecide({ ...inbox, availableActions: [{ actionKey: "reject", enabled: true }] }, "c1", "L2", "reject")).toBe(true);
});

it("keeps logins separate and rejects duplicate and cross-project users", async () => {
  const fetch = vi.fn().mockResolvedValue(response(session("employee")));
  vi.stubGlobal("fetch", fetch);
  await request("/auth/login", undefined, { email: "employee@example.test", password: "test" });
  expect(fetch).toHaveBeenCalledWith("/api/v1/auth/login", expect.objectContaining({ credentials: "omit", method: "POST" }));
  const current = { Employee: session("employee") };
  expect(() => checkSession(current, "L1", session("employee"))).toThrow("already connected");
  expect(() => checkSession(current, "L1", session("manager", "other"))).toThrow("same project");
});
