import type {
  AccessProfile,
  AccessProfileInput,
  HistoryEntry,
  RbacModule,
  SensitiveAction,
} from "@/lib/api/rbac-service";
import { APPROVAL_MODULES, type PageAccess } from "@/lib/auth/sub-admin";

export const UPLOADERS: Array<{ key: string; label: string }> = [
  { key: "users", label: "Users" },
  { key: "stores", label: "Stores" },
  { key: "products", label: "Products" },
  { key: "user-store-map", label: "User-Store Map" },
  { key: "reportee-map", label: "Reportee Map" },
  { key: "product-store-map", label: "Product-Store Map" },
  { key: "pjp", label: "PJP" },
  { key: "target-master", label: "Target Master" },
  { key: "leave-balance", label: "Leave Balance" },
];

export const ACTIONS: Array<{ key: SensitiveAction; label: string; note: string }> = [
  { key: "EXPORT", label: "Export data", note: "Download Excel files" },
  { key: "BULK_UPLOAD", label: "Bulk upload", note: "Needs Edit on Uploaders" },
  { key: "DEACTIVATE_USERS", label: "Deactivate users", note: "Needs Edit on Uploaders" },
  {
    key: "APPROVE_REQUESTS",
    label: "Approve requests",
    note: "New requests that reach the Project Admin. Ones already waiting stay with the Project Admin. Needs View or Edit on Attendance, Leave, Claims, Visit, Sales or Stock",
  },
];

export function levelOf(profile: Pick<AccessProfileInput, "grants">, module: string): PageAccess {
  return profile.grants.find((grant) => grant.module === module)?.level ?? "NONE";
}

/** Changing a level also drops the actions that no longer make sense. */
export function withLevel(
  profile: AccessProfileInput,
  module: string,
  level: PageAccess,
): AccessProfileInput {
  const others = profile.grants.filter((grant) => grant.module !== module);
  const next = { ...profile, grants: level === "NONE" ? others : [...others, { module, level }] };
  const actions = next.actions.filter((action) => actionAllowed(next, action));
  return {
    ...next,
    actions,
    bulkUploaders: actions.includes("BULK_UPLOAD") ? next.bulkUploaders : [],
  };
}

export function actionAllowed(
  profile: Pick<AccessProfileInput, "grants">,
  action: SensitiveAction,
): boolean {
  if (action === "EXPORT") return profile.grants.length > 0;
  if (action === "APPROVE_REQUESTS") {
    return APPROVAL_MODULES.some((module) => levelOf(profile, module) !== "NONE");
  }
  return levelOf(profile, "uploaders") === "EDIT";
}

export function profileErrors(profile: AccessProfileInput): Partial<Record<"name" | "grants" | "uploaders", string>> {
  return {
    ...(profile.name.trim() ? {} : { name: "Enter a profile name" }),
    ...(profile.grants.length ? {} : { grants: "Give access to at least one module" }),
    ...(profile.actions.includes("BULK_UPLOAD") && !profile.bulkUploaders.length
      ? { uploaders: "Choose at least one uploader" }
      : {}),
  };
}

export function moduleNames(
  profile: Pick<AccessProfileInput, "grants">,
  level: "VIEW" | "EDIT",
  modules: Pick<RbacModule, "key" | "label">[],
): string {
  return modules
    .filter((module) => levelOf(profile, module.key) === level)
    .map((module) => module.label)
    .join(", ");
}

export function actionNames(profile: Pick<AccessProfileInput, "actions" | "bulkUploaders">): string {
  return ACTIONS.filter(({ key }) => profile.actions.includes(key))
    .map(({ key, label }) =>
      key === "BULK_UPLOAD"
        ? `${label} (${UPLOADERS.filter((item) => profile.bulkUploaders.includes(item.key)).map((item) => item.label).join(", ")})`
        : label,
    )
    .join(", ");
}

export interface HistoryRow {
  id: string;
  at: string;
  by: string;
  what: string;
  before: string;
  after: string;
}

/** One line per thing that changed, in the words used on the screen. */
export function historyRows(
  entries: HistoryEntry[],
  modules: Pick<RbacModule, "key" | "label">[],
  designations: Map<string, string>,
): HistoryRow[] {
  const people = (value: Record<string, unknown> | null) =>
    !value
      ? "—"
      : value.employeeScope === "ALL"
        ? "Everyone"
        : ((value.designationIds as string[]) ?? []).map((id) => designations.get(id) ?? "Removed designation").join(", ");
  const summary = (value: Record<string, unknown> | null) => {
    if (!value) return "—";
    const profile = value as unknown as AccessProfile;
    return [
      ["View", moduleNames(profile, "VIEW", modules)],
      ["Edit", moduleNames(profile, "EDIT", modules)],
      ["Also", actionNames(profile)],
    ]
      .filter(([, text]) => text)
      .map(([label, text]) => `${label}: ${text}`)
      .join(". ");
  };

  return entries.flatMap((entry) => {
    const { before, after } = entry;
    const row = (what: string, from: string, to: string, part = ""): HistoryRow => ({
      id: `${entry.id}${part}`,
      at: entry.at,
      by: entry.by,
      what,
      before: from || "—",
      after: to || "—",
    });
    if (entry.entity === "rbac_setting") {
      const word = (value: Record<string, unknown> | null) => (value?.enabled ? "On" : "Off");
      return [row("Sub-admins for this project", word(before), word(after))];
    }
    const subject = entry.subject ?? "Unnamed";
    if (entry.entity === "access_profile") {
      const state = !before ? "profile added" : !after ? "profile deleted" : "profile changed";
      return [row(`${subject}: ${state}`, summary(before), summary(after))];
    }
    const who = (value: Record<string, unknown> | null) =>
      value ? `${String(value.accessProfileName ?? "No profile")}, ${people(value)}` : "—";
    if (!before) return [row(`${subject}: added`, "—", who(after))];
    if (!after) return [row(`${subject}: deactivated`, who(before), "—")];
    const rows: HistoryRow[] = [];
    if (before.accessProfileId !== after.accessProfileId) {
      rows.push(row(`${subject}: access profile`, String(before.accessProfileName ?? "—"), String(after.accessProfileName ?? "—"), "-profile"));
    }
    if (people(before) !== people(after)) {
      rows.push(row(`${subject}: employees they see`, people(before), people(after), "-scope"));
    }
    return rows;
  });
}
