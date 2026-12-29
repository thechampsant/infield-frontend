import { apiClient } from "../../api-client";

const base = "/api/v1/reports/usha/custom";
export interface UshaActiveUser {
  employeeId: string;
  employeeName: string;
  designation: string;
  region: string;
  joiningDate: string;
  status: "Active";
}
export interface UshaActiveUsersMetadata {
  month: string;
  cutoff: string;
  snapshotId?: string;
  status: "ready" | "incomplete" | "pending" | "failed";
  generatedAt?: string;
  pendingReason?: "generating" | "awaiting_worker";
  total: number;
  unresolved: number;
  excluded?: number;
  designations: string[];
  regions: string[];
}
export interface UshaActiveUsersResult extends UshaActiveUsersMetadata {
  filteredTotal: number;
  page: number;
  pageSize: number;
  rows: UshaActiveUser[];
}
export type UshaActiveUsersFilters = { search: string; designation: string; region: string };
export const ushaCustomReportService = {
  availability(projectId: string) {
    return apiClient.get<{ enabled: boolean }>(`${base}/availability?${new URLSearchParams({ projectId })}`);
  },
  metadata(projectId: string) {
    return apiClient.get<UshaActiveUsersMetadata>(`${base}/active-users/metadata?${new URLSearchParams({ projectId })}`);
  },
  activeUsers(projectId: string, filters: UshaActiveUsersFilters, page: number, snapshotId?: string) {
    return apiClient.get<UshaActiveUsersResult>(`${base}/active-users?${new URLSearchParams({ projectId, ...filters, page: String(page), pageSize: "50", ...(snapshotId ? { snapshotId } : {}) })}`);
  },
  export(projectId: string, filters: UshaActiveUsersFilters, snapshotId: string) {
    return apiClient.getBlob(`${base}/active-users/export?${new URLSearchParams({ projectId, ...filters, snapshotId })}`);
  },
};
