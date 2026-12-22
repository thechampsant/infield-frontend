import type { OrientReportFieldCatalog, ReportOutputSettings } from "@/lib/api/report-config-service";

/** Legacy and new layouts get their defaults once. Later catalog refreshes preserve user selections. */
export function initializeOrientSelection(catalog: OrientReportFieldCatalog, settings: ReportOutputSettings) {
  if (settings.orientColumnsInitialized) return null;
  return {
    selectedColumns: catalog.selectedColumns.map(column => ({
      ...column,
      displayName: catalog.availableFields.find(field => field.fieldKey === column.fieldKey)?.displayName || column.headerName,
    })),
    outputSettings: {
      ...settings,
      fileFormat: "xls" as const,
      orientLayout: catalog.layout,
      orientColumnsInitialized: true,
    },
  };
}
