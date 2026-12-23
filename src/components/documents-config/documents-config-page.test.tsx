import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DocumentsConfigPage } from "./documents-config-page";

// Match the repository's existing server-rendered component checks.
vi.stubGlobal("React", React);
const auth = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => auth }));

const page = (user: unknown) => {
  auth.user = user;
  return renderToStaticMarkup(React.createElement(DocumentsConfigPage, { projectId: "p1" }));
};
const subAdmin = (modules: Record<string, string>) => ({
  role: "SUB_ADMIN",
  subAdminAccess: { modules, actions: [], bulkUploaders: [], employeeScope: "ALL" },
});

describe("Documents configurations access", () => {
  it.each(["VIEW", "EDIT"])("opens for a sub-admin with %s on Documents", (level) => {
    expect(page(subAdmin({ resources: level }))).not.toContain("do not have permission");
  });

  it("stays closed without the module", () => {
    expect(page(subAdmin({ claims: "EDIT" }))).toContain("do not have permission");
    expect(page({ role: "PROJECT_ADMIN", adminAccess: ["uploaders"] })).toContain("do not have permission");
  });

  it("still opens for a Project Admin", () => {
    expect(page({ role: "PROJECT_ADMIN" })).not.toContain("do not have permission");
  });
});
