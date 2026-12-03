"use client";

import { useCallback } from "react";
import type {
  ReportDataSource,
  ReportFieldMetadata,
  ReportJoinConfig,
  ReportDataScope,
  ReportDynamicUdfConfig,
  ReportDateFilterConfig,
  ReportFormBuilderForm,
} from "@/lib/api/report-config-service";

const FORM_BUILDER_SOURCE_KEY = "FORM_BUILDER";

interface SectionBaseDatasetProps {
  dataSources: ReportDataSource[];
  primarySourceKey: string;
  secondaryEnabled: boolean;
  secondarySourceKey: string;
  joinConfig: ReportJoinConfig | null;
  dataScope: ReportDataScope;
  dynamicUdf: ReportDynamicUdfConfig;
  dateFilter: ReportDateFilterConfig;
  primaryFields: ReportFieldMetadata[];
  secondaryFields: ReportFieldMetadata[];
  onPrimarySourceChange: (sourceKey: string, collectionName: string) => void;
  onSecondaryToggle: (enabled: boolean) => void;
  onSecondarySourceChange: (sourceKey: string, collectionName: string) => void;
  onJoinConfigChange: (config: ReportJoinConfig | null) => void;
  onDataScopeChange: (scope: ReportDataScope) => void;
  onDynamicUdfChange: (config: ReportDynamicUdfConfig) => void;
  onDateFilterChange: (config: ReportDateFilterConfig) => void;
  formOptions?: ReportFormBuilderForm[];
  formsLoading?: boolean;
  selectedFormConfigId?: string;
  onFormChange?: (formConfigId: string) => void;
  errors?: Record<string, string>;
}

const inputClass =
  "h-10 w-full rounded-lg border border-[#c8d8eb] bg-white px-3 text-sm text-[#0c1929] transition focus:border-[#1e5fa8] focus:outline-none focus:ring-2 focus:ring-[#ddeeff]";

