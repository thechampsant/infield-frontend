import { apiClient } from "./api-client";

export type FinanceTab = "pending" | "validated" | "settled" | "rejected";
export type FinanceAction = "validate" | "reject" | "settle";
export type FinanceTarget = { id: string; module: "claims" | "visits" };
export type FinanceFilters = Record<string, string>;
export type FinanceChip = { label: string; actor?: string; date?: string };
export type FinanceRow = FinanceTarget & {
  tab: FinanceTab;
  canReject: boolean;
  number: string;
  employee: string;
  employeeCode: string;
  designation: string;
  type: string;
  mode?: string;
  date?: string;
  submitted?: string;
  amount: number;
  distance?: number;
  claimableDistance?: number;
  capped?: boolean;
  legs: number;
  days: number;
  chips: FinanceChip[];
  approvalPath: string;
  financeSince?: string;
  validatedAt?: string;
  payoutDate?: string;
  reference?: string;
  rejectedAt?: string;
  rejectionStage?: string;
  reason?: string;
};
export type FinanceDetail = FinanceRow & {
  rate?: number;
  maxDistance?: number;
  cap?: number | null;
  rules?: string;
  remarks?: string;
  fields?: { label: string; value: string }[];
  attachments?: string[];
  travelLegs?: { fromLabel?: string; fromVisitLabel?: string; toLabel?: string; toVisitLabel?: string; distanceKm: number }[];
  history: { level: number; action: string; actor?: string; date?: string; stage?: string; remarks?: string }[];
};
export type FinanceQueue = {
  rows: FinanceRow[];
  total: number;
  amount: number;
  pageSize: number;
  counts: Record<FinanceTab, number>;
  pendingAmount: number;
  validatedAmount: number;
  oldestDays: number;
  payoutDays: number[];
  nextPayoutDate: string;
  types: string[];
  designations: [string, string][];
  paths: string[];
};

const base = "/api/v1/finance-inbox";
export const financeInboxService = {
  access: () => apiClient.get<{ allowed: boolean; pending: number }>(base + "/access"),
  list: (tab: FinanceTab, filters: FinanceFilters, page: number, signal?: AbortSignal) =>
    apiClient.request<FinanceQueue>(`${base}?${new URLSearchParams({ ...filters, tab, page: String(page) })}`, { signal }),
  detail: ({ module, id }: FinanceTarget) => apiClient.get<FinanceDetail>(`${base}/${module}/${id}`),
  export: (filters: FinanceFilters) => apiClient.getBlob(`${base}/export?${new URLSearchParams(filters)}`),
  act: (action: FinanceAction, stage: FinanceTab, claims: FinanceTarget[], fields: {
    reason?: string; payoutDate?: string; reference?: string;
  }) => apiClient.post<{ applied: FinanceTarget[]; skipped: FinanceTarget[] }>(base + "/actions", { action, stage, claims, ...fields }),
};
