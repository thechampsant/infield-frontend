import { describe, expect, it } from "vitest";
import type { BackendUser, SubAdminAccess } from "@/lib/api/types";
import { canManageModules, canManageReports, firstAllowedAdminPath, resolvedAdminAccess } from "./permissions";
import { landingRouteForUser } from "./role-routing";
import { canUseControl, subAdminPageAccess, subAdminSeesModuleCard } from "./sub-admin";

const base = "/project-admin/ACC/PRJ";
const subAdmin = (access: Partial<SubAdminAccess> = {}, adminAccess = ["modules", "reports"]): BackendUser => ({
  id: "1",
  email: "a@example.com",
  role: "SUB_ADMIN",
  access: "WEB",
  adminAccess,
  accountCode: "ACC",
  projectCode: "PRJ",
  projects: [{ projectId: "p", projectCode: "PRJ", projectName: "P", accountId: "a", accountCode: "ACC", accountName: "A", status: "active" }],
  subAdminAccess: { profileName: "Claims team", modules: { claims: "VIEW", reports: "VIEW" }, actions: [], bulkUploaders: [], employeeScope: "ALL", ...access },
});
const projectAdmin: BackendUser = { id: "2", email: "b@example.com", role: "PROJECT_ADMIN" };

describe("pages a sub-admin can open", () => {
  it.each([
    ["modules/claims", "VIEW"],
    ["reports", "VIEW"],
    ["reports/64a1", "VIEW"],
    ["modules", "EDIT"],
    ["", "EDIT"],
    ["modules/leave", "NONE"],
    ["uploaders/users", "NONE"],
    ["sub-admins", "NONE"],
    ["connect/wall", "NONE"],
    ["inbox-items", "NONE"],
    ["web-modules", "NONE"],
    ["overview", "NONE"],
    ["something-new", "NONE"],
    ["modules/claims-old", "NONE"],
    ["reports/new", "NONE"],
  ])("%s is %s", (path, expected) => {
    expect(subAdminPageAccess(subAdmin(), path ? `${base}/${path}` : base)).toBe(expected);
  });

  it("opens the Inbox only with Approve requests and a module that has requests", () => {
    const page = (extra: Parameters<typeof subAdmin>[0]) => subAdminPageAccess(subAdmin(extra), `${base}/inbox-items`);
    expect(page({ modules: { leave: "VIEW" }, actions: ["APPROVE_REQUESTS"] })).toBe("EDIT");
    expect(page({ modules: { leave: "EDIT" }, actions: ["EXPORT"] })).toBe("NONE");
    expect(page({ modules: { reports: "VIEW" }, actions: ["APPROVE_REQUESTS"] })).toBe("NONE");
  });

  it("never opens another console", () => {
    expect(subAdminPageAccess(subAdmin(), "/super-admin/accounts")).toBe("NONE");
  });

  it("keeps roles and designations view only", () => {
    const user = subAdmin({ modules: { uploaders: "EDIT" } });
    expect(subAdminPageAccess(user, `${base}/uploaders/roles`)).toBe("VIEW");
    expect(subAdminPageAccess(user, `${base}/uploaders/stores`)).toBe("EDIT");
  });

  it("builds reports only with Edit and no designation limit", () => {
    const modules = { reports: "EDIT" as const };
    expect(canManageReports(subAdmin({ modules }))).toBe(true);
    expect(canManageReports(subAdmin({ modules, employeeScope: "DESIGNATIONS" }))).toBe(false);
    expect(canManageReports(subAdmin())).toBe(false);
  });

  it("sets up a module only with Edit on it, and never turns modules on or off", () => {
    const user = subAdmin({ modules: { attendance: "EDIT", od: "VIEW" } });
    expect(canManageModules(user, "attendance")).toBe(true);
    expect(canManageModules(user, "od")).toBe(false);
    expect(canManageModules(user)).toBe(false);
  });

  it("closes everything when the profile is missing", () => {
    const user = { ...subAdmin(), subAdminAccess: undefined };
    expect(subAdminPageAccess(user, `${base}/reports`)).toBe("NONE");
    expect(canUseControl(user, {})).toBe(false);
  });

  it("lands on a page they can open", () => {
    expect(landingRouteForUser(subAdmin())).toBe(`${base}/modules`);
    expect(firstAllowedAdminPath("ACC", "PRJ", subAdmin({}, ["dashboards"]))).toBe(`${base}/dashboards`);
    expect(landingRouteForUser({ id: "1", email: "a@example.com", role: "SUB_ADMIN" })).toBe("/login");
  });

  it("shows only the module cards in the profile", () => {
    expect(subAdminSeesModuleCard(subAdmin({ modules: { visit: "VIEW" } }), "visits")).toBe(true);
    expect(subAdminSeesModuleCard(subAdmin(), "connect")).toBe(false);
  });
});

describe("buttons a sub-admin can use", () => {
  const editor = subAdmin({ modules: { uploaders: "EDIT" }, actions: ["BULK_UPLOAD"], bulkUploaders: ["stores"], employeeScope: "DESIGNATIONS" });
  it("needs the level, the action, the uploader and the reach", () => {
    expect(canUseControl(editor, { edit: "uploaders" })).toBe(true);
    expect(canUseControl(editor, { edit: "claims" })).toBe(false);
    expect(canUseControl(editor, { action: "EXPORT" })).toBe(false);
    expect(canUseControl(editor, { action: "BULK_UPLOAD", uploader: "stores" })).toBe(true);
    expect(canUseControl(editor, { action: "BULK_UPLOAD", uploader: "products" })).toBe(false);
    expect(canUseControl(editor, { edit: "uploaders", everyone: true })).toBe(false);
    expect(canUseControl(editor, { adminOnly: true })).toBe(false);
  });
});

describe("everyone else", () => {
  it("is not affected", () => {
    for (const role of ["SUPER_ADMIN", "ACCOUNT_ADMIN", "PROJECT_ADMIN", "EMPLOYEE"]) {
      const user = { ...projectAdmin, role };
      expect(subAdminPageAccess(user, `${base}/uploaders/users`)).toBeNull();
      expect(canUseControl(user, { adminOnly: true, edit: "claims", everyone: true })).toBe(true);
      expect(subAdminSeesModuleCard(user, "connect")).toBe(true);
    }
    expect(resolvedAdminAccess(projectAdmin)).toEqual(["uploaders", "modules", "form-builder", "reports"]);
    expect(canManageModules(projectAdmin)).toBe(true);
    expect(canManageModules(projectAdmin, "attendance")).toBe(true);
  });
});
