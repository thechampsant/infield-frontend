import { apiClient } from "./api-client";
import { DEFAULT_LIST_PAGE_SIZE, MAX_LIST_PAGE_SIZE, type ListMeta } from "./pagination";
import type { BackendUser } from "./types";

const base = "/api/v1/approver-mapping";
export type MappingGap = "L1_ONLY" | "L2_ONLY" | "NEITHER";
export type MappingFilter = "ALL" | "NO_L1" | "NO_L2" | "NEITHER";
export type MappingCoverage = Record<MappingGap | "BOTH" | "activeEmployees", number> & {
  outcomes: Partial<Record<MappingGap | "BOTH", Record<string, number>>>;
  updatedAt: string | null;
};
type Person = { id: string; employeeCode: string; name: string };
export interface MappingRow {
  employee: Person;
  designation: string;
  configuration: string | null;
  l1: Person | null;
  l2: Person | null;
  claimsGo: string;
  status: string;
}
export interface MappingPage {
  items: MappingRow[];
  coverage: MappingCoverage;
  pagination: ListMeta;
}
export interface MappingResult {
  accepted: boolean;
  total: number;
  invalidCount: number;
  createdCount: number;
  updatedCount: number;
  auditId?: string;
  hasErrorLog?: boolean;
  errors: { row: number; employeeCode: string; level: string; approverCode: string; error: string }[];
}

export function canManageApprovers(user?: BackendUser | null) {
  const role = user?.role?.toUpperCase();
  return role === "SUPER_ADMIN" || role === "ACCOUNT_ADMIN" ||
    (role === "PROJECT_ADMIN" && (!user?.adminAccess?.length || user.adminAccess.includes("uploaders")));
}

function list(projectId: string, page = 1, filter: MappingFilter = "ALL", search = "", pageSize = DEFAULT_LIST_PAGE_SIZE) {
  const params = new URLSearchParams({ projectId, page: String(page), pageSize: String(pageSize), filter, search });
  return apiClient.get<MappingPage>(base + "?" + params);
}

export const approverMappingService = {
  list,
  coverage(projectId: string) {
    return apiClient.get<MappingCoverage>(base + "/coverage?" + new URLSearchParams({ projectId }));
  },
  download(projectId: string, category?: MappingGap) {
    const params = new URLSearchParams({ projectId });
    if (category) params.set("category", category);
    return apiClient.getBlob(base + (category ? "/export?" : "/template?") + params);
  },
  upload(projectId: string, file: File) {
    const data = new FormData();
    data.append("projectId", projectId);
    data.append("file", file);
    return apiClient.postFormData<MappingResult>(base + "/upload", data);
  },
  // The editor can contain unsaved designation changes. Join by employee id, not saved configuration.
  async uploadedL2(projectId: string, signal?: AbortSignal) {
    const result = new Map<string, string>();
    for (let page = 1; ; page++) {
      signal?.throwIfAborted();
      const { items, pagination } = await list(projectId, page, "ALL", "", MAX_LIST_PAGE_SIZE);
      for (const { employee, l2 } of items) if (l2) result.set(employee.id, l2.id);
      if (page >= pagination.totalPages) return result;
    }
  },
};
