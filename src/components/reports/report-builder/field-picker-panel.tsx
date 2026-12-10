"use client";

import { useCallback, useMemo, useState } from "react";
import { GripVertical, Search, X } from "lucide-react";
import type { ReportFieldMetadata } from "@/lib/api/report-config-service";
import { groupFieldsByPage, isRawVisitField } from "@/lib/reports/field-page-groups";
import type {
  ReportReferenceDisplayConfig,
  ReportValueFormatterConfig,
} from "@/lib/api/report-config-service";

// ─── Field type badge color mapping ─────────────────────────────────────────

const TYPE_BADGE_STYLES: Record<string, string> = {
  TXT: "bg-blue-100 text-blue-700",
  NUM: "bg-teal-100 text-teal-700",
  DATE: "bg-purple-100 text-purple-700",
  BOOL: "bg-amber-100 text-amber-700",
  IMAGE: "bg-pink-100 text-pink-700",
  LOCATION: "bg-green-100 text-green-700",
};

function FieldTypeBadge({ type }: { type: string }) {
  const style = TYPE_BADGE_STYLES[type] || "bg-gray-100 text-gray-700";
  return (
    <span className={`px-2 py-0.5 text-xs font-medium rounded-full ${style}`}>
      {type}
    </span>
  );
}

function isTechnicalColumnField(field: ReportFieldMetadata): boolean {
  if (field.fieldKey === "_id") return true;
  if (/(^|\.)(projectId|userId|designationId|attendanceConfigId|createdBy|updatedBy)$/i.test(field.fieldKey)) {
    return true;
  }
  if (
    [
      "attendanceDate",
      "checkIn",
      "checkOut",
      "actualCheckOut",
      "effectiveCheckOut",
      "insertedAt",
      "updatedAtInfo",
    ].includes(field.fieldKey)
  ) {
    return true;
  }
  return false;
}

// ─── Selected item type ─────────────────────────────────────────────────────

export interface SelectedField {
  fieldKey: string;
  sourceKey: string;
  headerName: string;
  fieldType: string;
  displayName: string;
  referenceDisplay?: ReportReferenceDisplayConfig;
  formatter?: ReportValueFormatterConfig;
}

// ─── Props ──────────────────────────────────────────────────────────────────

interface FieldPickerPanelProps {
  /** Available fields grouped by source */
  availableFields: ReportFieldMetadata[];
  /** Source key label for these available fields */
  sourceKey: string;
  /** Secondary available fields (if secondary source enabled) */
  secondaryFields?: ReportFieldMetadata[];
  /** Secondary source key label */
  secondarySourceKey?: string;
  /** Currently selected fields */
  selectedFields: SelectedField[];
  /** Called when selection changes */
  onSelectionChange: (fields: SelectedField[]) => void;
  /** Left panel title */
  availableTitle?: string;
  /** Right panel title */
  selectedTitle?: string;
  /** Max items allowed in selection */
  maxItems?: number;
  /** Whether to show editable header names */
  showEditableHeaders?: boolean;
  /** Whether to show drag reorder handle */
  showDragHandles?: boolean;
}

