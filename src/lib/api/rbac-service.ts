import { apiClient } from "./api-client";
import type { AccessLevel } from "@/lib/auth/sub-admin";

export type SensitiveAction = "EXPORT" | "BULK_UPLOAD" | "DEACTIVATE_USERS" | "APPROVE_REQUESTS";
export type EmployeeScope = "ALL" | "DESIGNATIONS";

export interface AccessGrant {
  module: string;
  level: AccessLevel;
}

export interface AccessProfileInput {
  name: string;
  grants: AccessGrant[];
  actions: SensitiveAction[];
  bulkUploaders: string[];
}

export interface AccessProfile extends AccessProfileInput {
  id: string;
  usedBy: number;
  /** False when it gives more than the signed-in admin has. */
  editable: boolean;
  beyondYourAccess: string[];
}

export interface RbacModule {
  key: string;
  label: string;
  viewOnly: boolean;
  /** Turned on for this project. */
  active: boolean;
  canGrant: boolean;
}

export interface SubAdminAccessInput {
  accessProfileId: string;
  employeeScope: EmployeeScope;
  designationIds?: string[];
}

export interface CreateSubAdminInput extends SubAdminAccessInput {
  firstName: string;
  lastName: string;
  email: string;
}

export interface SubAdmin {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  accessProfileId: string;
  accessProfileName: string | null;
  employeeScope: EmployeeScope;
  designationIds: string[];
  editable: boolean;
  beyondYourAccess: string[];
}

export interface HistoryEntry {
  id: string;
  at: string;
  by: string;
  entity: "rbac_setting" | "access_profile" | "sub_admin";
  action: string;
  subject: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

const base = (projectId: string) => `/api/v1/rbac/projects/${encodeURIComponent(projectId)}`;

export const rbacService = {
  getSettings: (projectId: string) =>
    apiClient.get<{ enabled: boolean }>(`${base(projectId)}/settings`),
  setEnabled: (projectId: string, enabled: boolean) =>
    apiClient.put<{ enabled: boolean }>(`${base(projectId)}/settings`, { enabled }),
  listModules: (projectId: string) => apiClient.get<RbacModule[]>(`${base(projectId)}/modules`),
  listHistory: (projectId: string) => apiClient.get<HistoryEntry[]>(`${base(projectId)}/history`),

  listProfiles: (projectId: string) => apiClient.get<AccessProfile[]>(`${base(projectId)}/profiles`),
  createProfile: (projectId: string, input: AccessProfileInput) =>
    apiClient.post<AccessProfile>(`${base(projectId)}/profiles`, input),
  updateProfile: (projectId: string, id: string, input: AccessProfileInput) =>
    apiClient.patch<AccessProfile>(`${base(projectId)}/profiles/${encodeURIComponent(id)}`, input),
  deleteProfile: (projectId: string, id: string) =>
    apiClient.delete<{ id: string }>(`${base(projectId)}/profiles/${encodeURIComponent(id)}`),

  listSubAdmins: (projectId: string) => apiClient.get<SubAdmin[]>(`${base(projectId)}/sub-admins`),
  createSubAdmin: (projectId: string, input: CreateSubAdminInput) =>
    apiClient.post<{ user: SubAdmin; tempPassword: string }>(`${base(projectId)}/sub-admins`, input),
  updateSubAdmin: (projectId: string, id: string, input: SubAdminAccessInput) =>
    apiClient.patch<SubAdmin>(`${base(projectId)}/sub-admins/${encodeURIComponent(id)}`, input),
  deactivateSubAdmin: (projectId: string, id: string) =>
    apiClient.delete<{ id: string }>(`${base(projectId)}/sub-admins/${encodeURIComponent(id)}`),
};
