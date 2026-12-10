/** Name of the group for fields that are not on a visit page. */
export const OTHER_FIELDS_GROUP = "Other fields";

/** Raw visit storage the report shows page by page instead; useless as columns. */
const RAW_VISIT_FIELDS = new Set([
  "tabData",
  "tabStatus",
  "tabTimestamps",
  "landingAnswers",
  "configSnapshot",
]);

export function isRawVisitField(fieldKey: string, sourceKey: string): boolean {
  return sourceKey === "VISITS" && RAW_VISIT_FIELDS.has(fieldKey);
}

export interface FieldPageGroup<T> {
  /** Page name, or null when no field carries one (nothing to group). */
  name: string | null;
  fields: T[];
}

/**
 * Groups visit fields under the page they are on, in the order of the visit.
 * Fields without a page come last, under "Other fields".
 */
export function groupFieldsByPage<T extends { pageName?: string; pageOrder?: number }>(
  fields: T[],
): FieldPageGroup<T>[] {
  if (!fields.some((field) => field.pageName)) {
    return fields.length ? [{ name: null, fields }] : [];
  }

  const groups = new Map<string, { order: number; fields: T[] }>();
  const other: T[] = [];
  for (const field of fields) {
    if (!field.pageName) {
      other.push(field);
      continue;
    }
    const group = groups.get(field.pageName);
    const order = field.pageOrder ?? Number.MAX_SAFE_INTEGER;
    if (group) {
      group.fields.push(field);
      group.order = Math.min(group.order, order);
    } else {
      groups.set(field.pageName, { order, fields: [field] });
    }
  }

  const pages = Array.from(groups.entries())
    .sort(([nameA, a], [nameB, b]) => a.order - b.order || nameA.localeCompare(nameB))
    .map(([name, group]) => ({ name, fields: group.fields }));
  return other.length ? [...pages, { name: OTHER_FIELDS_GROUP, fields: other }] : pages;
}
