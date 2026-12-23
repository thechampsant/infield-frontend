"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  Bookmark,
  Check,
  Eye,
  Loader2,
} from "lucide-react";
import { isOrientProject, sourceKeyToOrientExportType } from "@/lib/orient/orient-report.constants";
import { initializeOrientSelection } from "@/lib/reports/orient-column-selection";
import { formatReportDate } from "@/lib/reports/report-date-format";
import { reportConfigService } from "@/lib/api/report-config-service";
import { designationService } from "@/lib/api/designation-service";
import { useProjectContext } from "@/lib/project-admin/project-context";
import { useAuth } from "@/lib/auth/auth-context";
import {
  isReportFavoriteForUser,
  notifyReportsChanged,
  setCachedReportTitle,
  subscribeReportsChanged,
} from "@/lib/reports/report-nav-state";
import { ReportsHeader } from "../reports-header";
import { useOptionalReportsShell } from "../reports-shell";
import type {
  ReportConfigDocument,
  ReportDataSource,
  ReportFieldMetadata,
  ReportCalculatedField,
  ReportFilter,
  ReportJoinConfig,
  ReportDataScope,
  ReportOutputSettings,
  CreateReportConfigInput,
  ReportDynamicUdfConfig,
  ReportDateFilterConfig,
  ReportFormBuilderForm,
} from "@/lib/api/report-config-service";
import type { Designation } from "@/lib/api";

const FORM_BUILDER_SOURCE_KEY = "FORM_BUILDER";
const UUID_KEY_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USER_MASTER_FILTER_FIELD_ALIASES: Record<string, string> = {
  "userMaster.employeeId": "employeeId",
  "userMaster.email": "email",
};

/** Form-specific keys: `udf.<key>` answers or raw root-level answer UUIDs. */
function isFormAnswerKey(fieldKey: string): boolean {
  return fieldKey.startsWith("udf.") || UUID_KEY_PATTERN.test(fieldKey);
}
import { SectionReportDetails } from "./section-report-details";
import { SectionBaseDataset } from "./section-base-dataset";
import { SectionFieldsColumns } from "./section-fields-columns";
import { SectionCalculatedFields } from "./section-calculated-fields";
import { SectionFilters } from "./section-filters";
import { SectionOutputSettings } from "./section-output-settings";
import { SectionPlaceholder } from "./section-placeholder";
import { BottomActionBar, type AutoSaveStatus } from "./bottom-action-bar";
import type { SelectedField } from "./field-picker-panel";

// ─── Props ──────────────────────────────────────────────────────────────────

interface ReportBuilderPageProps {
  accountCode: string;
  projectCode: string;
  reportId?: string; // If provided, edit mode
}

// ─── Section Card Wrapper ───────────────────────────────────────────────────

