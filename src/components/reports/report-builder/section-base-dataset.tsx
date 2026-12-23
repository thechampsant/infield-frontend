"use client";

import { useCallback, useEffect, useState } from "react";
import type {
  ReportDataSource,
  ReportFieldMetadata,
  ReportJoinConfig,
  ReportDataScope,
  ReportDynamicUdfConfig,
  ReportDateFilterConfig,
  ReportFormBuilderForm,
} from "@/lib/api/report-config-service";
import { LinkCheckNote, type LinkCheckState } from "./link-check-note";
import { builtInDetails, joinTypeNote, knownLinkLabel, linkFieldOptions, suggestLink } from "@/lib/reports/source-links";

const FORM_BUILDER_SOURCE_KEY = "FORM_BUILDER";

interface SectionBaseDatasetProps {
  dataSources: ReportDataSource[];
  primarySourceKey: string;
  secondaryEnabled: boolean;
  customLayout?: boolean;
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
  /** Whether the two sources link on the chosen fields. */
  linkCheck?: LinkCheckState;
}

export function SectionBaseDataset({
  dataSources,
  primarySourceKey,
  secondaryEnabled,
  customLayout = false,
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
  linkCheck = { status: "idle" },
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

  const handleJoinTypeChange = useCallback(
    (e: React.ChangeEvent<HTMLSelectElement>) => {
      onJoinConfigChange({
        joinType: e.target.value as ReportJoinConfig["joinType"],
        primaryKeyField: joinConfig?.primaryKeyField || "",
        secondaryKeyField: joinConfig?.secondaryKeyField || "",
      });
    },
    [joinConfig, onJoinConfigChange],
  );

  // A new second source starts with empty link fields: fill them in when the pair
  // has a known link. Saved reports always have both fields, so they are never changed.
  useEffect(() => {
    if (!secondaryEnabled || !secondarySourceKey) return;
    if (joinConfig?.primaryKeyField || joinConfig?.secondaryKeyField) return;
    if (primaryFields.length === 0 || secondaryFields.length === 0) return;
    const suggestion = suggestLink(primarySourceKey, secondarySourceKey, primaryFields, secondaryFields);
    if (suggestion) {
      onJoinConfigChange({
        joinType: joinConfig?.joinType || suggestion.joinType,
        primaryKeyField: suggestion.primaryKeyField,
        secondaryKeyField: suggestion.secondaryKeyField,
      });
    }
  }, [secondaryEnabled, primarySourceKey, secondarySourceKey, joinConfig, primaryFields, secondaryFields, onJoinConfigChange]);

  const linkLabel = knownLinkLabel(secondarySourceKey, joinConfig);
  // "Change link" opens the fields for the second source it was clicked on.
  const [editingLinkFor, setEditingLinkFor] = useState("");
  const showLinkFields = !linkLabel || editingLinkFor === secondarySourceKey;
  const sourceName = (key: string) => dataSources.find((ds) => ds.sourceKey === key)?.displayName || key;
  const savedJoinNote = joinTypeNote(joinConfig?.joinType, sourceName(primarySourceKey));
  const details = builtInDetails(primaryFields);
  const detailsText =
    details.employee && details.store
      ? "Employee details (name, ID, designation and your project's employee fields) and store details are already included."
      : details.employee
        ? "Employee details (name, ID, designation and your project's employee fields) are already included."
        : details.store
          ? "Store details are already included."
          : null;
  const primaryLinkOptions = linkFieldOptions(primaryFields, joinConfig?.primaryKeyField);
  const secondaryLinkOptions = linkFieldOptions(secondaryFields, joinConfig?.secondaryKeyField);

  return (
    <div className="space-y-5" style={{ colorScheme: "light" }}>
      {/* Primary source and secondary source toggle */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Report on <span className="text-red-500">*</span>
        </label>
        <select
          value={primarySourceKey}
          onChange={handlePrimaryChange}
          className={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 ${
            errors.primarySource ? "border-red-500" : "border-gray-300"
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
          <p className="text-xs text-red-500 mt-1">{errors.primarySource}</p>
        )}
      </div>

      {customLayout ? (
        <p className="rounded-md bg-[#f7fafd] px-3 py-2 text-xs leading-5 text-[#3a5272] md:mt-4">This layout uses built-in custom report data relationships.</p>
      ) : <label className="flex h-10 cursor-pointer items-center justify-between rounded-md border border-blue-100 bg-blue-50 px-3 md:mt-5">
        <span>
          <span className="block text-xs font-semibold text-gray-900">Enable Secondary Source Base</span>
          <span className="block text-[11px] text-gray-500">Join another dataset with the primary source</span>
        </span>
        <input
          type="checkbox"
          checked={secondaryEnabled}
          onChange={(e) => onSecondaryToggle(e.target.checked)}
          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
        />
      </label>}
      </div>

      {/* Form (FORM_BUILDER only): locks the report to one form's submissions and fields */}
      {isFormBuilderSource && (
        <div className="md:w-1/2">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Form <span className="text-red-500">*</span>
          </label>
          <select
            value={selectedFormConfigId}
            onChange={(e) => onFormChange?.(e.target.value)}
            disabled={formsLoading}
            className={`w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 ${
              errors.formConfigId ? "border-red-500" : "border-gray-300"
            }`}
          >
            <option value="">{formsLoading ? "Loading forms..." : "Select a form..."}</option>
            {formOptions.map((form) => (
              <option key={form._id} value={form._id}>
                {form.name}
              </option>
            ))}
          </select>
          {errors.formConfigId && (
            <p className="text-xs text-red-500 mt-1">{errors.formConfigId}</p>
          )}
        </div>
      )}

      {/* Details that come with the main source, so most reports need no second source */}
      {primarySourceKey && detailsText && (
        <p className="rounded-md bg-[#f7fafd] px-3 py-2 text-xs leading-5 text-[#3a5272]">
          {detailsText} Pick them in Fields &amp; Columns.
        </p>
      )}

      {/* Second source: hidden until asked for */}
      {secondaryEnabled && !customLayout && (
        <div className="space-y-4 border-t border-gray-100 pt-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Also show data from</label>
            <select
              value={secondarySourceKey}
              onChange={handleSecondaryChange}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">Select a source...</option>
              {secondaryOptions.map((ds) => (
                <option key={ds.sourceKey} value={ds.sourceKey}>
                  {ds.displayName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Join type</label>
            <select
              value={joinConfig?.joinType || "left"}
              onChange={handleJoinTypeChange}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="left">Left join</option>
              <option value="right">Right join</option>
              <option value="inner">Inner join</option>
            </select>
          </div>
          </div>

          {secondarySourceKey && !showLinkFields && (
            <div className="flex items-center justify-between text-sm text-gray-700">
              <span>{linkLabel}</span>
              <button
                type="button"
                onClick={() => setEditingLinkFor(secondarySourceKey)}
                className="text-xs text-[#3a5272] hover:underline"
              >
                Change link
              </button>
            </div>
          )}

          {secondarySourceKey && showLinkFields && (
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">Match rows where</label>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                <select
                  aria-label={`${sourceName(primarySourceKey)} field to match`}
                  value={joinConfig?.primaryKeyField || ""}
                  onChange={handlePrimaryKeyChange}
                  className={`w-full rounded-md border px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                    errors.joinKey ? "border-red-500" : "border-gray-300"
                  }`}
                >
                  <option value="">{sourceName(primarySourceKey)} field...</option>
                  {primaryLinkOptions.map((f) => (
                    <option key={f.fieldKey} value={f.fieldKey}>
                      {sourceName(primarySourceKey)}: {f.displayName || f.fieldKey}
                    </option>
                  ))}
                </select>
                <span className="text-xs text-[#3a5272]">equals</span>
                <select
                  aria-label={`${sourceName(secondarySourceKey)} field to match`}
                  value={joinConfig?.secondaryKeyField || ""}
                  onChange={handleSecondaryKeyChange}
                  className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="">{sourceName(secondarySourceKey)} field...</option>
                  {secondaryLinkOptions.map((f) => (
                    <option key={f.fieldKey} value={f.fieldKey}>
                      {sourceName(secondarySourceKey)}: {f.displayName || f.fieldKey}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
          {errors.joinKey && <p className="text-xs text-red-500">{errors.joinKey}</p>}
          <LinkCheckNote state={linkCheck} />
          {secondarySourceKey && (
            <p className="text-xs text-[#7a95b5]">
              {savedJoinNote ??
                `Every ${sourceName(primarySourceKey)} row is kept; ${sourceName(secondarySourceKey)} columns stay empty where nothing matches.`}
            </p>
          )}
          <button
            type="button"
            onClick={() => onSecondaryToggle(false)}
            className="text-xs text-[#3a5272] hover:underline"
          >
            Remove second source
          </button>
        </div>
      )}

      {/* Dynamic UDF Source (FORM_BUILDER uses the Form selector instead) */}
      {!isFormBuilderSource && !customLayout && (
      <div className="border-t border-gray-100 pt-4">
        <label className="flex items-center gap-3 cursor-pointer">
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
            className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          <span className="text-sm font-medium text-gray-700">
            Configure Dynamic Form Fields
          </span>
        </label>

        {dynamicUdf.enabled && (
          <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
            <label className="text-sm font-medium text-gray-700">
              Schema Key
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
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </label>
            <label className="text-sm font-medium text-gray-700">
              Submitted Values Path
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
                className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </label>
          </div>
        )}
      </div>
      )}

      {/* Date Filter Field */}
      {primarySourceKey !== "HAVELLS_LEAVE_BALANCE" && primarySourceKey !== "HAVELLS_REGULARIZATION_SUMMARY" && <div className="border-t border-gray-100 pt-4">
        <div className="w-full md:w-1/2">
          <label className="mb-1 block text-sm font-medium text-gray-700">
            Date Range Filter Field
          </label>
          <select
            value={dateFilter.fieldKey || ""}
            onChange={(e) => {
              const field = primaryFields.find((item) => item.fieldKey === e.target.value);
              onDateFilterChange(
                field
                  ? {
                      fieldKey: field.fieldKey,
                      sourceKey: primarySourceKey,
                      valueType: field.valueKind === "dateTimeObject" ? "istDateInfo" : undefined,
                      timezone: field.formatter?.timezone || "Asia/Kolkata",
                    }
                  : {},
              );
            }}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
          >
            <option value="">Use source default date</option>
            {dateFields.map((field) => (
              <option key={field.fieldKey} value={field.fieldKey}>
                {field.displayName}
              </option>
            ))}
          </select>
        </div>
      </div>}

      {/* Data Scope */}
      <div className="border-t border-gray-100 pt-4">
        <h4 className="text-sm font-medium text-gray-700 mb-3">Data Scope</h4>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            { key: "activeUsers", label: "Active Users" },
            { key: "inactiveUsers", label: "Inactive Users" },
            { key: "activeStores", label: "Active Stores" },
            { key: "inactiveStores", label: "Inactive Stores" },
          ].map((scope) => (
            <label key={scope.key} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={
                  Array.isArray(
                    dataScope[scope.key as keyof ReportDataScope],
                  ) &&
                  (dataScope[scope.key as keyof ReportDataScope] as string[])
                    .length >= 0
                    ? true
                    : false
                }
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
                className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">{scope.label}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
