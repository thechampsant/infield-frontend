import { describe, expect, it } from "vitest";
import type { AccessProfileInput, HistoryEntry } from "@/lib/api/rbac-service";
import { actionNames, historyRows, profileErrors, withLevel } from "./profile-rules";

const modules = [{ key: "claims", label: "Claims" }, { key: "uploaders", label: "Uploaders" }];
const profile: AccessProfileInput = {
  name: "Master data",
  grants: [{ module: "uploaders", level: "EDIT" }],
  actions: ["EXPORT", "BULK_UPLOAD"],
  bulkUploaders: ["stores"],
};

describe("access profile rules", () => {
  it("drops actions that no longer make sense when a level changes", () => {
    expect(withLevel(profile, "uploaders", "VIEW")).toMatchObject({ actions: ["EXPORT"], bulkUploaders: [] });
    expect(withLevel(profile, "uploaders", "NONE")).toMatchObject({ grants: [], actions: [] });
    expect(withLevel(profile, "claims", "VIEW")).toMatchObject({ actions: ["EXPORT", "BULK_UPLOAD"], bulkUploaders: ["stores"] });
  });

  it("keeps Approve requests while a module with requests is left", () => {
    const approver = { ...profile, grants: [{ module: "claims", level: "VIEW" as const }, { module: "reports", level: "VIEW" as const }], actions: ["APPROVE_REQUESTS" as const], bulkUploaders: [] };
    expect(withLevel(approver, "reports", "NONE").actions).toEqual(["APPROVE_REQUESTS"]);
    expect(withLevel(approver, "claims", "NONE").actions).toEqual([]);
    expect(actionNames(approver)).toBe("Approve requests");
  });

  it("says what is missing", () => {
    expect(profileErrors(profile)).toEqual({});
    expect(Object.keys(profileErrors({ name: " ", grants: [], actions: ["BULK_UPLOAD"], bulkUploaders: [] }))).toEqual(["name", "grants", "uploaders"]);
  });

  it("names the uploaders behind bulk upload", () => {
    expect(actionNames(profile)).toBe("Export data, Bulk upload (Stores)");
  });
});

describe("history", () => {
  const entry = (extra: Partial<HistoryEntry>): HistoryEntry => ({ id: "1", at: "2026-12-23", by: "Riya", entity: "sub_admin", action: "UPDATE", subject: "Karan Mehta", before: null, after: null, ...extra });
  const names = new Map([["d1", "ISP"]]);
  const access = { accessProfileId: "p1", accessProfileName: "Claims team", employeeScope: "ALL", designationIds: [] };

  it("writes one line for each thing that changed", () => {
    const rows = historyRows(
      [entry({ before: access, after: { ...access, accessProfileId: "p2", accessProfileName: "Finance", employeeScope: "DESIGNATIONS", designationIds: ["d1", "gone"] } })],
      modules,
      names,
    );
    expect(rows.map(({ what, before, after }) => [what, before, after])).toEqual([
      ["Karan Mehta: access profile", "Claims team", "Finance"],
      ["Karan Mehta: employees they see", "Everyone", "ISP, Removed designation"],
    ]);
  });

  it("covers adding, removing and the switch", () => {
    const rows = historyRows(
      [
        entry({ after: access }),
        entry({ before: access }),
        entry({ entity: "rbac_setting", before: { enabled: false }, after: { enabled: true } }),
        entry({ entity: "access_profile", subject: "Master data", after: profile as unknown as Record<string, unknown> }),
      ],
      modules,
      names,
    );
    expect(rows.map((row) => row.what)).toEqual(["Karan Mehta: added", "Karan Mehta: deactivated", "Sub-admins for this project", "Master data: profile added"]);
    expect(rows[2]).toMatchObject({ before: "Off", after: "On" });
    expect(rows[3].after).toBe("Edit: Uploaders. Also: Export data, Bulk upload (Stores)");
  });
});