function SectionCard({
  number,
  title,
  subtitle,
  badge,
  children,
}: {
  number: number;
  title: string;
  subtitle?: string;
  badge?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-[#dde6f0] bg-white shadow-[0_2px_8px_rgba(30,95,168,0.06)]">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl border-b border-[#eef3f9] px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[#1e5fa8] text-xs font-bold text-white">
            {number}
          </span>
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 min-w-0">
            <h3 className="text-sm font-bold text-[#0c1929]">{title}</h3>
          {subtitle && (
              <p className="text-xs text-[#7a95b5]">{subtitle}</p>
          )}
        </div>
      </div>
        {badge && (
          <span className="rounded-full border border-[#dde6f0] bg-[#f8fafd] px-2.5 py-0.5 text-[11px] font-semibold text-[#3a5272]">
            {badge}
          </span>
        )}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

// ─── Component ──────────────────────────────────────────────────────────────

export function ReportBuilderPage({
  accountCode,
  projectCode,
  reportId,
}: ReportBuilderPageProps) {
  const router = useRouter();
  const { projectId } = useProjectContext();
  const { user } = useAuth();
  const reportsShell = useOptionalReportsShell();
  const isEditMode = !!reportId;
  const baseUrl = `/project-admin/${accountCode}/${projectCode}/reports`;

  // ─── State ────────────────────────────────────────────────────────────────
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dataSources, setDataSources] = useState<ReportDataSource[]>([]);
  const [designations, setDesignations] = useState<Designation[]>([]);
  const [navCounts, setNavCounts] = useState<{
    all: number;
    favorites: number;
  } | null>(null);

  // Form state
  const [reportName, setReportName] = useState("");
  const [description, setDescription] = useState("");
  const [accessRoles, setAccessRoles] = useState<string[]>([]);
  const [primarySourceKey, setPrimarySourceKey] = useState("");
  const [primaryCollectionName, setPrimaryCollectionName] = useState("");
  const [secondaryEnabled, setSecondaryEnabled] = useState(false);
  const [secondarySourceKey, setSecondarySourceKey] = useState("");
  const [secondaryCollectionName, setSecondaryCollectionName] = useState("");
  const [joinConfig, setJoinConfig] = useState<ReportJoinConfig | null>(null);
  const [dataScope, setDataScope] = useState<ReportDataScope>({});
  const [selectedColumns, setSelectedColumns] = useState<SelectedField[]>([]);
  const [calculatedFieldsEnabled, setCalculatedFieldsEnabled] = useState(false);
  const [calculatedFields, setCalculatedFields] = useState<
    ReportCalculatedField[]
  >([]);
  const [filters, setFilters] = useState<ReportFilter[]>([]);
  const [outputSettings, setOutputSettings] = useState<ReportOutputSettings>({
    fileFormat: "xls",
    exportBehaviour: "load-then-export",
  });
  const [dynamicUdf, setDynamicUdf] = useState<ReportDynamicUdfConfig>({
    enabled: false,
    schemaKeyField: "default",
    valueField: "udfFields",
  });
  const [dateFilter, setDateFilter] = useState<ReportDateFilterConfig>({});
  const [formConfigId, setFormConfigId] = useState("");
  const [formOptions, setFormOptions] = useState<ReportFormBuilderForm[]>([]);
  const [formsLoadedProjectId, setFormsLoadedProjectId] = useState<string | null>(null);
  const [status, setStatus] = useState<"draft" | "published">("draft");

  // Fields fetched from API
  const [primaryFields, setPrimaryFields] = useState<ReportFieldMetadata[]>([]);
  const [orientFields, setOrientFields] = useState<ReportFieldMetadata[]>([]);
  const [orientCatalogKey, setOrientCatalogKey] = useState<string | null>(null);
  const [orientFieldsError, setOrientFieldsError] = useState<string | null>(null);
  const orientLayout = isOrientProject(projectCode) ? sourceKeyToOrientExportType(primarySourceKey, outputSettings.orientLayout) : null;
  const requiredOrientCatalogKey = orientLayout ? `${projectId}:${primarySourceKey}:${orientLayout}` : null;
  const orientFieldsReady = !orientLayout || orientCatalogKey === requiredOrientCatalogKey;
  const [secondaryFields, setSecondaryFields] = useState<ReportFieldMetadata[]>(
    [],
  );

  // UI state
  const [isSaving, setIsSaving] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [previewData, setPreviewData] = useState<{
    columns: { key: string; type: string }[];
    data: Record<string, unknown>[];
  } | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const currentSnapshot = useMemo(
    () =>
      JSON.stringify({
        reportName,
        description,
        accessRoles,
        primarySourceKey,
        secondaryEnabled,
        secondarySourceKey,
        joinConfig,
        dataScope,
        selectedColumns,
        calculatedFieldsEnabled,
        calculatedFields,
        filters,
        outputSettings,
        dynamicUdf,
        dateFilter,
        formConfigId,
      }),
    [
      reportName,
      description,
      accessRoles,
      primarySourceKey,
      secondaryEnabled,
      secondarySourceKey,
      joinConfig,
      dataScope,
      selectedColumns,
      calculatedFieldsEnabled,
      calculatedFields,
      filters,
      outputSettings,
      dynamicUdf,
      dateFilter,
      formConfigId,
    ],
  );

  const effectiveAutoSaveStatus: AutoSaveStatus = isSaving
    ? "saving"
    : !loading && savedSnapshot !== null && currentSnapshot !== savedSnapshot
      ? "unsaved"
      : "saved";

  // ─── Load nav counts (standalone fallback only) ───────────────────────────
  useEffect(() => {
    if (reportsShell || !projectId) return;
    let cancelled = false;
    const fetchCounts = () => {
      reportConfigService
        .listConfigs(projectId)
        .then((configs) => {
          if (cancelled) return;
          const favs = configs.filter((cfg) =>
            isReportFavoriteForUser(cfg, user),
          ).length;
          setNavCounts({ all: configs.length, favorites: favs });
        })
        .catch(() => {
          // Non-blocking for builder
        });
    };
    fetchCounts();
    const unsubscribe = subscribeReportsChanged(fetchCounts);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [reportsShell, projectId, user]);

  // ─── Populate form from existing config ───────────────────────────────────
  const populateForm = useCallback(
    (config: ReportConfigDocument) => {
      const nextReportName = config.reportName || "";
      const nextDescription = config.description || "";
      const nextAccessRoles = config.accessRoles || [];
      const nextPrimarySourceKey = config.primarySource?.sourceKey || "";
      const nextPrimaryCollectionName = config.primarySource?.collectionName || "";
      const nextSecondaryEnabled = Boolean(config.secondarySource);
      const nextSecondarySourceKey = config.secondarySource?.sourceKey || "";
      const nextSecondaryCollectionName = config.secondarySource?.collectionName || "";
      const nextJoinConfig = config.joinConfig || null;
      const nextDataScope = config.dataScope || {};
      const nextSelectedColumns: SelectedField[] = (
        [...(config.selectedColumns || [])].sort((left, right) => left.order - right.order)
      ).map((col) => ({
        fieldKey: col.fieldKey,
        sourceKey: col.sourceKey,
        headerName: col.headerName,
        fieldType: col.fieldType,
        displayName: col.headerName,
        referenceDisplay: col.referenceDisplay,
        formatter: col.formatter,
      }));
      const nextCalcEnabled = Boolean(
        config.calculatedFields && config.calculatedFields.length > 0,
      );
      const nextCalcFields = nextCalcEnabled ? config.calculatedFields : [];
      const nextFilters = config.filters || [];
      const nextOutputSettings = config.outputSettings || {
        fileFormat: "xls",
        exportBehaviour: "load-then-export",
      };
      const nextDynamicUdf = config.dynamicUdf || {
        enabled: false,
        schemaKeyField: "default",
        valueField: "udfFields",
      };
      const nextDateFilter = config.dateFilter || {};
      const nextFormConfigId = config.sourceFilter?.formConfigId || "";

      setReportName(nextReportName);
      setDescription(nextDescription);
      setAccessRoles(nextAccessRoles);
      setPrimarySourceKey(nextPrimarySourceKey);
      setPrimaryCollectionName(nextPrimaryCollectionName);
      setSecondaryEnabled(nextSecondaryEnabled);
      setSecondarySourceKey(nextSecondarySourceKey);
      setSecondaryCollectionName(nextSecondaryCollectionName);
      setJoinConfig(nextJoinConfig);
      setDataScope(nextDataScope);
      setSelectedColumns(nextSelectedColumns);
      setOrientCatalogKey(null);
      setOrientFieldsError(null);
      setCalculatedFieldsEnabled(nextCalcEnabled);
      if (nextCalcEnabled) {
        setCalculatedFields(nextCalcFields);
      }
      setFilters(nextFilters);
      setOutputSettings(nextOutputSettings);
      setDynamicUdf(nextDynamicUdf);
      setDateFilter(nextDateFilter);
      setFormConfigId(nextFormConfigId);
      setStatus(config.status === "published" ? "published" : "draft");

      const resolvedId = config._id || config.id || reportId;
      if (resolvedId && config.reportName) {
        setCachedReportTitle(resolvedId, config.reportName);
      }

      setSavedSnapshot(
        JSON.stringify({
          reportName: nextReportName,
          description: nextDescription,
          accessRoles: nextAccessRoles,
          primarySourceKey: nextPrimarySourceKey,
          secondaryEnabled: nextSecondaryEnabled,
          secondarySourceKey: nextSecondarySourceKey,
          joinConfig: nextJoinConfig,
          dataScope: nextDataScope,
          selectedColumns: nextSelectedColumns,
          calculatedFieldsEnabled: nextCalcEnabled,
          calculatedFields: nextCalcFields,
          filters: nextFilters,
          outputSettings: nextOutputSettings,
          dynamicUdf: nextDynamicUdf,
          dateFilter: nextDateFilter,
          formConfigId: nextFormConfigId,
        }),
      );
    },
    [reportId],
  );

  // ─── Load initial data ────────────────────────────────────────────────────
  useEffect(() => {
    let mounted = true;

    async function loadData() {
      if (!projectId) return;
      try {
        setLoading(true);
        const [sources, desigs] = await Promise.all([
          reportConfigService.getDataSources(projectId),
          designationService.listByProject(projectId),
        ]);

        if (!mounted) return;
        setDataSources(sources);
        setDesignations(desigs);

        // If edit mode, load existing config
        if (reportId) {
          const config = await reportConfigService.getConfig(reportId);
          if (!mounted) return;
          populateForm(config);
        } else {
          setSavedSnapshot(
            JSON.stringify({
              reportName: "",
              description: "",
              accessRoles: [],
              primarySourceKey: "",
              secondaryEnabled: false,
              secondarySourceKey: "",
              joinConfig: null,
              dataScope: {},
              selectedColumns: [],
              calculatedFieldsEnabled: false,
              calculatedFields: [],
              filters: [],
              outputSettings: {
                fileFormat: "xls",
                exportBehaviour: "load-then-export",
              },
              dynamicUdf: {
                enabled: false,
                schemaKeyField: "default",
                valueField: "udfFields",
              },
              dateFilter: {},
              formConfigId: "",
            }),
          );
        }

        setLoading(false);
      } catch (err) {
        if (!mounted) return;
        setError(
          err instanceof Error ? err.message : "Failed to load report data",
        );
        setLoading(false);
      }
    }

    loadData();
    return () => {
      mounted = false;
    };
  }, [reportId, projectId, populateForm]);

  // ─── Load forms when the primary source is Form Builder ───────────────────
  const isFormBuilderSource = primarySourceKey === FORM_BUILDER_SOURCE_KEY;
  useEffect(() => {
    if (!isFormBuilderSource || !projectId) {
      return;
    }
    let mounted = true;
    reportConfigService
      .getFormBuilderForms(projectId)
      .then((forms) => {
        if (mounted) {
          setFormOptions(forms);
          setFormsLoadedProjectId(projectId);
        }
      })
      .catch(() => {
        if (mounted) {
          setFormOptions([]);
          setFormsLoadedProjectId(projectId);
        }
      });
    return () => {
      mounted = false;
    };
  }, [isFormBuilderSource, projectId]);

  const formsLoading =
    isFormBuilderSource && !!projectId && formsLoadedProjectId !== projectId;

  const visibleFormOptions = useMemo(
    () => (isFormBuilderSource ? formOptions : []),
    [isFormBuilderSource, formOptions],
  );

  const selectedFormSchemaKey = isFormBuilderSource
    ? visibleFormOptions.find((form) => form._id === formConfigId)?.udfSchemaKey || ""
    : "";

  // ─── Fetch fields when source changes ─────────────────────────────────────
  useEffect(() => {
    if (!primarySourceKey) {
      return;
    }
    let mounted = true;
    // A selected form scopes the field list to that form's questions.
    const options = selectedFormSchemaKey
      ? { schemaKey: selectedFormSchemaKey }
      : dynamicUdf.enabled
        ? {
            schemaKey: dynamicUdf.schemaKeyField,
            valueField: dynamicUdf.valueField,
          }
        : {};
    reportConfigService
      .getSourceFields(primarySourceKey, projectId || "", options)
      .then((fields) => {
        if (mounted) setPrimaryFields(fields);
      })
      .catch(() => {
        if (mounted) setPrimaryFields([]);
      });
    return () => {
      mounted = false;
    };
  }, [
    primarySourceKey,
    projectId,
    selectedFormSchemaKey,
    dynamicUdf.enabled,
    dynamicUdf.schemaKeyField,
    dynamicUdf.valueField,
  ]);

  useEffect(() => {
    if (!projectId || !orientLayout || !requiredOrientCatalogKey || orientCatalogKey === requiredOrientCatalogKey || loading) return;
    let mounted = true;
    reportConfigService.getOrientFieldCatalog(projectId, primarySourceKey, orientLayout, reportId)
      .then(catalog => {
        if (!mounted) return;
        if (!catalog) {
          setOrientFieldsError("The custom report field catalog is unavailable.");
          return;
        }
        setOrientFields(catalog.availableFields);
        const initialized = initializeOrientSelection(catalog, outputSettings);
        if (initialized) {
          setSelectedColumns(initialized.selectedColumns);
          setOutputSettings(current => ({ ...current, ...initialized.outputSettings }));
        }
        setOrientCatalogKey(requiredOrientCatalogKey);
        setOrientFieldsError(null);
      })
      .catch(err => {
        if (mounted) setOrientFieldsError(err instanceof Error ? err.message : "Unable to load custom report fields.");
      });
    return () => { mounted = false; };
  }, [projectId, primarySourceKey, orientLayout, requiredOrientCatalogKey, orientCatalogKey, outputSettings, reportId, loading]);

  useEffect(() => {
    if (!secondaryEnabled || !secondarySourceKey) {
      return;
    }
    let mounted = true;
    reportConfigService
      .getSourceFields(
        secondarySourceKey,
        projectId || "",
        dynamicUdf.enabled
          ? {
        schemaKey: dynamicUdf.schemaKeyField,
        valueField: dynamicUdf.valueField,
            }
          : {},
      )
      .then((fields) => {
        if (mounted) setSecondaryFields(fields);
      })
      .catch(() => {
        if (mounted) setSecondaryFields([]);
      });
    return () => {
      mounted = false;
    };
  }, [
    secondaryEnabled,
    secondarySourceKey,
    projectId,
    dynamicUdf.enabled,
    dynamicUdf.schemaKeyField,
    dynamicUdf.valueField,
  ]);

  const visiblePrimaryFields = useMemo(
    () => (primarySourceKey ? primaryFields : []),
    [primarySourceKey, primaryFields],
  );
  const visibleSecondaryFields = useMemo(
    () => (secondaryEnabled && secondarySourceKey ? secondaryFields : []),
    [secondaryEnabled, secondarySourceKey, secondaryFields],
  );

  // ─── Handle source change: clear orphaned fields ──────────────────────────
  const handlePrimarySourceChange = useCallback(
    (sourceKey: string, collectionName: string) => {
      setPrimarySourceKey(sourceKey);
      setPrimaryCollectionName(collectionName);
      setOrientCatalogKey(null);
      setOrientFieldsError(null);
      const nextLayout = isOrientProject(projectCode) ? sourceKeyToOrientExportType(sourceKey) : null;
      setOutputSettings(current => ({ ...current, orientLayout: nextLayout || undefined, orientColumnsInitialized: undefined, ...(nextLayout ? { fileFormat: "xls" as const } : {}) }));
      // Remove columns/filters belonging to old primary source
      setSelectedColumns((prev) =>
        prev.filter((c) => c.sourceKey !== primarySourceKey),
      );
      setFilters((prev) =>
        prev.filter((f) => f.sourceKey !== primarySourceKey),
      );
      setFormConfigId("");
    },
    [primarySourceKey, projectCode],
  );

  // ─── Handle form change: drop the previous form's question columns ────────
  const handleFormChange = useCallback(
    (nextFormConfigId: string) => {
      if (nextFormConfigId === formConfigId) return;
      setFormConfigId(nextFormConfigId);
      setSelectedColumns((prev) =>
        prev.filter((c) => !(c.sourceKey === FORM_BUILDER_SOURCE_KEY && isFormAnswerKey(c.fieldKey))),
      );
      setFilters((prev) =>
        prev.filter((f) => !(f.sourceKey === FORM_BUILDER_SOURCE_KEY && isFormAnswerKey(f.fieldKey))),
      );
    },
    [formConfigId],
  );

  const handleSecondaryToggle = useCallback(
    (enabled: boolean) => {
      setSecondaryEnabled(enabled);
      if (!enabled) {
        // Remove secondary-related data
        setSecondarySourceKey("");
        setSecondaryCollectionName("");
        setJoinConfig(null);
        setSelectedColumns((prev) =>
          prev.filter((c) => c.sourceKey !== secondarySourceKey),
        );
        setFilters((prev) =>
          prev.filter((f) => f.sourceKey !== secondarySourceKey),
        );
      }
    },
    [secondarySourceKey],
  );

  const handleSecondarySourceChange = useCallback(
    (sourceKey: string, collectionName: string) => {
      // Remove columns/filters from old secondary source
      setSelectedColumns((prev) =>
        prev.filter((c) => c.sourceKey !== secondarySourceKey),
      );
      setFilters((prev) =>
        prev.filter((f) => f.sourceKey !== secondarySourceKey),
      );
      setSecondarySourceKey(sourceKey);
      setSecondaryCollectionName(collectionName);
      setJoinConfig({ joinType: "left", primaryKeyField: "", secondaryKeyField: "" });
    },
    [secondarySourceKey],
  );

  // ─── Validation ───────────────────────────────────────────────────────────
  const validate = useCallback(
    (isDraft: boolean): boolean => {
      const newErrors: Record<string, string> = {};
      if (!orientFieldsReady) newErrors.selectedColumns = orientFieldsError || "Wait for the custom report fields to load.";


      if (!isDraft) {
        if (!reportName.trim()) {
          newErrors.reportName = "Report name is required.";
        }
        if (accessRoles.length === 0) {
          newErrors.accessRoles = "At least one role/designation is required.";
        }
        if (!primarySourceKey) {
          newErrors.primarySource = "Primary source is required.";
        }
        if (primarySourceKey === FORM_BUILDER_SOURCE_KEY && !formConfigId) {
          newErrors.formConfigId = "Select a form.";
        }
        if (selectedColumns.length === 0) {
          newErrors.selectedColumns = "At least one column must be selected.";
        }
        if (
          secondaryEnabled && !orientLayout &&
          (!joinConfig?.primaryKeyField || !joinConfig?.secondaryKeyField)
        ) {
          newErrors.joinKey = "Both join key fields are required.";
        }
      }

      setErrors(newErrors);
      return Object.keys(newErrors).length === 0;
    },
    [reportName, accessRoles, primarySourceKey, formConfigId, selectedColumns, secondaryEnabled, joinConfig, orientLayout, orientFieldsReady, orientFieldsError],
  );

  // ─── Build config payload ─────────────────────────────────────────────────
  const buildPayload = useCallback(
    (nextStatus: "draft" | "published"): CreateReportConfigInput => ({
      projectId: projectId || "",
      reportName: reportName.trim(),
      description: description.trim(),
      accessRoles,
      primarySource: {
        sourceKey: primarySourceKey,
        collectionName: primaryCollectionName,
      },
      secondarySource: secondaryEnabled
        ? { sourceKey: secondarySourceKey, collectionName: secondaryCollectionName }
        : null,
      joinConfig: secondaryEnabled ? joinConfig : null,
      dataScope,
      selectedColumns: selectedColumns.map((col, index) => ({
        fieldKey: col.fieldKey,
        sourceKey: col.sourceKey,
        headerName: col.headerName,
        order: index + 1,
        fieldType: col.fieldType,
        referenceDisplay: col.referenceDisplay,
        formatter: col.formatter,
      })),
      calculatedFields: calculatedFieldsEnabled ? calculatedFields : [],
      filters: filters.map((filter) => {
        const sourceField = USER_MASTER_FILTER_FIELD_ALIASES[filter.fieldKey];
        if (!sourceField || filter.sourceKey !== primarySourceKey) return filter;
        return {
          ...filter,
          fieldKey: primarySourceKey === "USER_MASTER"
            ? sourceField
            : `_reportUser.${sourceField}`,
        };
      }),
      outputSettings,
      dateFilter: dateFilter.fieldKey ? dateFilter : null,
      dynamicUdf,
      sourceFilter:
        primarySourceKey === FORM_BUILDER_SOURCE_KEY && formConfigId
          ? { formConfigId }
          : null,
      status: nextStatus,
    }),
    [
      projectId,
      reportName,
      description,
      accessRoles,
      primarySourceKey,
      primaryCollectionName,
      secondaryEnabled,
      secondarySourceKey,
      secondaryCollectionName,
      joinConfig,
      dataScope,
      selectedColumns,
      calculatedFieldsEnabled,
      calculatedFields,
      filters,
      outputSettings,
      dateFilter,
      dynamicUdf,
      formConfigId,
    ],
  );

  // ─── Save handlers ────────────────────────────────────────────────────────
  const handleSaveDraft = useCallback(async () => {
    if (!validate(true)) return;
    setIsSaving(true);
    try {
      const payload = buildPayload("draft");
      if (isEditMode && reportId) {
        const updated = await reportConfigService.updateConfig(
          reportId,
          payload,
        );
        setCachedReportTitle(
          reportId,
          updated.reportName || payload.reportName,
        );
      } else {
        await reportConfigService.createConfig(payload);
      }
      notifyReportsChanged();
      setSavedSnapshot(currentSnapshot);
      router.push(baseUrl);
    } catch (err) {
      setErrors({
        _save: err instanceof Error ? err.message : "Failed to save draft.",
      });
    } finally {
      setIsSaving(false);
    }
  }, [validate, buildPayload, isEditMode, reportId, router, baseUrl, currentSnapshot]);

  const handleSaveReport = useCallback(async () => {
    if (!validate(false)) return;
    setIsSaving(true);
    try {
      const payload = buildPayload("published");
      if (isEditMode && reportId) {
        const updated = await reportConfigService.updateConfig(
          reportId,
          payload,
        );
        setCachedReportTitle(
          reportId,
          updated.reportName || payload.reportName,
        );
      } else {
        await reportConfigService.createConfig(payload);
      }
      notifyReportsChanged();
      setSavedSnapshot(currentSnapshot);
      router.push(baseUrl);
    } catch (err) {
      setErrors({
        _save: err instanceof Error ? err.message : "Failed to save report.",
      });
    } finally {
      setIsSaving(false);
    }
  }, [validate, buildPayload, isEditMode, reportId, router, baseUrl, currentSnapshot]);

  const handleCancel = useCallback(() => {
    if (effectiveAutoSaveStatus === "unsaved") {
      if (!window.confirm("You have unsaved changes. Discard and go back?")) {
        return;
      }
    }
    router.push(baseUrl);
  }, [effectiveAutoSaveStatus, router, baseUrl]);

  const handlePreview = useCallback(async () => {
    if (!orientFieldsReady) {
      setErrors({ selectedColumns: orientFieldsError || "Wait for the custom report fields to load." });
      return;
    }
    if (selectedColumns.length === 0) {
      setErrors({ selectedColumns: "Select at least one column before previewing." });
      return;
    }

    setIsPreviewing(true);
    setErrors({});
    try {
      if (orientLayout) {
        const payload = buildPayload("draft");
        const result = await reportConfigService.previewDraft({ projectId: payload.projectId, config: payload });
        setPreviewData({ columns: result.columns || [], data: result.data || [] });
        setPreviewOpen(true);
        return;
      }
      let activeReportId = reportId;

      // Preview reads the saved config, so persist the columns currently on screen first.
      if (!activeReportId) {
        const payload = buildPayload("draft");
        const saved = await reportConfigService.createConfig(payload);
        activeReportId = saved._id;
        notifyReportsChanged();
      } else {
        await reportConfigService.updateConfig(
          activeReportId,
          buildPayload(status),
        );
        setSavedSnapshot(currentSnapshot);
        notifyReportsChanged();
      }

      if (!activeReportId) return;

      const result = await reportConfigService.previewReport({
        reportId: activeReportId,
      });

      setPreviewData({
        columns: result.columns || [],
        data: result.data || [],
      });
      setPreviewOpen(true);
    } catch (err) {
      setErrors({
        _save: 'Preview failed: ' + (err instanceof Error ? err.message : 'Unknown error'),
      });
    } finally {
      setIsPreviewing(false);
    }
  }, [selectedColumns, reportId, buildPayload, status, currentSnapshot, orientFieldsReady, orientFieldsError, orientLayout]);

  // ─── Render ───────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div
        className={
          reportsShell
            ? "flex min-h-[360px] items-center justify-center"
            : "pa-report-builder flex min-h-[420px] flex-1 items-center justify-center"
        }
      >
        <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#1e5fa8]" />
      </div>
    );
  }

  if (error) {
    return (
      <div
        className={
          reportsShell
            ? "flex min-h-[360px] items-center justify-center"
            : "pa-report-builder flex flex-1 items-center justify-center p-8"
        }
      >
        <div className="w-full max-w-xl rounded-xl border border-[#ffd5d3] bg-[#fff0ef] p-8 text-center">
        <p className="mb-4 text-sm font-medium text-[#e8382d]">{error}</p>
        <button
          type="button"
          onClick={() => router.push(baseUrl)}
          className="rounded-lg bg-[#1e5fa8] px-4 py-2 text-sm font-bold text-white hover:bg-[#174d88]"
        >
          Back to Reports
        </button>
        </div>
      </div>
    );
  }

  const pageTitle = isEditMode
    ? reportName
      ? reportName.length > 60
        ? `${reportName.slice(0, 60)}...`
        : reportName
      : "Edit Report"
    : "New Report";

  const headerActions = (
    <>
            <button
              type="button"
              onClick={handleSaveDraft}
              disabled={isSaving}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[#c8d8eb] bg-white px-3.5 py-2 text-xs font-bold text-[#3a5272] transition hover:bg-[#f7fafd] disabled:opacity-50"
            >
        <Bookmark className="h-3.5 w-3.5" />
              Save as Draft
            </button>
            <button
              type="button"
              onClick={handleSaveReport}
              disabled={isSaving}
        className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e5fa8] px-4 py-2 text-xs font-bold text-white shadow-[0_2px_8px_rgba(30,95,168,0.2)] transition hover:bg-[#174d88] disabled:opacity-50"
            >
        <Check className="h-3.5 w-3.5" />
              Save Report
            </button>
    </>
  );

  const builderSections = (
    <div className="mx-auto max-w-6xl space-y-4">
      {/* Save error */}
      {errors._save && (
            <div className="rounded-lg border border-[#ffd5d3] bg-[#fff0ef] px-4 py-3 text-sm font-medium text-[#e8382d]">
          {errors._save}
        </div>
      )}

        {/* Section 1: Report Details */}
          <SectionCard
            number={1}
            title="Report Details"
            subtitle="Name, description, and role access"
          >
          <SectionReportDetails
            reportName={reportName}
            description={description}
            accessRoles={accessRoles}
            designations={designations}
            onReportNameChange={setReportName}
            onDescriptionChange={setDescription}
            onAccessRolesChange={setAccessRoles}
            errors={errors}
          />
        </SectionCard>

        {/* Section 2: Base Dataset */}
          <SectionCard
            number={2}
            title="Base Dataset"
            subtitle="Select primary and secondary data sources"
          >
          {orientLayout && primarySourceKey === "ATTENDANCE" && (
            <label className="mb-4 block text-sm font-medium text-gray-700">
              Orient report layout
              <select className="ml-3 rounded-md border border-gray-300 px-3 py-2 text-sm" value={orientLayout}
                onChange={event => {
                  setOrientCatalogKey(null);
                  setOrientFieldsError(null);
                  setOutputSettings(current => ({ ...current, orientLayout: event.target.value, orientColumnsInitialized: undefined }));
                }}>
                <option value="attendance">Attendance Report</option>
                <option value="attendance-daily-status">Attendance 2 (Daily Status)</option>
              </select>
            </label>
          )}
          <SectionBaseDataset
            dataSources={dataSources}
            primarySourceKey={primarySourceKey}
            secondaryEnabled={secondaryEnabled}
            customLayout={!!orientLayout}
            secondarySourceKey={secondarySourceKey}
            joinConfig={joinConfig}
            dataScope={dataScope}
            dynamicUdf={dynamicUdf}
            dateFilter={dateFilter}
              primaryFields={visiblePrimaryFields}
              secondaryFields={visibleSecondaryFields}
            onPrimarySourceChange={handlePrimarySourceChange}
            onSecondaryToggle={handleSecondaryToggle}
            onSecondarySourceChange={handleSecondarySourceChange}
            onJoinConfigChange={setJoinConfig}
            onDataScopeChange={setDataScope}
            onDynamicUdfChange={setDynamicUdf}
            onDateFilterChange={setDateFilter}
              formOptions={visibleFormOptions}
            formsLoading={formsLoading}
            selectedFormConfigId={formConfigId}
            onFormChange={handleFormChange}
            errors={errors}
          />
        </SectionCard>

        {/* Section 3: Fields & Columns */}
          <SectionCard
            number={3}
            title="Fields & Columns"
            subtitle="Choose columns and configure calculated fields"
            badge={
              selectedColumns.length > 0
                ? `${selectedColumns.length} column${selectedColumns.length === 1 ? "" : "s"}`
                : undefined
            }
          >
          {orientLayout && !orientFieldsReady && <p className="mb-3 text-sm text-[#3a5272]">{orientFieldsError || "Loading custom report fields…"}</p>}
          {orientLayout && orientFieldsReady && selectedColumns.some(column => !orientFields.some(field => field.fieldKey === column.fieldKey)) && (
            <p className="mb-3 text-sm text-amber-700">Some saved fields are no longer available. Review their selection before publishing.</p>
          )}
          <SectionFieldsColumns
              primaryFields={orientLayout ? orientFields : visiblePrimaryFields}
            primarySourceKey={primarySourceKey}
              secondaryFields={orientLayout ? [] : visibleSecondaryFields}
            secondarySourceKey={secondarySourceKey}
            calculatedFields={!orientLayout && calculatedFieldsEnabled ? calculatedFields : []}
            selectedColumns={selectedColumns}
            onSelectionChange={setSelectedColumns}
            errors={errors}
          />
          {!orientLayout && <div className="mt-6 border-t border-[#eef3f9] pt-5">
            <h4 className="mb-3 text-sm font-bold text-[#0c1929]">Calculated Fields</h4>
            <SectionCalculatedFields
              enabled={calculatedFieldsEnabled}
              calculatedFields={calculatedFields}
              onToggle={(enabled) => {
                setCalculatedFieldsEnabled(enabled);
                if (!enabled) {
                  const fieldNames = new Set(calculatedFields.map((field) => field.fieldName));
                  setSelectedColumns((current) => current.filter((column) => !fieldNames.has(column.fieldKey)));
                }
              }}
              onFieldsChange={(nextFields) => {
                const existingFieldNames = new Set(
                  calculatedFields.map((field) => field.fieldName),
                );
                const nextFieldNames = new Set(
                  nextFields.map((field) => field.fieldName),
                );

                // Calculated fields are also stored in selectedColumns. Keep
                // that list in sync so deleted or renamed fields cannot be
                // saved and later reappear in the preview or export.
                setSelectedColumns((current) =>
                  current.filter(
                    (column) =>
                      !existingFieldNames.has(column.fieldKey) ||
                      nextFieldNames.has(column.fieldKey),
                  ),
                );
                setCalculatedFields(nextFields);
              }}
              availableFieldKeys={[
                ...visiblePrimaryFields.map((f) => ({
                  fieldKey: f.fieldKey,
                  displayName: f.displayName,
                  fieldType: f.fieldType,
                  sourceKey: primarySourceKey,
                })),
                ...visibleSecondaryFields.map((f) => ({
                  fieldKey: f.fieldKey,
                  displayName: f.displayName,
                  fieldType: f.fieldType,
                  sourceKey: secondarySourceKey,
                })),
              ]}
            />
          </div>}
        </SectionCard>

          {/* Section 4: Filters */}
          <SectionCard
            number={4}
            title="Filters"
            subtitle="Configure runtime filter controls"
            badge={
              filters.length > 0
                ? `${filters.length} filter${filters.length === 1 ? "" : "s"}`
                : undefined
            }
          >
          <SectionFilters
              primaryFields={visiblePrimaryFields}
            primarySourceKey={primarySourceKey}
              secondaryFields={visibleSecondaryFields}
            secondarySourceKey={secondarySourceKey}
            selectedFilters={filters}
            onFiltersChange={setFilters}
          />
        </SectionCard>

          {/* Section 5: Output Settings */}
          <SectionCard
            number={5}
            title="Output Settings"
            subtitle="File format and export behaviour"
          >
          <SectionOutputSettings
            outputSettings={outputSettings}
            onChange={settings => setOutputSettings(orientLayout ? { ...settings, fileFormat: "xls" } : settings)}
            excelOnly={!!orientLayout}
          />
        </SectionCard>

          {/* Section 6: Schedule & Share (Placeholder) */}
        <SectionPlaceholder
            sectionNumber={6}
          title="Schedule & Share"
          description="Automate report generation and share with team members on a schedule."
            variant="schedule"
        />

          {/* Section 7: AI Assist (Placeholder) */}
        <SectionPlaceholder
            sectionNumber={7}
          title="AI Assist"
          description="Get AI-powered suggestions for report configuration and data insights."
            variant="ai"
        />

          {/* Centered Canvas Preview Action */}
          <div className="flex justify-center pt-2 pb-2">
            <button
              type="button"
              onClick={handlePreview}
              disabled={isPreviewing}
              className="inline-flex items-center gap-2 rounded-xl border border-[#c8d8eb] bg-white px-5 py-2.5 text-xs font-bold text-[#0c1929] shadow-[0_2px_8px_rgba(30,95,168,0.08)] transition hover:border-[#1e5fa8] hover:text-[#1e5fa8] disabled:opacity-50"
            >
              {isPreviewing ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#1e5fa8]" />
              ) : (
                <Eye className="h-4 w-4 text-[#3a5272]" />
              )}
              {isPreviewing ? "Loading Preview..." : "Preview Report"}
            </button>
      </div>
        </div>
  );

  const bottomActionBar = (
      <BottomActionBar
      autoSaveStatus={effectiveAutoSaveStatus}
        onCancel={handleCancel}
        onPreview={handlePreview}
        onSaveDraft={handleSaveDraft}
        onSaveReport={handleSaveReport}
        isSaving={isSaving}
        isPreviewing={isPreviewing}
      />
  );

  const previewOverlay = previewOpen && previewData && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="flex-1 bg-black/30 backdrop-blur-[1px]"
            onClick={() => setPreviewOpen(false)}
          />
          <div className="flex w-[80vw] max-w-6xl flex-col overflow-hidden bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#dde6f0] px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-[#0c1929]">
                  Report Preview
                </h2>
                <p className="mt-0.5 text-xs text-[#3a5272]">
                  Showing up to 20 rows · {previewData.data.length} rows
                  returned
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close preview"
                className="rounded-lg border border-[#dde6f0] px-2.5 py-1.5 text-xs font-bold text-[#3a5272] hover:bg-[#f7fafd]"
              >
                ✕
              </button>
            </div>
            <div className="flex-1 overflow-auto p-6">
              {previewData.data.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#3a5272]">
                  No data available for preview. Check your data source and
                  filters.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-[#dde6f0]">
                  <table className="min-w-full divide-y divide-gray-200 text-sm">
                    <thead className="bg-[#f7fafd]">
                      <tr>
                        {previewData.columns.map((col) => (
                          <th
                            key={col.key}
                            className="whitespace-nowrap px-3 py-2 text-left text-xs font-bold uppercase text-[#3a5272]"
                          >
                            {col.key}
                            {col.type === "NUM" && (
                              <span className="ml-1 font-normal normal-case text-teal-500">
                                #
                              </span>
                            )}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#dde6f0] bg-white">
                      {previewData.data.map((row, i) => (
                        <tr key={i} className="hover:bg-[#f7fafd]">
                          {previewData.columns.map((col) => {
                            const val = row[col.key];
                            let display: string;
                            if (
                              val === null ||
                              val === undefined ||
                              val === ""
                            ) {
                              display = "-";
                            } else if (["DATE", "DATETIME", "TIME"].includes(col.type.toUpperCase())) {
                              display = formatReportDate(val, col.type.toLowerCase() as "date" | "datetime" | "time");
                            } else if (
                              typeof val === "object" &&
                              val !== null
                            ) {
                              const obj = val as Record<string, unknown>;
                              if (typeof obj.full_iso === "string")
                                display = formatReportDate(obj);
                              else if (typeof obj.datejs === "string")
                                display = formatReportDate(obj);
                              else display = JSON.stringify(val).slice(0, 50);
                            } else if (
                              typeof val === "number" &&
                              col.type === "NUM"
                            ) {
                              display = (
                                Math.round(val * 100) / 100
                              ).toString();
                            } else {
                              display = String(val);
                            }
                            return (
                              <td
                                key={col.key}
                                className="max-w-[200px] truncate whitespace-nowrap px-3 py-2 text-[#3a5272]"
                              >
                                {display || "-"}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
  );

  if (reportsShell) {
    return (
      <>
        {reportsShell.headerActionsEl
          ? createPortal(headerActions, reportsShell.headerActionsEl)
          : null}
        {builderSections}
        {reportsShell.footerEl
          ? createPortal(bottomActionBar, reportsShell.footerEl)
          : null}
        {previewOverlay}
      </>
    );
  }

  return (
    <div className="pa-report-builder flex min-h-0 flex-1 flex-col overflow-hidden">
      <ReportsHeader
        baseUrl={baseUrl}
        eyebrow="Report Builder"
        title={pageTitle}
        statusBadge={isEditMode ? status : null}
        backHref={baseUrl}
        activeTab={isEditMode ? "edit" : "new"}
        activeReportLabel={isEditMode ? pageTitle : undefined}
        counts={navCounts}
        defaultActions={headerActions}
      />

      <div
        className="min-h-0 flex-1 overflow-y-auto px-6 py-6"
        style={{
          backgroundColor: "#f4f7fb",
          backgroundImage:
            "linear-gradient(to right, rgba(200, 216, 235, 0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(200, 216, 235, 0.28) 1px, transparent 1px)",
          backgroundSize: "24px 24px",
        }}
      >
        {builderSections}
      </div>

      {bottomActionBar}
      {previewOverlay}
    </div>
  );
}