export function FieldPickerPanel({
  availableFields,
  sourceKey,
  secondaryFields = [],
  secondarySourceKey,
  selectedFields,
  onSelectionChange,
  availableTitle = "Available Fields",
  selectedTitle = "Selected Fields",
  maxItems,
  showEditableHeaders = false,
  showDragHandles = true,
}: FieldPickerPanelProps) {
  const [search, setSearch] = useState("");
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Combine primary + secondary fields
  const allAvailable = useMemo(() => {
    const primary = availableFields
      .filter((field) => !isTechnicalColumnField(field))
      .map((f) => ({ ...f, sourceKey }));
    const secondary = secondaryFields.map((f) => ({
      ...f,
      sourceKey: secondarySourceKey || "",
    })).filter((field) => !isTechnicalColumnField(field));
    return [...primary, ...secondary].filter(
      (field) => !isRawVisitField(field.fieldKey, field.sourceKey),
    );
  }, [availableFields, sourceKey, secondaryFields, secondarySourceKey]);

  // Filter by search
  const filteredAvailable = useMemo(() => {
    if (!search.trim()) return allAvailable;
    const term = search.toLowerCase();
    return allAvailable.filter(
      (f) =>
        f.displayName.toLowerCase().includes(term) ||
        f.fieldKey.toLowerCase().includes(term) ||
        !!f.pageName?.toLowerCase().includes(term),
    );
  }, [allAvailable, search]);

  const availableGroups = useMemo(() => groupFieldsByPage(filteredAvailable), [filteredAvailable]);

  // Page a selected column comes from, shown instead of the source when known.
  const pageNameByField = useMemo(
    () =>
      new Map(
        allAvailable
          .filter((field) => field.pageName)
          .map((field) => [`${field.sourceKey}-${field.fieldKey}`, field.pageName as string]),
      ),
    [allAvailable],
  );

  // Check if a field is selected
  const isSelected = useCallback(
    (fieldKey: string, fieldSourceKey: string) =>
      selectedFields.some(
        (sf) => sf.fieldKey === fieldKey && sf.sourceKey === fieldSourceKey,
      ),
    [selectedFields],
  );

  // Toggle field selection
  const toggleField = useCallback(
    (field: (typeof allAvailable)[0]) => {
      const exists = selectedFields.find(
        (sf) => sf.fieldKey === field.fieldKey && sf.sourceKey === field.sourceKey,
      );
      if (exists) {
        onSelectionChange(
          selectedFields.filter(
            (sf) =>
              !(sf.fieldKey === field.fieldKey && sf.sourceKey === field.sourceKey),
          ),
        );
      } else {
        if (maxItems && selectedFields.length >= maxItems) return;
        onSelectionChange([
          ...selectedFields,
          {
            fieldKey: field.fieldKey,
            sourceKey: field.sourceKey,
            headerName: field.displayName,
            fieldType: field.fieldType,
            displayName: field.displayName,
            referenceDisplay: field.isRef
              ? {
                  enabled: true,
                  collectionName: field.refCollection,
                  localField: field.refLocalField || field.fieldKey,
                  foreignField: field.refForeignField || "_id",
                  displayField: field.refDisplayField,
                  displayFields: field.refDisplayFields,
                  separator: " ",
                }
              : undefined,
            formatter: field.formatter,
          },
        ]);
      }
    },
    [selectedFields, onSelectionChange, maxItems],
  );

  // Select all visible
  const selectAll = useCallback(() => {
    const newFields = filteredAvailable
      .filter((f) => !isSelected(f.fieldKey, f.sourceKey))
      .map((f) => ({
        fieldKey: f.fieldKey,
        sourceKey: f.sourceKey,
        headerName: f.displayName,
        fieldType: f.fieldType,
        displayName: f.displayName,
        referenceDisplay: f.isRef
          ? {
              enabled: true,
              collectionName: f.refCollection,
              localField: f.refLocalField || f.fieldKey,
              foreignField: f.refForeignField || "_id",
              displayField: f.refDisplayField,
              displayFields: f.refDisplayFields,
              separator: " ",
            }
          : undefined,
        formatter: f.formatter,
      }));
    const merged = [...selectedFields, ...newFields];
    const limited = maxItems ? merged.slice(0, maxItems) : merged;
    onSelectionChange(limited);
  }, [filteredAvailable, isSelected, selectedFields, onSelectionChange, maxItems]);

  // Clear all
  const clearAll = useCallback(() => {
    onSelectionChange([]);
  }, [onSelectionChange]);

  // Remove a single field
  const removeField = useCallback(
    (index: number) => {
      const next = [...selectedFields];
      next.splice(index, 1);
      onSelectionChange(next);
    },
    [selectedFields, onSelectionChange],
  );

  const updateHeaderName = useCallback(
    (index: number, newName: string) => {
      const next = [...selectedFields];
      next[index] = {
        ...next[index],
        headerName: newName,
      };
      onSelectionChange(next);
    },
    [selectedFields, onSelectionChange],
  );

  const commitHeaderName = useCallback(
    (index: number, newName: string) => {
      const next = [...selectedFields];
      next[index] = {
        ...next[index],
        headerName: newName.trim() || next[index].displayName,
      };
      onSelectionChange(next);
    },
    [selectedFields, onSelectionChange],
  );

  const updateFormatter = useCallback(
    (index: number, type: string) => {
      const next = [...selectedFields];
      next[index] = {
        ...next[index],
        formatter: type
          ? {
              ...(next[index].formatter || {}),
              type: type as ReportValueFormatterConfig["type"],
              timezone: next[index].formatter?.timezone || "Asia/Kolkata",
            }
          : undefined,
      };
      onSelectionChange(next);
    },
    [selectedFields, onSelectionChange],
  );

  const updateReferenceEnabled = useCallback(
    (index: number, enabled: boolean) => {
      const next = [...selectedFields];
      next[index] = {
        ...next[index],
        referenceDisplay: {
          ...(next[index].referenceDisplay || {}),
          enabled,
          localField: next[index].referenceDisplay?.localField || next[index].fieldKey,
          foreignField: next[index].referenceDisplay?.foreignField || "_id",
        },
      };
      onSelectionChange(next);
    },
    [selectedFields, onSelectionChange],
  );

  const updateReferenceField = useCallback(
    (index: number, key: keyof ReportReferenceDisplayConfig, value: string) => {
      const next = [...selectedFields];
      const existing = next[index].referenceDisplay || {};
      next[index] = {
        ...next[index],
        referenceDisplay: {
          ...existing,
          [key]: value,
          enabled: existing.enabled ?? true,
        },
      };
      onSelectionChange(next);
    },
    [selectedFields, onSelectionChange],
  );

  // Drag reorder
  const handleDragStart = useCallback((index: number) => {
    setDragIndex(index);
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
  }, []);

  const handleDrop = useCallback(
    (targetIndex: number) => {
      if (dragIndex === null || dragIndex === targetIndex) return;
      const next = [...selectedFields];
      const [moved] = next.splice(dragIndex, 1);
      next.splice(targetIndex, 0, moved);
      onSelectionChange(next);
      setDragIndex(null);
    },
    [dragIndex, selectedFields, onSelectionChange],
  );

  return (
    <div className="grid grid-cols-2 gap-4">
      {/* Left Panel: Available Fields */}
      <div className="border border-gray-200 rounded-lg overflow-hidden">
        <div className="p-3 bg-gray-50 border-b border-gray-200">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-medium text-gray-700">{availableTitle}</h4>
              <span className="px-1.5 py-0.5 text-xs font-medium bg-gray-200 text-gray-600 rounded-full">
                {filteredAvailable.length}
                {search.trim() && allAvailable.length !== filteredAvailable.length
                  ? ` / ${allAvailable.length}`
                  : ''}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={selectAll}
                className="text-xs text-blue-600 hover:text-blue-800"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={clearAll}
                className="text-xs text-gray-500 hover:text-gray-700"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-gray-400" />
            <input
              type="text"
              placeholder="Search fields..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>
        <div className="h-[480px] overflow-y-auto p-2">
          {filteredAvailable.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">No fields found</p>
          ) : (
            availableGroups.map((group) => (
              <div key={group.name ?? "all"} className={group.name ? "mb-2" : undefined}>
                {group.name && (
                  <h5 className="sticky top-0 z-10 bg-white px-2 pt-2 pb-1 text-xs font-semibold text-gray-500">
                    {group.name}
                  </h5>
                )}
                {group.fields.map((field) => (
                  <label
                    key={`${field.sourceKey}-${field.fieldKey}`}
                    className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-gray-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={isSelected(field.fieldKey, field.sourceKey)}
                      onChange={() => toggleField(field)}
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-sm text-gray-700 flex-1 truncate">
                      {field.displayName}
                    </span>
                    <FieldTypeBadge type={field.fieldType} />
                  </label>
                ))}
              </div>
            ))
          )}
        </div>
        {maxItems && (
          <div className="px-3 py-2 bg-gray-50 border-t border-gray-200 text-xs text-gray-500">
            {selectedFields.length} / {maxItems} selected
          </div>
        )}
      </div>

      {/* Right Panel: Selected Fields */}
      <div className="border border-gray-200 rounded-lg overflow-hidden">
        <div className="p-3 bg-gray-50 border-b border-gray-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-medium text-gray-700">{selectedTitle}</h4>
              {selectedFields.length > 0 && (
                <span className="px-1.5 py-0.5 text-xs font-medium bg-blue-100 text-blue-700 rounded-full">
                  {selectedFields.length}
                </span>
              )}
            </div>
            {selectedFields.length > 0 && (
              <button
                type="button"
                onClick={clearAll}
                className="text-xs text-gray-400 hover:text-red-500"
              >
                Remove all
              </button>
            )}
          </div>
        </div>
        <div className="h-[480px] overflow-y-auto p-2">
          {selectedFields.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">
              No fields selected
            </p>
          ) : (
            selectedFields.map((field, index) => (
              <div
                key={`${field.sourceKey}-${field.fieldKey}`}
                className="rounded px-2 py-2 hover:bg-gray-50 group"
                onDragOver={handleDragOver}
                onDrop={() => handleDrop(index)}
              >
                <div className="flex items-center gap-2">
                  {showDragHandles && (
                    <span
                      draggable
                      onDragStart={() => handleDragStart(index)}
                      className="inline-flex cursor-grab"
                    >
                      <GripVertical className="h-3.5 w-3.5 text-gray-400" />
                    </span>
                  )}
                  <span className="text-xs text-gray-400 w-5">{index + 1}</span>
                  {showEditableHeaders ? (
                    <input
                      type="text"
                      value={field.headerName}
                      onChange={(e) => updateHeaderName(index, e.target.value)}
                      onBlur={(e) => commitHeaderName(index, e.target.value)}
                      onMouseDown={(e) => e.stopPropagation()}
                      maxLength={50}
                      className="flex-1 text-sm border border-transparent hover:border-gray-300 focus:border-blue-500 rounded px-1 py-0.5 focus:outline-none"
                    />
                  ) : (
                    <span className="text-sm text-gray-700 flex-1 truncate">
                      {field.headerName}
                    </span>
                  )}
                  <span className="text-xs text-gray-400">
                    {pageNameByField.get(`${field.sourceKey}-${field.fieldKey}`) ?? field.sourceKey}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeField(index)}
                    onMouseDown={(e) => e.stopPropagation()}
                    className="opacity-0 group-hover:opacity-100 p-0.5 hover:bg-red-50 rounded"
                  >
                    <X className="h-3.5 w-3.5 text-red-500" />
                  </button>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-2 pl-10">
                  <label className="text-xs text-gray-500">
                    Format
                    <select
                      value={field.formatter?.type || ""}
                      onChange={(e) => updateFormatter(index, e.target.value)}
                      className="mt-1 w-full rounded border border-gray-300 px-2 py-1 text-xs"
                    >
                      <option value="">Auto</option>
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                      <option value="boolean">Boolean</option>
                      <option value="date">Date</option>
                      <option value="time">Time</option>
                      <option value="datetime">Date & Time</option>
                      <option value="image">Image/File Links</option>
                      <option value="location">Location</option>
                    </select>
                  </label>

                  <label className="flex items-end gap-2 text-xs text-gray-500">
                    <input
                      type="checkbox"
                      checked={!!field.referenceDisplay?.enabled}
                      onChange={(e) => updateReferenceEnabled(index, e.target.checked)}
                      className="mb-1 h-4 w-4 rounded border-gray-300 text-blue-600"
                    />
                    Resolve ID/UUID
                  </label>

                  {field.referenceDisplay?.enabled && (
                    <>
                      <input
                        type="text"
                        value={field.referenceDisplay.collectionName || ""}
                        onChange={(e) => updateReferenceField(index, "collectionName", e.target.value)}
                        placeholder="Target collection"
                        className="rounded border border-gray-300 px-2 py-1 text-xs"
                      />
                      <input
                        type="text"
                        value={field.referenceDisplay.foreignField || "_id"}
                        onChange={(e) => updateReferenceField(index, "foreignField", e.target.value)}
                        placeholder="Foreign field"
                        className="rounded border border-gray-300 px-2 py-1 text-xs"
                      />
                      <input
                        type="text"
                        value={(field.referenceDisplay.displayFields || []).join(",")}
                        onChange={(e) => {
                          const next = [...selectedFields];
                          next[index] = {
                            ...next[index],
                            referenceDisplay: {
                              ...(next[index].referenceDisplay || {}),
                              enabled: true,
                              displayFields: e.target.value
                                .split(",")
                                .map((part) => part.trim())
                                .filter(Boolean),
                            },
                          };
                          onSelectionChange(next);
                        }}
                        placeholder="Display fields comma separated"
                        className="col-span-2 rounded border border-gray-300 px-2 py-1 text-xs"
                      />
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
