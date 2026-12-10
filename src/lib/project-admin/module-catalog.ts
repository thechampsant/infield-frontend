/**
 * Project module catalog for Setup → Module Configuration (INF2-1948).
 * Keys align with backend feature-config `modules[].key` where applicable.
 */

export type ModuleAccent = "blue" | "teal" | "purple" | "amber";

export interface ProjectModuleDefinition {
  id: string;
  name: string;
  description: string;
  accent: ModuleAccent;
  /** Default when feature-config has no entry for this key */
  defaultEnabled: boolean;
  comingSoon: boolean;
  /** Relative path under project-admin base, e.g. `modules/attendance` */
  configPath?: string;
  /** Only show enable/disable, with no configuration action. */
  toggleOnly?: boolean;
}

export const PROJECT_MODULE_CATALOG: ProjectModuleDefinition[] = [
  {
    id: "attendance",
    name: "Attendance",
    description:
      "Track daily check-in/check-out with GPS, photos, and geo-fencing.",
    accent: "blue",
    defaultEnabled: true,
    comingSoon: false,
    configPath: "modules/attendance",
  },
  {
    id: "mood-checker",
    name: "Mood Checker",
    description:
      "Quick mood check-ins with emoji options, configurable frequency, and enforcement.",
    accent: "purple",
    defaultEnabled: false,
    comingSoon: false,
    configPath: "modules/mood-checker",
  },
  {
    id: "leave",
    name: "Leave",
    description:
      "Manage leave policies, balances, approval workflows, and holidays.",
    accent: "teal",
    defaultEnabled: false,
    comingSoon: false,
    configPath: "modules/leave",
  },
  {
    id: "od",
    name: "OD",
    description: "Assign OD templates, configure field visit rules, and route approvals.",
    accent: "teal",
    defaultEnabled: false,
    comingSoon: false,
    configPath: "modules/od",
  },
  {
    id: "claims",
    name: "Claims",
    description: "Manage expense claims and approval workflows.",
    accent: "teal",
    defaultEnabled: true,
    comingSoon: false,
    configPath: "modules/claims",
  },
  {
    id: "visits",
    name: "Visits",
    description: "Plan and track store visits with PJP.",
    accent: "purple",
    defaultEnabled: true,
    comingSoon: false,
    configPath: "modules/visit",
  },
  {
    id: "resources",
    name: "Resources",
    description: "Share documents and training materials.",
    accent: "blue",
    defaultEnabled: true,
    comingSoon: false,
    configPath: "modules/documents",
  },
  {
    id: "notifications",
    name: "Notifications",
    description: "Configure targeted In-App, Push, and Pop-Up notifications.",
    accent: "amber",
    defaultEnabled: true,
    comingSoon: false,
    configPath: "modules/notifications",
  },
  {
    id: "connect",
    name: "Connect",
    description: "Instantly connect with your team using instant messaging",
    accent: "blue",
    defaultEnabled: false,
    comingSoon: false,
    configPath: "modules/connect",
  },
  {
    id: "custom-view",
    name: "Custom View",
    description:
      "Configure one or more Excel-driven views per designation, with independent columns and uploads.",
    accent: "purple",
    defaultEnabled: true,
    comingSoon: false,
    configPath: "modules/custom-view",
  },
  {
    id: "form-builder",
    name: "Form Builder",
    description: "Create and manage custom forms for field data collection.",
    accent: "purple",
    defaultEnabled: true,
    comingSoon: false,
    configPath: "form-builder",
  },
  {
    id: "sales",
    name: "Sales",
    description: "Capture sales data and performance metrics.",
    accent: "teal",
    defaultEnabled: false,
    comingSoon: false,
    configPath: "modules/sales",
  },
  {
    id: "stock",
    name: "Stock",
    description: "Manage stock movements, balances, deductions, and reconciliation.",
    accent: "blue",
    defaultEnabled: false,
    comingSoon: false,
    configPath: "modules/stock",
  },
  {
    id: "target-vs-achievement",
    name: "Target vs Achievement",
    description: "Set targets and track achievement against goals.",
    accent: "amber",
    defaultEnabled: false,
    comingSoon: false,
    configPath: "modules/target-vs-achievement",
  },
  {
    id: "store-profile",
    name: "Store Profile",
    description:
      "Choose which Store Master fields appear on the in-app store profile, and in what order.",
    accent: "purple",
    defaultEnabled: false,
    comingSoon: false,
    configPath: "modules/store-profile",
  },
  {
    id: "profile-documents",
    name: "Documents",
    description: "Choose which designations can access official letters and payslips in their profile.",
    accent: "purple",
    defaultEnabled: false,
    comingSoon: false,
    configPath: "modules/profile-documents",
  },
  {
    id: "helpdesk",
    name: "Helpdesk",
    description: "Enable Helpdesk for this project's mobile app.",
    accent: "teal",
    defaultEnabled: false,
    comingSoon: false,
    toggleOnly: true,
  },
];
