import { apiClient } from "./api-client";
import { ORIENT_PROJECT_ID } from "../orient/orient-report.constants";

const BASE = "/api/v1/reports/orient/claim-tracking";

export const ORIENT_CLAIM_REPORTS = {
  claims: {
    title: "Claims report",
    description: "Every claim with its Claim ID, Claim Date, submission time, current status and approver.",
  },
  "visit-claims": {
    title: "Visit claims report",
    description: "Every visit claim with its distance, claimable distance, current status and approver.",
  },
} as const;

export type ClaimReportKind = keyof typeof ORIENT_CLAIM_REPORTS;
export const CLAIM_REPORT_KINDS = ["claims", "visit-claims"] as const;

// Matches the published Orient report configs so existing cards and favorites open the new pages.
export function publishedClaimReportKind(reportId?: string): ClaimReportKind | undefined {
  if (reportId === "6a69e0fae936667dcac0e956") return "claims";
  if (reportId === "6a857999f1386ccffae315db") return "visit-claims";
}

export interface ClaimTrackingRow {
  id: string;
  claimId: string | null;
  employee: string;
  employeeId: string | null;
  designation: string | null;
  claimType: string | null;
  claimDate: string | null;
  submissionTime: string | null;
  amount: number | null;
  status: string;
  holder: string | null;
  validatedAt: string | null;
  payoutDate: string | null;
  distanceKm: number | null;
  claimableDistanceKm: number | null;
}

export interface ClaimTrackingDetails extends ClaimTrackingRow {
  capType?: string | null;
  cap?: number | null;
  rulesName?: string | null;
  approvalEnabled?: boolean;
  skippedLevels?: number[];
  remarks?: string | null;
  transport?: string | null;
  attachments?: string[];
  rejectionStage: string | null;
  payoutReference: string | null;
  financeSince?: string | null;
  maxDistanceKm?: number;
  perKmRate?: number;
  travelLegs?: { fromLabel?: string; fromVisitLabel?: string; toLabel?: string; toVisitLabel?: string; distanceKm: number }[];
  history: {
    action: string;
    stage: string | null;
    actor: string;
    timestamp: string | null;
    remarks: string | null;
  }[];
}

interface ClaimTrackingResponse {
  rows: ClaimTrackingRow[];
  counts: Record<string, number>;
  totalCount: number;
  showProjectAdmin: boolean;
  designations: { id: string; name: string }[];
}

interface ClaimReportFilters {
  designationId: string;
  status: string;
}

export function canRequestClaimTracking(projectId: string) {
  return Boolean(projectId) && (projectId === ORIENT_PROJECT_ID || process.env.NODE_ENV === "development");
}

function queryString(projectId: string, filters?: ClaimReportFilters, page?: number) {
  const query = new URLSearchParams({ projectId });
  if (filters?.designationId) query.set("designationId", filters.designationId);
  if (filters?.status) query.set("status", filters.status);
  if (page) query.set("page", String(page));
  return query.toString();
}

export const orientClaimTrackingService = {
  access(projectId: string, signal?: AbortSignal) {
    return apiClient.request<{ allowed: boolean }>(`${BASE}/access?${queryString(projectId)}`, { signal });
  },
  list(projectId: string, kind: ClaimReportKind, filters: ClaimReportFilters, page: number, signal: AbortSignal) {
    return apiClient.request<ClaimTrackingResponse>(`${BASE}/${kind}?${queryString(projectId, filters, page)}`, { signal });
  },
  detail(projectId: string, kind: ClaimReportKind, id: string, signal: AbortSignal) {
    return apiClient.request<ClaimTrackingDetails>(`${BASE}/${kind}/${encodeURIComponent(id)}?${queryString(projectId)}`, { signal });
  },
  download(projectId: string, kind: ClaimReportKind, filters: ClaimReportFilters) {
    return apiClient.getBlob(`${BASE}/${kind}/export?${queryString(projectId, filters)}`);
  },
};
