import type { DataSourceConfig, FormField } from "./types";

export const sourceColumns: Record<string, string[]> = {
  "product-master": [
    "SKU Code",
    "Product Name",
    "Category",
    "Sub-category",
    "Brand",
    "MRP",
    "Barcode",
    "Description",
    "HSN Code",
    "Unit",
  ],
  "store-master": [
    "Store Code",
    "Store Name",
    "Store Address",
    "City",
    "State",
    "Pin Code",
    "Channel",
    "Store Type",
    "Lat",
    "Long",
  ],
  "user-master": [
    "User Name",
    "Employee ID",
    "Login ID",
    "Email",
    "Phone",
    "Designation",
    "Reporting Manager",
    "Zone",
    "Region",
  ],
  "store-mapping": [
    "Store Code",
    "Store Name",
    "City",
    "Beat Name",
    "Visit Day",
    "Visit Frequency",
    "Channel",
  ],
  pjp: [
    "Store Code",
    "Store Name",
    "City",
    "Beat Name",
    "Visit Day",
    "Planned Time",
  ],
  "product-mapping": ["SKU Code", "Product Name", "Category", "Brand", "MRP"],
};

export function newDataSource(
  mode: "hierarchy" | "table",
  source: DataSourceConfig["source"] = "product-master",
): DataSourceConfig {
  return {
    mode,
    source,
    customName: "",
    chainLevels: [],
    filterColumns: [],
    readOnlyColumns: [],
    editableColumns: [],
  };
}

export function canvasFieldOrder(fields: FormField[]): FormField[] {
  const children = new Map<string | null, FormField[]>();
  for (const field of [...fields].sort((a, b) => a.order - b.order)) {
    const siblings = children.get(field.parentId) ?? [];
    siblings.push(field);
    children.set(field.parentId, siblings);
  }
  const ordered: FormField[] = [];
  const seen = new Set<string>();
  function visit(field: FormField) {
    if (seen.has(field.id)) return;
    seen.add(field.id);
    ordered.push(field);
    children.get(field.id)?.forEach(visit);
  }
  children.get(null)?.forEach(visit);
  // Older drafts can contain an orphan. Keep it available for repair.
  fields.forEach(visit);
  return ordered;
}

export function ruleOptions(field?: FormField): string[] {
  if (!field) return [];
  if (field.type === "toggle")
    return [field.toggleOnLabel, field.toggleOffLabel];
  if (field.type === "rating")
    return Array.from(
      { length: Math.min(10, Math.max(3, field.typeConfig.maxStars ?? 5)) },
      (_, i) => String(i + 1),
    );
  if (field.optionsSource === "excel")
    return field.excelOptions ?? field.manualOptions;
  if (!field.optionsSource || field.optionsSource === "manual")
    return field.manualOptions;
  return [];
}

export function validateComponentSettings(field: FormField) {
  const config = field.typeConfig;
  function range(
    min: number | undefined,
    max: number | undefined,
    label: string,
  ) {
    if (min != null && max != null && min > max) {
      throw new Error(
        `${field.label}: minimum ${label} (${min}) exceeds maximum (${max}).`,
      );
    }
  }
  switch (field.type) {
    case "short-text":
    case "alphanumeric":
    case "paragraph":
      range(config.minLength, config.maxLength, "length");
      break;
    case "number":
      range(config.minValue, config.maxValue, "value");
      break;
    case "image-capture":
      range(config.minPhotos, config.maxPhotos, "photos");
      break;
    case "add-more-block":
      range(field.addMoreMin, field.addMoreMax, "entries");
      break;
    case "rating":
      if (
        config.maxStars != null &&
        (!Number.isInteger(config.maxStars) ||
          config.maxStars < 3 ||
          config.maxStars > 10)
      ) {
        throw new Error(`${field.label}: choose between 3 and 10 stars.`);
      }
      break;
    case "geo-fencing":
    case "gps-location": {
      const distance =
        field.type === "geo-fencing"
          ? config.radiusMeters
          : config.accuracyMeters;
      if (distance != null && distance <= 0)
        throw new Error(`${field.label}: distance must be greater than zero.`);
      break;
    }
    case "phone":
      if (config.countryCode && !/^\+[1-9]\d{0,2}$/.test(config.countryCode)) {
        throw new Error(`${field.label}: use a country code such as +91.`);
      }
      break;
  }
}
