import type { ComponentType, FormField } from "./types";

/**
 * Component types that collect no answer from the field user:
 * containers (group other fields) and display-only blocks.
 */
export const NON_QUESTION_TYPES: ReadonlySet<ComponentType> = new Set<ComponentType>([
  // Containers — their children are counted, not the container itself
  "section-group",
  "add-more-block",
  "repeatable-group",
  // Display / logic only
  "divider",
  "info-label",
  "conditional-logic",
]);

export function isQuestionField(field: Pick<FormField, "type">): boolean {
  return !NON_QUESTION_TYPES.has(field.type);
}

/**
 * Number of questions in a form — the single source for every "N fields"
 * label (config card, builder header, canvas header, publish toast).
 * `fields` is the flat list (nested children carry parentId), so children of
 * sections / repeat blocks are already included.
 */
export function countFormFields(fields: readonly Pick<FormField, "type">[]): number {
  return fields.filter(isQuestionField).length;
}

/** "1 field" / "N fields" */
export function formatFieldCount(fields: readonly Pick<FormField, "type">[]): string {
  const n = countFormFields(fields);
  return `${n} ${n === 1 ? "field" : "fields"}`;
}
