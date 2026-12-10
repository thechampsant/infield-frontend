"use client";

import type { ReportCalculatedField, ReportFieldMetadata } from "@/lib/api/report-config-service";
import {
  FieldPickerPanel,
  type SelectedField,
} from "./field-picker-panel";

interface SectionFieldsColumnsProps {
  primaryFields: ReportFieldMetadata[];
  primarySourceKey: string;
  secondaryFields: ReportFieldMetadata[];
  secondarySourceKey: string;
  calculatedFields: ReportCalculatedField[];
  selectedColumns: SelectedField[];
  onSelectionChange: (fields: SelectedField[]) => void;
  errors?: Record<string, string>;
}

export function SectionFieldsColumns({
  primaryFields,
  primarySourceKey,
  secondaryFields,
  secondarySourceKey,
  calculatedFields,
  selectedColumns,
  onSelectionChange,
  errors = {},
}: SectionFieldsColumnsProps) {
  return (
    <div className="space-y-3">
      <FieldPickerPanel
        availableFields={primaryFields}
        sourceKey={primarySourceKey}
        secondaryFields={secondaryFields}
        secondarySourceKey={secondarySourceKey}
        additionalFields={calculatedFields.map((field): ReportFieldMetadata => ({
          fieldKey: field.fieldName,
          displayName: field.fieldName,
          fieldType: field.dataType === "number" ? "NUM" : field.dataType === "date" ? "DATE" : field.dataType === "boolean" ? "BOOL" : "TXT",
          source: "schema",
          valueKind: "computed",
        }))}
        selectedFields={selectedColumns}
        onSelectionChange={onSelectionChange}
        availableTitle="Available Fields"
        selectedTitle="Selected Columns"
        showEditableHeaders={true}
        showDragHandles={true}
      />
      {errors.selectedColumns && (
        <p className="text-xs text-red-500">{errors.selectedColumns}</p>
      )}
    </div>
  );
}
