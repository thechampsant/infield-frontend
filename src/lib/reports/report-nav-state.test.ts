import { describe, expect, it } from "vitest";
import type { BackendUser } from "@/lib/api/types";
import { isReportFavoriteForUser, isReportVisibleToUser } from "./report-nav-state";

describe("isReportFavoriteForUser", () => {
  it("counts only reports favorited by the current user", () => {
    const reportByOther = { favorites: ["user-2"] };
    const reportByUserId = { favorites: ["user-1", "user-2"] };
    const reportByMongoId = { favorites: ["mongo-1"] };

    expect(isReportFavoriteForUser(reportByOther, { id: "user-1", _id: "mongo-1" })).toBe(false);
    expect(isReportFavoriteForUser(reportByUserId, { id: "user-1", _id: "mongo-1" })).toBe(true);
    expect(isReportFavoriteForUser(reportByMongoId, { id: "user-1", _id: "mongo-1" })).toBe(true);
    expect(isReportFavoriteForUser(reportByUserId, null)).toBe(false);
  });
});

describe("isReportVisibleToUser", () => {
  const managerUser: BackendUser = {
    id: "u-1",
    email: "mgr@example.com",
    role: "MANAGER",
    designation: { id: "des-1", name: "ASM", roleName: "Manager 1", roleLevel: 1 },
  };
  const projectAdminUser: BackendUser = {
    id: "admin-1",
    email: "admin@example.com",
    role: "PROJECT_ADMIN",
  };

  it("allows admins to view both draft and published reports regardless of designation", () => {
    expect(
      isReportVisibleToUser({ status: "draft", accessRoles: ["des-99"] }, projectAdminUser),
    ).toBe(true);
  });

  it("shows non-admin users only published reports matching their designation or role", () => {
    expect(
      isReportVisibleToUser({ status: "draft", accessRoles: ["des-1"] }, managerUser),
    ).toBe(false);
    expect(
      isReportVisibleToUser({ status: "published", accessRoles: ["des-2"] }, managerUser),
    ).toBe(false);
    expect(
      isReportVisibleToUser({ status: "published", accessRoles: ["des-1"] }, managerUser),
    ).toBe(true);
  });
});
