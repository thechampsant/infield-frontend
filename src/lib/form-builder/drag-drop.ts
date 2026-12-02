import type { ComponentType, FormField } from "./types";

/** dataTransfer type for Form Builder drags (Firefox won't start a drag without setData) */
export const DRAG_MIME = "application/x-infield-form-builder";

/** Canvas renders these as containers that accept child drops */
export const CANVAS_CONTAINER_TYPES: ReadonlySet<ComponentType> = new Set<ComponentType>([
  "section-group",
  "add-more-block",
]);

/** Container-like types — nesting is one level deep, so these only live at the top level */
const TOP_LEVEL_ONLY_TYPES: ReadonlySet<ComponentType> = new Set<ComponentType>([
  "section-group",
  "add-more-block",
  "repeatable-group",
]);

/** Can a field of `type` be placed under `parentId` (null = top level)? */
export function canPlaceInParent(type: ComponentType, parentId: string | null): boolean {
  return parentId === null || !TOP_LEVEL_ONLY_TYPES.has(type);
}

/** Is `parentId` an existing container that a field of `type` may be dropped into? */
export function isValidDropParent(
  fields: readonly FormField[],
  type: ComponentType,
  parentId: string | null
): boolean {
  if (parentId === null) return true;
  const parent = fields.find((f) => f.id === parentId);
  return !!parent && CANVAS_CONTAINER_TYPES.has(parent.type) && canPlaceInParent(type, parentId);
}

/** Stable id for a drop slot: "<parentId|root>:<index>" */
export function dropZoneId(parentId: string | null, index: number): string {
  return `${parentId ?? "root"}:${index}`;
}

const byOrder = (a: FormField, b: FormField) => a.order - b.order;

/**
 * Move `fieldId` into drop slot `slotIndex` of `toParentId`'s children.
 *
 * `slotIndex` counts the gaps in the list as currently rendered — the moved
 * field included — so slot 0 is "above the first child" and slot N is "below
 * the last". Orders are rewritten contiguously (0..n-1) in both the source and
 * target lists.
 *
 * Returns null when the move is invalid (unknown field, non-container parent,
 * container into container, field into itself) or would change nothing.
 */
export function moveField(
  fields: readonly FormField[],
  fieldId: string,
  toParentId: string | null,
  slotIndex: number
): FormField[] | null {
  const moving = fields.find((f) => f.id === fieldId);
  if (!moving) return null;
  if (toParentId === fieldId) return null;
  if (!isValidDropParent(fields, moving.type, toParentId)) return null;

  const targetSiblings = fields
    .filter((f) => f.parentId === toParentId && f.id !== fieldId)
    .sort(byOrder);

  let insertAt = slotIndex;
  if (moving.parentId === toParentId) {
    const currentIndex = fields
      .filter((f) => f.parentId === toParentId)
      .sort(byOrder)
      .findIndex((f) => f.id === fieldId);
    // Slots below the field shift up by one once it's lifted out
    if (slotIndex > currentIndex) insertAt -= 1;
    if (insertAt === currentIndex) return null;
  }
  insertAt = Math.max(0, Math.min(insertAt, targetSiblings.length));

  targetSiblings.splice(insertAt, 0, moving);
  const newPlacement = new Map<string, number>(targetSiblings.map((f, i) => [f.id, i]));

  // Close the gap left in the source list (when moving between parents)
  if (moving.parentId !== toParentId) {
    fields
      .filter((f) => f.parentId === moving.parentId && f.id !== fieldId)
      .sort(byOrder)
      .forEach((f, i) => {
        if (!newPlacement.has(f.id)) newPlacement.set(f.id, i);
      });
  }

  return fields.map((f) => {
    if (f.id === fieldId) return { ...f, parentId: toParentId, order: newPlacement.get(f.id)! };
    const order = newPlacement.get(f.id);
    return order === undefined || order === f.order ? f : { ...f, order };
  });
}