export function SectionBaseDataset({
  dataSources,
  primarySourceKey,
  secondaryEnabled,
  secondarySourceKey,
  joinConfig,
  dataScope,
  dynamicUdf,
  dateFilter,
  primaryFields,
  secondaryFields,
  onPrimarySourceChange,
  onSecondaryToggle,
  onSecondarySourceChange,
  onJoinConfigChange,
  onDataScopeChange,
  onDynamicUdfChange,
  onDateFilterChange,
  formOptions = [],
  formsLoading = false,
  selectedFormConfigId = "",
  onFormChange,
  errors = {},
}: SectionBaseDatasetProps) {
  const isFormBuilderSource = primarySourceKey === FORM_BUILDER_SOURCE_KEY;
  const secondaryOptions = dataSources.filter(
    (ds) => ds.sourceKey !== primarySourceKey,
  );
  const dateFields = primaryFields.filter((field) => {
    const formatterType = field.formatter?.type;
    return field.fieldType === "DATE" || formatterType === "date" || formatterType === "datetime" || formatterType === "time" || field.valueKind === "dateTimeObject";
  });

  const handlePrimaryChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const source = dataSources.find((ds) => ds.sourceKey === e.target.value);
      if (source) {
        onPrimarySourceChange(source.sourceKey, source.collectionName);
      }
    },
    [dataSources, onPrimarySourceChange],
  );

  const handleSecondaryChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      const source = dataSources.find((ds) => ds.sourceKey === e.target.value);
      if (source) {
        onSecondarySourceChange(source.sourceKey, source.collectionName);
      }
    },
    [dataSources, onSecondarySourceChange],
  );

  const handleJoinTypeChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      onJoinConfigChange({
        joinType: e.target.value as "left" | "right" | "inner",
        primaryKeyField: joinConfig?.primaryKeyField || "",
        secondaryKeyField: joinConfig?.secondaryKeyField || "",
      });
    },
    [joinConfig, onJoinConfigChange],
  );

  const handlePrimaryKeyChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      onJoinConfigChange({
        joinType: joinConfig?.joinType || "left",
        primaryKeyField: e.target.value,
        secondaryKeyField: joinConfig?.secondaryKeyField || "",
      });
    },
    [joinConfig, onJoinConfigChange],
  );

  const handleSecondaryKeyChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      onJoinConfigChange({
        joinType: joinConfig?.joinType || "left",
        primaryKeyField: joinConfig?.primaryKeyField || "",
        secondaryKeyField: e.target.value,
      });
    },
    [joinConfig, onJoinConfigChange],
  );

  return (
    <div className="space-y-5">
      {/* Row 1: Primary Source + Secondary Toggle */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-end">
      <div>
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
            Primary Source Base <span className="text-[#e8382d]">*</span>
        </label>
        <select
          value={primarySourceKey}
          onChange={handlePrimaryChange}
            className={`h-10 w-full rounded-lg border px-3 text-sm text-[#0c1929] transition focus:outline-none focus:ring-2 focus:ring-[#ddeeff] ${
              errors.primarySource
                ? "border-[#e8382d] bg-[#fff9f9]"
                : "border-[#c8d8eb] bg-white focus:border-[#1e5fa8]"
          }`}
        >
          <option value="">Select a data source...</option>
          {dataSources.map((ds) => (
            <option key={ds.sourceKey} value={ds.sourceKey}>
              {ds.displayName}
            </option>
          ))}
        </select>
        {errors.primarySource && (
            <p className="mt-1 text-xs font-medium text-[#e8382d]">
              {errors.primarySource}
            </p>
          )}
        </div>

        <div className="flex h-10 items-center justify-between rounded-lg border border-[#dde6f0] bg-[#f8fafd] px-3.5">
          <div className="min-w-0 pr-3">
            <div className="text-xs font-bold text-[#0c1929]">
              Enable Secondary Source Base
            </div>
            <div className="truncate text-[11px] text-[#7a95b5]">
              Join another dataset with the primary source
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={secondaryEnabled}
            aria-label="Enable Secondary Source Base"
            onClick={() => onSecondaryToggle(!secondaryEnabled)}
            className={`relative inline-flex h-5 w-9 flex-shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              secondaryEnabled ? "bg-[#1e5fa8]" : "bg-[#cbd5e1]"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${
                secondaryEnabled ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Form (FORM_BUILDER only): locks the report to one form's submissions and fields */}
      {isFormBuilderSource && (
        <div className="md:w-1/2 md:pr-2">
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
            Form <span className="text-[#e8382d]">*</span>
          </label>
          <select
            value={selectedFormConfigId}
            onChange={(e) => onFormChange?.(e.target.value)}
            disabled={formsLoading}
            className={`h-10 w-full rounded-lg border px-3 text-sm text-[#0c1929] transition focus:outline-none focus:ring-2 focus:ring-[#ddeeff] ${
              errors.formConfigId
                ? "border-[#e8382d] bg-[#fff9f9]"
                : "border-[#c8d8eb] bg-white focus:border-[#1e5fa8]"
            }`}
          >
            <option value="">
              {formsLoading ? "Loading forms..." : "Select a form..."}
            </option>
            {formOptions.map((form) => (
              <option key={form._id} value={form._id}>
                {form.name}
              </option>
            ))}
          </select>
          {errors.formConfigId && (
            <p className="mt-1 text-xs font-medium text-[#e8382d]">
              {errors.formConfigId}
            </p>
          )}
        </div>
      )}

      {/* Secondary Source Configuration */}
      {secondaryEnabled && (
        <div className="space-y-4 rounded-lg border border-[#dde6f0] bg-[#f8fafd] p-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
              Secondary Source Base
            </label>
            <select
              value={secondarySourceKey}
              onChange={handleSecondaryChange}
                className={inputClass}
            >
              <option value="">Select secondary source...</option>
              {secondaryOptions.map((ds) => (
                <option key={ds.sourceKey} value={ds.sourceKey}>
                  {ds.displayName}
                </option>
              ))}
            </select>
          </div>

          <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
              Join Type
            </label>
            <select
              value={joinConfig?.joinType || "left"}
              onChange={handleJoinTypeChange}
                className={inputClass}
            >
              <option value="left">Left Join</option>
              <option value="right">Right Join</option>
              <option value="inner">Inner Join</option>
            </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
                Primary Key Field
              </label>
              <select
                value={joinConfig?.primaryKeyField || ""}
                onChange={handlePrimaryKeyChange}
                className={`h-10 w-full rounded-lg border px-3 text-sm text-[#0c1929] transition focus:outline-none focus:ring-2 focus:ring-[#ddeeff] ${
                  errors.joinKey
                    ? "border-[#e8382d] bg-[#fff9f9]"
                    : "border-[#c8d8eb] bg-white focus:border-[#1e5fa8]"
                }`}
              >
                <option value="">Select field...</option>
                {primaryFields.map((f) => (
                  <option key={f.fieldKey} value={f.fieldKey}>
                    {f.displayName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
                Secondary Key Field
              </label>
              <select
                value={joinConfig?.secondaryKeyField || ""}
                onChange={handleSecondaryKeyChange}
                className={`h-10 w-full rounded-lg border px-3 text-sm text-[#0c1929] transition focus:outline-none focus:ring-2 focus:ring-[#ddeeff] ${
                  errors.joinKey
                    ? "border-[#e8382d] bg-[#fff9f9]"
                    : "border-[#c8d8eb] bg-white focus:border-[#1e5fa8]"
                }`}
              >
                <option value="">Select field...</option>
                {secondaryFields.map((f) => (
                  <option key={f.fieldKey} value={f.fieldKey}>
                    {f.displayName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {errors.joinKey && (
            <p className="text-xs font-medium text-[#e8382d]">{errors.joinKey}</p>
          )}
        </div>
      )}

      {/* Date Filter Field + Dynamic UDF Toggle */}
      <div className="grid grid-cols-1 gap-4 border-t border-[#eef3f9] pt-4 md:grid-cols-2 md:items-end">
        <div>
          <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
            Date Range Filter Field
          </label>
          <select
            value={dateFilter.fieldKey || ""}
            onChange={(e) => {
              const field = primaryFields.find(
                (item) => item.fieldKey === e.target.value,
              );
              onDateFilterChange(
                field
                  ? {
                      fieldKey: field.fieldKey,
                      sourceKey: primarySourceKey,
                      valueType:
                        field.valueKind === "dateTimeObject"
                          ? "istDateInfo"
                          : undefined,
                      timezone: field.formatter?.timezone || "Asia/Kolkata",
                    }
                  : {},
              );
            }}
            className={inputClass}
          >
            <option value="">Use source default date</option>
            {dateFields.map((field) => (
              <option key={field.fieldKey} value={field.fieldKey}>
                {field.displayName}
              </option>
            ))}
          </select>
        </div>

      {!isFormBuilderSource && (
          <label className="flex h-10 cursor-pointer items-center justify-between rounded-lg border border-[#dde6f0] bg-[#f8fafd] px-3.5 transition hover:border-[#c8d8eb]">
            <span className="text-xs font-semibold text-[#3a5272]">
              Configure Dynamic Form Fields
            </span>
          <input
            type="checkbox"
            checked={!!dynamicUdf.enabled}
            onChange={(e) =>
              onDynamicUdfChange({
                ...dynamicUdf,
                enabled: e.target.checked,
                schemaKeyField: dynamicUdf.schemaKeyField || "default",
                valueField: dynamicUdf.valueField || "udfFields",
              })
            }
              className="h-4 w-4 rounded border-[#c8d8eb] text-[#1e5fa8] focus:ring-[#1e5fa8]"
          />
        </label>
        )}
      </div>

      {/* Dynamic UDF Inputs */}
      {!isFormBuilderSource && dynamicUdf.enabled && (
        <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#dde6f0] bg-[#f8fafd] p-4 md:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
              Schema Key
            </span>
              <input
                type="text"
                value={dynamicUdf.schemaKeyField || ""}
                onChange={(e) =>
                  onDynamicUdfChange({
                    ...dynamicUdf,
                    schemaKeyField: e.target.value,
                  })
                }
                placeholder="default or configured form schema key"
              className={inputClass}
              />
            </label>
          <label className="block">
            <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
              Submitted Values Path
            </span>
              <input
                type="text"
                value={dynamicUdf.valueField || ""}
                onChange={(e) =>
                  onDynamicUdfChange({
                    ...dynamicUdf,
                    valueField: e.target.value,
                  })
                }
                placeholder="udfFields"
              className={inputClass}
              />
            </label>
          </div>
        )}

      {/* Data Scope */}
      <div className="border-t border-[#eef3f9] pt-4">
        <div className="mb-2.5 flex items-baseline justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-[#0c1929]">Data Scope</h4>
            <p className="text-[11px] text-[#7a95b5]">
              Filter dataset by user &amp; store status
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          {[
            { key: "activeUsers", label: "Active Users" },
            { key: "inactiveUsers", label: "Inactive Users" },
            { key: "activeStores", label: "Active Stores" },
            { key: "inactiveStores", label: "Inactive Stores" },
          ].map((scope) => {
            const checked =
                  Array.isArray(
                    dataScope[scope.key as keyof ReportDataScope],
                  ) &&
                  (dataScope[scope.key as keyof ReportDataScope] as string[])
                .length >= 0;

            return (
              <label
                key={scope.key}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs transition ${
                  checked
                    ? "border-[#1e5fa8] bg-[#f0f6ff] font-bold text-[#0c1929]"
                    : "border-[#dde6f0] bg-white font-medium text-[#3a5272] hover:border-[#c8d8eb] hover:bg-[#f8fafd]"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                onChange={(e) => {
                  const next = { ...dataScope };
                  if (e.target.checked) {
                    (next as Record<string, string[]>)[scope.key] = [];
                  } else {
                    delete (next as Record<string, string[] | undefined>)[
                      scope.key
                    ];
                  }
                  onDataScopeChange(next);
                }}
                  className="h-4 w-4 rounded border-[#c8d8eb] text-[#1e5fa8] focus:ring-[#1e5fa8]"
              />
                <span>{scope.label}</span>
            </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
