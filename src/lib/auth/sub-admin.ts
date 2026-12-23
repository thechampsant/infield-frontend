import type { BackendUser, SubAdminAccess } from "@/lib/api/types";

/**
 * What a sub-admin sees in the portal. This only decides menus, buttons and
 * messages: the server checks every request against the access profile itself.
 */

export type AccessLevel = "VIEW" | "EDIT";
export type PageAccess = AccessLevel | "NONE";

export function isSubAdmin(user?: BackendUser | null): boolean {
  return (user?.role ?? "").toUpperCase() === "SUB_ADMIN";
}

export function subAdminAccess(user?: BackendUser | null): SubAdminAccess | null {
  return isSubAdmin(user) ? (user?.subAdminAccess ?? null) : null;
}

/** Path after the project, longest match first. Anything not listed is closed. */
const PAGE_MODULES: Array<[path: string, module: string]> = [
  ["modules/attendance", "attendance"],
  ["modules/leave", "leave"],
  ["modules/claims", "claims"],
  ["modules/visit", "visit"],
  ["modules/sales", "sales"],
  ["modules/stock", "stock"],
  ["modules/od", "od"],
  ["modules/documents", "resources"],
  ["modules/profile-documents", "resources"],
  ["modules/mood-checker", "mood-checker"],
  ["modules/target-vs-achievement", "target-vs-achievement"],
  ["modules/custom-view", "custom-view"],
  ["modules/store-profile", "store-profile"],
  ["modules/notifications", "notifications"],
  ["notifications", "notifications"],
  ["uploaders", "uploaders"],
  ["form-builder", "form-builder"],
  ["reports", "reports"],
  ["dashboards", "dashboards"],
];

/** Setup modules, i.e. those reached from the Modules page. */
const SETUP_MODULES = new Set(
  PAGE_MODULES.filter(([path]) => path.startsWith("modules/")).map(([, module]) => module),
);

/** Card ids on the Modules page that differ from the access profile's names. */
const CARD_MODULE: Record<string, string> = {
  visits: "visit",
  "profile-documents": "resources",
};

/** Modules whose requests a sub-admin can approve. */
export const APPROVAL_MODULES = ["attendance", "leave", "claims", "visit", "sales", "stock"];

/** The Inbox needs the Approve requests action and a module that has requests. */
export function subAdminCanApprove(user?: BackendUser | null): boolean {
  const access = subAdminAccess(user);
  return Boolean(
    access?.actions.includes("APPROVE_REQUESTS") &&
      APPROVAL_MODULES.some((module) => access.modules[module]),
  );
}

function pagePath(pathname: string): string | null {
  const match = /^\/project-admin\/[^/]+\/[^/]+(?:\/(.*))?$/.exec(pathname);
  return match ? (match[1] ?? "").replace(/\/+$/, "") : null;
}

/** null for everyone who is not a sub-admin. */
export function subAdminPageAccess(
  user: BackendUser | null | undefined,
  pathname: string,
): PageAccess | null {
  if (!isSubAdmin(user)) return null;
  const access = subAdminAccess(user);
  const path = pagePath(pathname);
  if (!access || path === null) return "NONE";
  // The project's front door only redirects to the first page they can open.
  if (path === "") return "EDIT";
  if (path === "inbox-items") return subAdminCanApprove(user) ? "EDIT" : "NONE";
  if (path === "modules") {
    return Object.keys(access.modules).some((module) => SETUP_MODULES.has(module))
      ? "EDIT"
      : "NONE";
  }
  const found = PAGE_MODULES.find(
    ([prefix]) => path === prefix || path.startsWith(`${prefix}/`),
  );
  const level = found ? access.modules[found[1]] : undefined;
  if (!level) return "NONE";
  // Roles and designations decide what other people can do.
  if (/^uploaders\/(roles|designations)(\/|$)/.test(path)) return "VIEW";
  if (/^reports\/(new|[^/]+\/edit)(\/|$)/.test(path) && !canBuildReports(access)) return "NONE";
  return level;
}

function canBuildReports(access: SubAdminAccess): boolean {
  return access.modules.reports === "EDIT" && access.employeeScope === "ALL";
}

export function subAdminCanBuildReports(user: BackendUser | null | undefined): boolean {
  const access = subAdminAccess(user);
  return Boolean(access && canBuildReports(access));
}

export function subAdminSeesModuleCard(
  user: BackendUser | null | undefined,
  cardId: string,
): boolean {
  if (!isSubAdmin(user)) return true;
  return Boolean(subAdminAccess(user)?.modules[CARD_MODULE[cardId] ?? cardId]);
}

export interface ControlNeed {
  /** Needs Edit on this module. */
  edit?: string;
  action?: "EXPORT" | "BULK_UPLOAD" | "DEACTIVATE_USERS";
  uploader?: string;
  /** Works on every employee, so a login limited to some designations can't use it. */
  everyone?: boolean;
  /** Never available to a sub-admin. */
  adminOnly?: boolean;
}

/** Whether to show a button. Always true for anyone who is not a sub-admin. */
export function canUseControl(
  user: BackendUser | null | undefined,
  need: ControlNeed,
): boolean {
  if (!isSubAdmin(user)) return true;
  const access = subAdminAccess(user);
  if (!access || need.adminOnly) return false;
  if (need.edit && access.modules[need.edit] !== "EDIT") return false;
  if (need.action && !access.actions.includes(need.action)) return false;
  if (need.uploader && !access.bulkUploaders.includes(need.uploader)) return false;
  return !(need.everyone && access.employeeScope !== "ALL");
}
