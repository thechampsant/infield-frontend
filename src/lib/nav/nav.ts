export type IconName =
  | "badgeCheck"
  | "bell"
  | "building2"
  | "clipboardList"
  | "cog"
  | "folder"
  | "inbox"
  | "layoutDashboard"
  | "lineChart"
  | "listChecks"
  | "package"
  | "settings"
  | "shield"
  | "store"
  | "toggleLeft"
  | "user"
  | "userCheck"
  | "users"
  | "workflow";

export type NavItem = {
  label: string;
  href: string;
  icon?: IconName;
  badge?: number | string;
};

export type NavSection = {
  title?: string;
  items: NavItem[];
};

export const superAdminNav: NavSection[] = [
  {
    title: "Setup",
    items: [
      { label: "Accounts", href: "/super-admin/accounts", icon: "cog" },
    ],
  },
];

export const accountAdminNav: NavSection[] = [
  {
    title: "Menu",
    items: [
      { label: "Setup", href: "/account-admin/projects", icon: "settings" },
    ],
  },
];

/**
 * Manager-level nav: Overview, Inbox, and Reports are static core items.
 * Additional modules are appended from project config at runtime (not hardcoded here).
 */
export function managerNav(inboxBadge?: number | string, overviewAllowed = true): NavSection[] {
  return [
    {
      title: "Menu",
      items: [
        ...(overviewAllowed ? [{ label: "Overview", href: "/workspace", icon: "layoutDashboard" as const }] : []),
        {
          label: "Inbox",
          href: "/workspace/inbox",
          icon: "inbox",
          ...(inboxBadge !== undefined && inboxBadge !== 0 && inboxBadge !== "0"
            ? { badge: inboxBadge }
            : {}),
        },
        { label: "Reports", href: "/workspace/reports", icon: "lineChart" },
      ],
    },
  ];
}

/** @deprecated Use projectAdminDrawerNav for the design-spec Project Admin shell. */
export function projectAdminNav(accountCode: string, projectCode: string): NavSection[] {
  const base = `/project-admin/${accountCode}/${projectCode}`;
  return [
    {
      title: "Main",
      items: [{ label: "Dashboard", href: `${base}`, icon: "layoutDashboard" }],
    },
    {
      title: "Master Data",
      items: [
        { label: "Users", href: `${base}/master-data/users`, icon: "users" },
        { label: "Designations", href: `${base}/master-data/designations`, icon: "badgeCheck" },
        { label: "Stores", href: `${base}/master-data/stores`, icon: "store" },
        { label: "Products", href: `${base}/master-data/products`, icon: "package" },
        { label: "User-Store Map", href: `${base}/master-data/user-store-map`, icon: "listChecks" },
        { label: "Product-Store Map", href: `${base}/master-data/product-store-map`, icon: "listChecks" },
      ],
    },
    {
      title: "Configuration",
      items: [
        { label: "Modules", href: `${base}/modules`, icon: "toggleLeft" },
        { label: "Attendance Configuration", href: `${base}/modules/attendance`, icon: "userCheck" },
      ],
    },
  ];
}

export type ProjectAdminDrawerIcon =
  | "users"
  | "settings"
  | "fileText"
  | "pieChart"
  | "refreshCw"
  | "layoutDashboard"
  | "star"
  | "plus";

export type ProjectAdminDrawerSubItem = {
  key: string;
  label: string;
  href: string;
  icon?: ProjectAdminDrawerIcon;
};

export type ProjectAdminDrawerItem = {
  label: string;
  href: string;
  icon: ProjectAdminDrawerIcon;
  children?: ProjectAdminDrawerSubItem[];
};

export function projectAdminBase(accountCode: string, projectCode: string): string {
  return `/project-admin/${accountCode}/${projectCode}`;
}

/** Design-spec drawer nav: include each setup item only when that area is granted. */
export function projectAdminDrawerNav(
  accountCode: string,
  projectCode: string,
  options?: {
    canManageModules?: boolean;
    canManageReports?: boolean;
    customReportsEnabled?: boolean;
    adminAccess?: Array<
      "uploaders" | "modules" | "web-modules" | "form-builder" | "reports" | "dashboards"
    >;
    /** Super Admins, and Project Admins once it is on for the project. */
    subAdmins?: boolean;
  },
): ProjectAdminDrawerItem[] {
  const base = projectAdminBase(accountCode, projectCode);
  const access = options?.adminAccess;
  const has = (area: NonNullable<typeof access>[number]) =>
    access ? access.includes(area) : options?.canManageModules !== false;

  const items: ProjectAdminDrawerItem[] = [];
  if (has("uploaders")) {
    items.push({
      label: "Uploaders",
      href: `${base}/uploaders/designations`,
      icon: "users",
    });
  }
  if (has("modules")) {
    items.push({ label: "Modules", href: `${base}/modules`, icon: "settings" });
  }
  if (has("web-modules")) {
    items.push({
      label: "Web Modules",
      href: `${base}/web-modules`,
      icon: "settings",
    });
  }
  if (has("form-builder")) {
    items.push({
      label: "Form Builder",
      href: `${base}/form-builder`,
      icon: "fileText",
    });
  }
  if (has("reports")) {
    const canManageReports = options?.canManageReports !== false;
    items.push({
      label: "Reports",
      href: `${base}/reports`,
      icon: "pieChart",
      children: [
        {
          key: "all-reports",
          label: "All Reports",
          href: `${base}/reports`,
          icon: "fileText",
        },
        {
          key: "favorites",
          label: "Favorites",
          href: `${base}/reports?tab=favorites`,
          icon: "star",
        },
        ...(canManageReports
          ? [
              {
                key: "new-report",
                label: "New Report",
                href: `${base}/reports/new`,
                icon: "plus" as const,
              },
            ]
          : []),
        ...(options?.customReportsEnabled
          ? [
              {
                key: "custom-reports",
                label: "Custom Reports",
                href: `${base}/reports/custom`,
                icon: "fileText" as const,
              },
            ]
          : []),
      ],
    });
  }
  if (has("dashboards")) {
    items.push({
      label: "Dashboards",
      href: `${base}/dashboards`,
      icon: "layoutDashboard",
    });
  }
  if (options?.subAdmins) {
    items.push({ label: "Sub-admins", href: `${base}/sub-admins`, icon: "users" });
  }
  return items;
}

export function uploadersTabs(
  accountCode: string,
  projectCode: string,
  options: { leaveEnabled?: boolean } = {},
) {
  const base = `${projectAdminBase(accountCode, projectCode)}/uploaders`;
  const tabs = [
    { label: "Roles", href: `${base}/roles` },
    { label: "Designations", href: `${base}/designations` },
    { label: "Users", href: `${base}/users` },
    { label: "Stores", href: `${base}/stores` },
    { label: "Products", href: `${base}/products` },
    { label: "User-Store Map", href: `${base}/user-store-map` },
    { label: "PJP", href: `${base}/pjp` },
    { label: "Reportee Map", href: `${base}/reportee-map` },
    { label: "Approver Mapping", href: `${base}/approver-mapping` },
    { label: "Product-Store Map", href: `${base}/product-store-map` },
    { label: "Target Master", href: `${base}/target-master` },
  ];
  if (options.leaveEnabled) {
    tabs.push({ label: "Leave Balance", href: `${base}/leave-balance` });
  }
  return tabs;
}
