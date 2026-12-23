import { apiClient } from "./api-client";

const BASE = "/api/v1/reports";

// ─── Types ──────────────────────────────────────────────────────────────────

export interface ReportDataSource {
  sourceKey: string;
  displayName: string;
  collectionName: string;
  featureKey: string | null;
  entityType: string;
  primaryDateField?: string;
  referenceFields?: Record<string, ReportReferenceDisplayConfig>;
  formatterHints?: Record<string, ReportValueFormatterConfig>;
}

export interface ReportFieldMetadata {
  fieldKey: string;
  displayName: string;
  fieldType: string; // 'TXT' | 'NUM' | 'DATE' | 'BOOL' | 'IMAGE' | 'LOCATION'
  source: "schema" | "udf";
  valueKind?: "raw" | "reference" | "dateTimeObject" | "image" | "location" | "computed";
  isRef?: boolean;
  refModel?: string;
  refCollection?: string;
  refDisplayField?: string;
  refLocalField?: string;
  refForeignField?: string;
  refDisplayFields?: string[];
  storagePath?: string;
  /** Visit page (landing page or journey tab) the field is on; the picker groups by it. */
  pageName?: string;
  /** Order of that page in the visit. */
  pageOrder?: number;
  formatter?: ReportValueFormatterConfig;
}

export interface ReportReferenceDisplayConfig {
  enabled?: boolean;
  targetSourceKey?: string;
  collectionName?: string;
  localField?: string;
  foreignField?: string;
  displayField?: string;
  displayFields?: string[];
  separator?: string;
}

export interface ReportValueFormatterConfig {
  type?: "text" | "number" | "boolean" | "date" | "time" | "datetime" | "image" | "location";
  timezone?: string;
  format?: string;
}

export interface ReportSelectedColumn {
  fieldKey: string;
  sourceKey: string;
  headerName: string;
  order: number;
  fieldType: string;
  referenceDisplay?: ReportReferenceDisplayConfig;
  formatter?: ReportValueFormatterConfig;
}

export interface OrientReportFieldCatalog {
  layout: string;
  availableFields: ReportFieldMetadata[];
  selectedColumns: ReportSelectedColumn[];
}

export interface ReportCalculatedField {
  fieldName: string;
  formula: string;
  dataType: "number" | "text" | "date" | "boolean";
  order: number;
}

export interface ReportFilter {
  fieldKey: string;
  sourceKey: string;
  fieldType: string;
  controlType: "dropdown" | "date-range" | "numeric-range" | "toggle" | "text-search";
  order: number;
}

export interface ReportOutputSettings {
  fileFormat: "xls" | "csv";
  exportBehaviour: "direct" | "load-then-export" | "both";
  auditLogSheet?: boolean;
  fileNamePattern?: string;
  /** Orient-only fixed Excel layout; routes the report regardless of its name. */
  orientLayout?: string;
  orientColumnsInitialized?: boolean;
}

export interface ReportDateFilterConfig {
  fieldKey?: string;
  sourceKey?: string;
  valueType?: "date" | "number" | "istDateInfo" | "dateString";
  timezone?: string;
}

export interface ReportEnrichmentGroup {
  groupKey: string;
  enabled: boolean;
  order: number;
  options?: Record<string, unknown>;
}

export interface ReportDynamicUdfConfig {
  enabled?: boolean;
  schemaKeyField?: string;
  valueField?: string;
  includeInactiveFields?: boolean;
}

export interface ReportSourceFilter {
  /** FORM_BUILDER only: the form the report is locked to. */
  formConfigId?: string;
}

export interface ReportFormBuilderForm {
  _id: string;
  name: string;
  udfSchemaKey: string | null;
}

export interface ReportJoinConfig {
  joinType: "left" | "right" | "inner";
  primaryKeyField: string;
  secondaryKeyField: string;
}

export interface ReportDataScope {
  activeUsers?: string[];
  inactiveUsers?: string[];
  activeStores?: string[];
  inactiveStores?: string[];
}

