import { describe, expect, it } from "vitest";
import { projectAdminDrawerNav, uploadersTabs } from "./nav";

describe("uploadersTabs", () => {
  it("hides the Leave Balance tab unless Leave is enabled", () => {
    const labels = uploadersTabs("ACC", "PRJ").map((tab) => tab.label);

    expect(labels).not.toContain("Leave Balance");
    expect(labels).toContain("Target Master");
  });

  it("adds the Leave Balance tab last when Leave is enabled", () => {
    const tabs = uploadersTabs("ACC", "PRJ", { leaveEnabled: true });

    expect(tabs[tabs.length - 1].label).toBe("Leave Balance");
    expect(tabs[tabs.length - 1].href).toMatch(/\/uploaders\/leave-balance$/);
  });
});

describe("projectAdminDrawerNav", () => {
  it("builds an expandable Reports item with All Reports, Favorites, and New Report children", () => {
    const items = projectAdminDrawerNav("ACC", "PRJ", { adminAccess: ["reports"] });
    const reports = items.find((item) => item.label === "Reports");

    expect(reports).toBeDefined();
    expect(reports?.children).toEqual([
      {
        key: "all-reports",
        label: "All Reports",
        href: "/project-admin/ACC/PRJ/reports",
        icon: "fileText",
      },
      {
        key: "favorites",
        label: "Favorites",
        href: "/project-admin/ACC/PRJ/reports?tab=favorites",
        icon: "star",
      },
      {
        key: "new-report",
        label: "New Report",
        href: "/project-admin/ACC/PRJ/reports/new",
        icon: "plus",
      },
    ]);
  });

  it("hides New Report for view-only report users when canManageReports is false", () => {
    const items = projectAdminDrawerNav("ACC", "PRJ", {
      adminAccess: ["reports"],
      canManageReports: false,
    });
    const reports = items.find((item) => item.label === "Reports");

    expect(reports?.children?.map((c) => c.key)).toEqual(["all-reports", "favorites"]);
  });

  it("lists Sub-admins only when asked for", () => {
    const labels = (options: Parameters<typeof projectAdminDrawerNav>[2]) =>
      projectAdminDrawerNav("ACC", "PRJ", options).map((item) => item.label);

    expect(labels({ adminAccess: ["reports"] })).not.toContain("Sub-admins");
    expect(labels({ adminAccess: ["reports"], subAdmins: true })).toContain("Sub-admins");
  });

  it("adds Custom Reports as the fourth Reports child when available", () => {
    const reports = projectAdminDrawerNav("ACC", "PRJ", {
      adminAccess: ["reports"],
      customReportsEnabled: true,
    }).find((item) => item.label === "Reports");

    expect(reports?.children?.map((c) => c.key)).toEqual([
      "all-reports", "favorites", "new-report", "custom-reports",
    ]);
    expect(reports?.children?.[3]).toEqual({
      key: "custom-reports",
      label: "Custom Reports",
      href: "/project-admin/ACC/PRJ/reports/custom",
      icon: "fileText",
    });
  });

  it("allows the read-only custom report without granting report creation", () => {
    const reports = projectAdminDrawerNav("ACC", "PRJ", {
      adminAccess: ["reports"], canManageReports: false, customReportsEnabled: true,
    }).find((item) => item.label === "Reports");
    expect(reports?.children?.map((c) => c.key)).toEqual(["all-reports", "favorites", "custom-reports"]);
  });

  it("does not expose Custom Reports without Reports access", () => {
    const items = projectAdminDrawerNav("ACC", "PRJ", {
      adminAccess: ["dashboards"], customReportsEnabled: true,
    });
    expect(items.some((item) => item.label === "Reports")).toBe(false);
  });
});
