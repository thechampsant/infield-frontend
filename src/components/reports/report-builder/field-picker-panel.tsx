"use client";

import { useCallback, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import type { ReportFieldMetadata } from "@/lib/api/report-config-service";
import { groupFieldsByPage, isRawVisitField } from "@/lib/reports/field-page-groups";
import type {
  ReportReferenceDisplayConfig,
  ReportValueFormatterConfig,
} from "@/lib/api/report-config-service";

// ─── Field type badge color mapping ─────────────────────────────────────────

const TYPE_BADGE_STYLES: Record<string, string> = {
  TXT: "bg-[#eef5ff] text-[#1e5fa8]",
  NUM: "bg-[#e6f8f3] text-[#006a4e]",
  DATE: "bg-[#f3e8ff] text-[#7c3aed]",
  BOOL: "bg-[#fef3c7] text-[#92400e]",
  IMAGE: "bg-pink-50 text-pink-700",
  LOCATION: "bg-emerald-50 text-emerald-700",
};

function FieldTypeBadge({ type }: { type: string }) {
  const style = TYPE_BADGE_STYLES[type] || "bg-slate-100 text-slate-600";
  return (
    <span
      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wide ${style}`}
    >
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
  /** Extra fields appended to the primary source list (for example calculated fields). */
  additionalFields?: ReportFieldMetadata[];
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
  additionalFields = [],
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
  const [expandedOptionsKey, setExpandedOptionsKey] = useState<string | null>(null);
  const [reorderMode, setReorderMode] = useState(false);

  // Combine primary + secondary fields
  const allAvailable = useMemo(() => {
    const primary = [...availableFields, ...additionalFields]
      .filter((field) => !isTechnicalColumnField(field))
      .map((f) => ({ ...f, sourceKey }));
    const secondary = secondaryFields.map((f) => ({
      ...f,
      sourceKey: secondarySourceKey || "",
    })).filter((field) => !isTechnicalColumnField(field));
    return [...primary, ...secondary].filter(
      (field) => !isRawVisitField(field.fieldKey, field.sourceKey),
    );
  }, [availableFields,additionalFields, sourceKey, secondaryFields, secondarySourceKey]);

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

  const removeAll = useCallback(() => {
    if (typeof window !== "undefined" && selectedFields.length > 0 && !window.confirm(`Remove all ${selectedTitle.toLowerCase()}?`)) {
      return;
    }
    onSelectionChange([]);
  }, [onSelectionChange, selectedFields.length, selectedTitle]);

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

  const moveField = useCallback(
    (index: number, offset: number) => {
      const target = index + offset;
      if (target < 0 || target >= selectedFields.length) return;
      const next = [...selectedFields];
      [next[index], next[target]] = [next[target], next[index]];
      onSelectionChange(next);
    },
    [selectedFields, onSelectionChange],
  );

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Left Panel: Available Fields */}
      <div className="flex flex-col overflow-hidden rounded-lg border border-[#dde6f0] bg-white">
        <div className="border-b border-[#dde6f0] bg-[#f8fafd] p-3">
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-[#0c1929]">{availableTitle}</h4>
              <span className="rounded-full bg-[#e6eef8] px-2 py-0.5 text-[11px] font-bold text-[#3a5272]">
                {filteredAvailable.length}
                {search.trim() && allAvailable.length !== filteredAvailable.length
                  ? ` / ${allAvailable.length}`
                  : ""}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={selectAll}
                className="text-xs font-semibold text-[#1e5fa8] hover:text-[#174d88]"
              >
                Select all
              </button>
              <button
                type="button"
                onClick={clearAll}
                className="text-xs font-medium text-[#7a95b5] hover:text-[#3a5272]"
              >
                Clear
              </button>
            </div>
          </div>
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#7a95b5]" />
            <input
              type="text"
              placeholder="Search fields..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-md border border-[#c8d8eb] bg-white pl-8 pr-8 text-xs text-[#0c1929] placeholder:text-[#94a8c0] focus:border-[#1e5fa8] focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2 top-2 rounded p-0.5 text-[#7a95b5] hover:bg-[#f0f6ff] hover:text-[#3a5272]"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
        <div className="h-[420px] overflow-y-auto p-2 space-y-0.5">
          {filteredAvailable.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-[#7a95b5]">
              No fields found
            </div>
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
          <div className="border-t border-[#dde6f0] bg-[#f8fafd] px-3 py-2 text-[11px] font-medium text-[#7a95b5]">
            {selectedFields.length} / {maxItems} selected
          </div>
        )}
      </div>

      {/* Right Panel: Selected Fields */}
      <div className="flex flex-col overflow-hidden rounded-lg border border-[#dde6f0] bg-white">
        <div className="border-b border-[#dde6f0] bg-[#f8fafd] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h4 className="text-xs font-bold text-[#0c1929]">{selectedTitle}</h4>
              {selectedFields.length > 0 && (
                <span className="rounded-full bg-[#dbeafe] px-2 py-0.5 text-[11px] font-bold text-[#1e5fa8]">
                  {selectedFields.length}
                </span>
              )}
            </div>
            {selectedFields.length > 0 && (
              <div className="flex items-center gap-3">
                {selectedFields.length > 1 && showDragHandles && (
                  <button
                    type="button"
                    aria-pressed={reorderMode}
                    onClick={() => setReorderMode((active) => !active)}
                    className="text-xs font-semibold text-[#1e5fa8] hover:text-[#174d88]"
                  >
                    {reorderMode ? "Done" : "Reorder"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={removeAll}
                  className="text-xs font-semibold text-[#e8382d]/80 hover:text-[#e8382d]"
                >
                  Remove all
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="h-[466px] overflow-y-auto p-2 space-y-1.5">
          {selectedFields.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-[#7a95b5]">
              No fields selected yet
            </div>
          ) : (
            selectedFields.map((field, index) => {
              const itemKey = `${field.sourceKey}-${field.fieldKey}`;
              const isExpanded = expandedOptionsKey === itemKey;
              const hasCustomOptions =
                Boolean(field.formatter?.type) ||
                Boolean(field.referenceDisplay?.enabled);

              return (
                <div
                  key={itemKey}
                  className="group rounded-lg border border-[#e5edf6] bg-white px-2.5 py-2 transition hover:border-[#c8d8eb]"
                onDragOver={handleDragOver}
                onDrop={() => handleDrop(index)}
              >
                <div className="flex items-center gap-2">
                  {showDragHandles && (
                    <span
                      draggable={reorderMode}
                      onDragStart={() => handleDragStart(index)}
                      className={`inline-flex text-[#94a8c0] ${reorderMode ? "cursor-grab hover:text-[#3a5272]" : "opacity-50"}`}
                      title={reorderMode ? "Drag to reorder" : "Select Reorder to enable dragging"}
                    >
                        <GripVertical className="h-3.5 w-3.5" />
                      </span>
                    )}
                    <span className="inline-flex h-5 w-5 flex-shrink-0 items-center justify-center rounded bg-[#f0f6ff] text-[10px] font-bold text-[#1e5fa8]">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                  {showEditableHeaders ? (
                    <input
                      type="text"
                      value={field.headerName}
                      onChange={(e) => updateHeaderName(index, e.target.value)}
                      onBlur={(e) => commitHeaderName(index, e.target.value)}
                      onMouseDown={(e) => e.stopPropagation()}
                      maxLength={50}
                          className="w-full rounded border border-transparent px-1.5 py-0.5 text-xs font-bold text-[#0c1929] transition hover:border-[#c8d8eb] focus:border-[#1e5fa8] focus:bg-[#f8fafd] focus:outline-none"
                    />
                  ) : (
                        <div className="truncate px-1 text-xs font-bold text-[#0c1929]">
                      {field.headerName}
                        </div>
                  )}
                      <div className="truncate px-1.5 text-[10px] text-[#7a95b5]">
                        {field.displayName !== field.headerName
                          ? `${field.displayName} · `
                          : ""}
                        {field.fieldKey} · {field.sourceKey}
                      </div>
                    </div>

                    {showEditableHeaders ? (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedOptionsKey(isExpanded ? null : itemKey)
                        }
                        onMouseDown={(e) => e.stopPropagation()}
                        title="Format & ID resolution options"
                        className={`relative rounded p-1 transition ${
                          isExpanded || hasCustomOptions
                            ? "bg-[#eef5ff] text-[#1e5fa8]"
                            : "text-[#7a95b5] hover:bg-[#f7fafd] hover:text-[#3a5272]"
                        }`}
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        {hasCustomOptions && !isExpanded && (
                          <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-[#1e5fa8]" />
                        )}
                      </button>
                    ) : (
                      <FieldTypeBadge type={field.fieldType} />
                    )}

                  {reorderMode && (
                    <span className="flex flex-col">
                      <button
                        type="button"
                        aria-label={`Move ${field.headerName} up`}
                        disabled={index === 0}
                        onClick={() => moveField(index, -1)}
                        className="rounded p-0.5 text-[#3a5272] hover:bg-[#eef5ff] disabled:opacity-30"
                      ><ArrowUp className="h-3 w-3" /></button>
                      <button
                        type="button"
                        aria-label={`Move ${field.headerName} down`}
                        disabled={index === selectedFields.length - 1}
                        onClick={() => moveField(index, 1)}
                        className="rounded p-0.5 text-[#3a5272] hover:bg-[#eef5ff] disabled:opacity-30"
                      ><ArrowDown className="h-3 w-3" /></button>
                    </span>
                  )}
                  <span className="text-xs text-gray-400">
                    {pageNameByField.get(`${field.sourceKey}-${field.fieldKey}`) ?? field.sourceKey}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeField(index)}
                    onMouseDown={(e) => e.stopPropagation()}
                      aria-label={`Remove ${field.headerName}`}
                      className="rounded p-1 text-[#94a8c0] transition hover:bg-[#fff0ef] hover:text-[#e8382d]"
                  >
                      <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                  {showEditableHeaders && isExpanded && (
                    <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-[#eef3f9] pt-2.5 pl-7">
                      <label className="text-[11px] font-semibold text-[#3a5272]">
                    Format
                    <select
                      value={field.formatter?.type || ""}
                      onChange={(e) => updateFormatter(index, e.target.value)}
                          className="mt-1 h-8 w-full rounded border border-[#c8d8eb] bg-white px-2 text-xs text-[#0c1929] focus:border-[#1e5fa8] focus:outline-none"
                    >
                      <option value="">Auto</option>
                      <option value="text">Text</option>
                      <option value="number">Number</option>
                      <option value="boolean">Boolean</option>
                      <option value="date">Date</option>
                      <option value="time">Time</option>
                          <option value="datetime">Date &amp; Time</option>
                      <option value="image">Image/File Links</option>
                      <option value="location">Location</option>
                    </select>
                  </label>

                      <label className="flex items-end gap-2 pb-1.5 text-[11px] font-semibold text-[#3a5272]">
                    <input
                      type="checkbox"
                      checked={!!field.referenceDisplay?.enabled}
                          onChange={(e) =>
                            updateReferenceEnabled(index, e.target.checked)
                          }
                          className="h-4 w-4 rounded border-[#c8d8eb] text-[#1e5fa8]"
                    />
                    Resolve ID/UUID
                  </label>

                  {field.referenceDisplay?.enabled && (
                    <>
                      <input
                        type="text"
                        value={field.referenceDisplay.collectionName || ""}
                            onChange={(e) =>
                              updateReferenceField(
                                index,
                                "collectionName",
                                e.target.value,
                              )
                            }
                        placeholder="Target collection"
                            className="h-8 rounded border border-[#c8d8eb] px-2 text-xs focus:border-[#1e5fa8] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={field.referenceDisplay.foreignField || "_id"}
                            onChange={(e) =>
                              updateReferenceField(
                                index,
                                "foreignField",
                                e.target.value,
                              )
                            }
                        placeholder="Foreign field"
                            className="h-8 rounded border border-[#c8d8eb] px-2 text-xs focus:border-[#1e5fa8] focus:outline-none"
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
                            placeholder="Display fields (comma separated)"
                            className="col-span-2 h-8 rounded border border-[#c8d8eb] px-2 text-xs focus:border-[#1e5fa8] focus:outline-none"
                      />
                    </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