export interface ReportConfigDocument {
  _id?: string;
  id?: string;
  projectId: string;
  reportName: string;
  description?: string;
  accessRoles: string[];
  primarySource: { sourceKey: string; collectionName: string };
  secondarySource?: { sourceKey: string; collectionName: string } | null;
  joinConfig?: ReportJoinConfig | null;
  dataScope: ReportDataScope;
  selectedColumns: ReportSelectedColumn[];
  calculatedFields: ReportCalculatedField[];
  filters: ReportFilter[];
  outputSettings: ReportOutputSettings;
  dateFilter?: ReportDateFilterConfig | null;
  enrichmentGroups?: ReportEnrichmentGroup[];
  dynamicUdf?: ReportDynamicUdfConfig | null;
  sourceFilter?: ReportSourceFilter | null;
  status: "draft" | "published" | "inactive";
  createdBy?: string;
  favorites?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateReportConfigInput {
  projectId: string;
  reportName: string;
  description?: string;
  accessRoles: string[];
  primarySource: { sourceKey: string; collectionName: string };
  secondarySource?: { sourceKey: string; collectionName: string } | null;
  joinConfig?: ReportJoinConfig | null;
  dataScope: ReportDataScope;
  selectedColumns: ReportSelectedColumn[];
  calculatedFields: ReportCalculatedField[];
  filters: ReportFilter[];
  outputSettings: ReportOutputSettings;
  dateFilter?: ReportDateFilterConfig | null;
  enrichmentGroups?: ReportEnrichmentGroup[];
  dynamicUdf?: ReportDynamicUdfConfig | null;
  sourceFilter?: ReportSourceFilter | null;
  status: "draft" | "published";
}

export type UpdateReportConfigInput = Partial<CreateReportConfigInput>;

export interface ExecuteReportParams {
  reportId: string;
  filters?: Record<string, unknown>;
  page?: number;
  pageSize?: number;
  fromDate?: string;
  toDate?: string;
}

export interface ExecuteReportResponse {
  data: Record<string, unknown>[];
  columns: { key: string; type: string }[];
  meta: {
    page: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
  };
  // Legacy flat fields (backwards compat)
  totalCount?: number;
  page?: number;
  pageSize?: number;
}

export interface ExportReportParams {
  reportId: string;
  filters?: Record<string, unknown>;
  format?: "xls" | "csv";
  fromDate?: string;
  toDate?: string;
  projectId?: string;
  /** From Load meta.totalCount — drives Generating Excel… N / T without a recount. */
  estimatedTotal?: number;
}

export type ReportExportJobStatus = "queued" | "running" | "ready" | "failed";

export interface ReportExportJob {
  jobId: string;
  status: ReportExportJobStatus;
  reportId: string;
  format: "xls" | "csv";
  fromDate?: string;
  toDate?: string;
  fileName?: string;
  error?: string;
  progress?: string;
  downloadUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface EnqueueExportJobResponse {
  jobId: string;
  status: ReportExportJobStatus;
}

export interface DraftPreviewParams {
  projectId: string;
  config: Omit<CreateReportConfigInput, "projectId" | "status"> & { status?: string };
  filters?: Record<string, unknown>;
  fromDate?: string;
  toDate?: string;
}

export interface DraftPreviewResponse extends ExecuteReportResponse {
  /** Per column header, how many of the first `checked` rows have a value; null when counting ran out of time. */
  fill: { checked: number; columns: Record<string, number> } | null;
}

export interface LinkCheckParams {
  projectId: string;
  primarySourceKey: string;
  secondarySourceKey: string;
  primaryKeyField: string;
  secondaryKeyField: string;
}

export interface LinkCheckResult {
  verdict: "ok" | "few" | "none" | "empty" | "slow";
  sampled: number;
  withValue: number;
  matched: number;
  indexed: boolean;
}

export interface PreviewReportParams {
  reportId: string;
  filters?: Record<string, unknown>;
}

// ─── Service ────────────────────────────────────────────────────────────────

export const reportConfigService = {
  /** Get all data sources available for the current project */
  async getDataSources(projectId: string): Promise<ReportDataSource[]> {
    return apiClient.get<ReportDataSource[]>(
      `${BASE}/data-sources?projectId=${encodeURIComponent(projectId)}`,
    );
  },

  /** Get fields for a specific data source */
  async getSourceFields(
    sourceKey: string,
    projectId: string,
    options: { schemaKey?: string; valueField?: string } = {},
  ): Promise<ReportFieldMetadata[]> {
    const params = new URLSearchParams({ projectId });
    if (options.schemaKey) params.set("schemaKey", options.schemaKey);
    if (options.valueField) params.set("valueField", options.valueField);
    return apiClient.get<ReportFieldMetadata[]>(
      `${BASE}/data-sources/${encodeURIComponent(sourceKey)}/fields?${params.toString()}`,
    );
  },

  /** Published Form Builder forms of the project (FORM_BUILDER report form picker) */
  async getFormBuilderForms(projectId: string): Promise<ReportFormBuilderForm[]> {
    return apiClient.get<ReportFormBuilderForm[]>(
      `${BASE}/data-sources/FORM_BUILDER/forms?projectId=${encodeURIComponent(projectId)}`,
    );
  },

  async getOrientFieldCatalog(projectId: string, sourceKey: string, layout?: string, reportId?: string): Promise<OrientReportFieldCatalog | null> {
    const query = new URLSearchParams({ projectId, sourceKey });
    if (layout) query.set("layout", layout);
    if (reportId) query.set("reportId", reportId);
    return apiClient.get<OrientReportFieldCatalog | null>(`${BASE}/config/orient-fields?${query}`);
  },

  async cloneConfig(reportId: string): Promise<ReportConfigDocument> {
    return apiClient.post<ReportConfigDocument>(`${BASE}/config/${encodeURIComponent(reportId)}/clone`, {});
  },

  /** Create a new report configuration */
  async createConfig(data: CreateReportConfigInput): Promise<ReportConfigDocument> {
    return apiClient.post<ReportConfigDocument>(`${BASE}/config`, data);
  },

  /** Update an existing report configuration */
  async updateConfig(reportId: string, data: UpdateReportConfigInput): Promise<ReportConfigDocument> {
    return apiClient.patch<ReportConfigDocument>(
      `${BASE}/config/${encodeURIComponent(reportId)}`,
      data,
    );
  },

  /** Get a single report configuration by ID */
  async getConfig(reportId: string): Promise<ReportConfigDocument> {
    return apiClient.get<ReportConfigDocument>(
      `${BASE}/config/${encodeURIComponent(reportId)}`,
    );
  },

  /** List all report configurations accessible to the current user */
  async listConfigs(projectId: string): Promise<ReportConfigDocument[]> {
    return apiClient.get<ReportConfigDocument[]>(
      `${BASE}/config?projectId=${encodeURIComponent(projectId)}`,
    );
  },

  /** Soft-delete a report configuration */
  async deleteConfig(reportId: string): Promise<void> {
    return apiClient.delete<void>(
      `${BASE}/config/${encodeURIComponent(reportId)}`,
    );
  },

  /** Toggle favorite status for a report */
  async toggleFavorite(reportId: string): Promise<{ isFavorite: boolean }> {
    return apiClient.post<{ isFavorite: boolean }>(
      `${BASE}/config/${encodeURIComponent(reportId)}/favorite`,
    );
  },

  /** Execute a report and get paginated results */
  async executeReport(params: ExecuteReportParams): Promise<ExecuteReportResponse> {
    return apiClient.post<ExecuteReportResponse>(`${BASE}/engine/execute`, params);
  },

  /** Export a report as a file download (returns a Blob) */
  async exportReport(params: ExportReportParams): Promise<Blob> {
    const headers: HeadersInit = {
      "Content-Type": "application/json",
    };
    const token = apiClient.getAccessToken();
    if (token) {
      (headers as Record<string, string>)["Authorization"] = `Bearer ${token}`;
    }

    const response = await fetch(`${BASE}/engine/export`, {
      method: "POST",
      headers,
      body: JSON.stringify(params),
      credentials: "include",
    });

    if (!response.ok) {
      throw new Error(`Export failed: ${response.statusText}`);
    }

    return response.blob();
  },

  /** Enqueue an async Excel/CSV export. Poll getExportJob until ready. */
  async enqueueExportJob(params: ExportReportParams): Promise<EnqueueExportJobResponse> {
    return apiClient.post<EnqueueExportJobResponse>(`${BASE}/engine/export-jobs`, {
      reportId: params.reportId,
      filters: params.filters,
      format: params.format || "xls",
      fromDate: params.fromDate,
      toDate: params.toDate,
      projectId: params.projectId,
      estimatedTotal: params.estimatedTotal,
    });
  },

  async getExportJob(jobId: string): Promise<ReportExportJob> {
    return apiClient.get<ReportExportJob>(
      `${BASE}/engine/export-jobs/${encodeURIComponent(jobId)}`,
    );
  },

  async getLatestExportJob(reportId: string): Promise<ReportExportJob | null> {
    return apiClient.get<ReportExportJob | null>(
      `${BASE}/engine/export-jobs?reportId=${encodeURIComponent(reportId)}`,
    );
  },

  /** Preview a report (max 20 rows) */
  /** Preview the report being built, without saving it. */
  async previewDraft(params: DraftPreviewParams): Promise<DraftPreviewResponse> {
    return apiClient.post<DraftPreviewResponse>(`${BASE}/engine/draft-preview`, params);
  },

  /** Check how many rows of one source find a match in another on the chosen fields. */
  async checkLink(params: LinkCheckParams): Promise<LinkCheckResult> {
    return apiClient.post<LinkCheckResult>(`${BASE}/engine/link-check`, params);
  },

  async previewReport(params: PreviewReportParams): Promise<ExecuteReportResponse> {
    return apiClient.post<ExecuteReportResponse>(`${BASE}/engine/preview`, params);
  },
};
