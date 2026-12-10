/**
 * Rules for linking a report's main source to a second source in the builder.
 *
 * A link keeps one output row per matching row (the engine unwinds every match),
 * so links are only suggested to master lists, where each key matches at most one
 * row. Anything else asks the user for the fields and is checked by the link check.
 */

export type JoinType = "left" | "right" | "inner";

export interface SourceLink {
  joinType: JoinType;
  primaryKeyField: string;
  secondaryKeyField: string;
}

interface FieldLike {
  fieldKey: string;
  displayName?: string;
  valueKind?: string;
}

interface LinkRule {
  secondarySourceKey: string;
  primaryKeyField: string;
  secondaryKeyField: string;
  label: string;
}

const LINK_RULES: LinkRule[] = [
  { secondarySourceKey: "USER_MASTER", primaryKeyField: "userId", secondaryKeyField: "_id", label: "Linked by employee" },
  { secondarySourceKey: "STORE_MASTER", primaryKeyField: "storeId", secondaryKeyField: "_id", label: "Linked by store" },
  { secondarySourceKey: "COUNTER_MASTER", primaryKeyField: "storeId", secondaryKeyField: "_id", label: "Linked by store" },
];

const hasField = (fields: FieldLike[], key: string) => fields.some((field) => field.fieldKey === key);

/** The link to set when a second source is picked, or null when the user must choose. */
export function suggestLink(
  primarySourceKey: string,
  secondarySourceKey: string,
  primaryFields: FieldLike[],
  secondaryFields: FieldLike[],
): (SourceLink & { label: string }) | null {
  if (!primarySourceKey || primarySourceKey === secondarySourceKey) return null;
  const rule = LINK_RULES.find(
    (candidate) =>
      candidate.secondarySourceKey === secondarySourceKey &&
      hasField(primaryFields, candidate.primaryKeyField) &&
      hasField(secondaryFields, candidate.secondaryKeyField),
  );
  if (!rule) return null;
  return {
    joinType: "left",
    primaryKeyField: rule.primaryKeyField,
    secondaryKeyField: rule.secondaryKeyField,
    label: rule.label,
  };
}

/** The plain label for a saved link that follows a known rule ("Linked by employee"), else null. */
export function knownLinkLabel(secondarySourceKey: string, link: SourceLink | null): string | null {
  if (!link) return null;
  const rule = LINK_RULES.find(
    (candidate) =>
      candidate.secondarySourceKey === secondarySourceKey &&
      candidate.primaryKeyField === link.primaryKeyField &&
      candidate.secondaryKeyField === link.secondaryKeyField,
  );
  return rule?.label ?? null;
}

/** What a saved join type does, for reports saved before the choice was removed. Null for the default. */
export function joinTypeNote(joinType: JoinType | undefined, mainSourceName: string): string | null {
  if (joinType === "inner") return "Only rows that find a match are kept (set when this report was created).";
  if (joinType === "right") {
    // The engine runs a right join exactly like a left join: every main-source row is kept.
    return `Every ${mainSourceName} row is kept (saved as a right join, which works the same).`;
  }
  return null;
}

const LINK_KEY = /(^_id$|Id$|_id$|Code$|_code$)/;

/**
 * Fields that make sense to link on: IDs and codes stored on the row. Computed
 * fields (built-in employee and store details, form answers by page) are left out.
 * The field the report already uses is always kept, so a saved link never shows blank.
 */
export function linkFieldOptions<T extends FieldLike>(fields: T[], currentKey: string | undefined): T[] {
  const options = fields.filter((field) => {
    if (field.valueKind === "computed") return false;
    if (/^(userMaster|mappedStore|storeMaster|visitPage)\./.test(field.fieldKey)) return false;
    const last = field.fieldKey.split(".").pop() || "";
    return LINK_KEY.test(last);
  });
  if (currentKey && !options.some((field) => field.fieldKey === currentKey)) {
    const current = fields.find((field) => field.fieldKey === currentKey);
    options.unshift(current ?? ({ fieldKey: currentKey, displayName: currentKey } as T));
  }
  return options;
}

/** Which details come with the main source already, judged from its own fields. */
export function builtInDetails(fields: FieldLike[]): { employee: boolean; store: boolean } {
  return {
    employee: fields.some((field) => field.fieldKey.startsWith("userMaster.")),
    store: fields.some((field) => field.fieldKey.startsWith("mappedStore.") || field.fieldKey.startsWith("storeMaster.")),
  };
}
