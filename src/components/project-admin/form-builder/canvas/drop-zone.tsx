"use client";

import { useFormBuilder } from "@/lib/form-builder/form-builder-context";
import { dropZoneId, isValidDropParent } from "@/lib/form-builder/drag-drop";
import type { ComponentType, DragState } from "@/lib/form-builder/types";

/**
 * Shared drag & drop state for the canvas — what's being dragged, where it
 * may land, and the drop itself. Palette drags add a field; handle drags move one.
 */
export function useCanvasDnd() {
  const { state, dispatch } = useFormBuilder();
  const drag = state.dragState;
  const fields =
    state.configurations.find((c) => c.id === state.activeConfigId)?.fields ?? [];

  const draggedType: ComponentType | undefined =
    drag?.type === "palette"
      ? drag.componentType
      : fields.find((f) => f.id === drag?.fieldId)?.type;

  /** Can the current drag land in `parentId`'s list (null = top level)? */
  const canDropAt = (parentId: string | null): boolean =>
    !!drag &&
    !!draggedType &&
    !(drag.type === "reorder" && parentId === drag.fieldId) &&
    isValidDropParent(fields, draggedType, parentId);

  /** Highlight a drop slot (null clears) — only dispatches when it changes */
  const hover = (zoneId: string | null) => {
    if (drag && drag.overDropZoneId !== zoneId) {
      dispatch({ type: "SET_DRAG_STATE", dragState: { ...drag, overDropZoneId: zoneId } });
    }
  };

  const drop = (parentId: string | null, index: number) => {
    if (!drag) return;
    if (drag.type === "palette" && drag.componentType) {
      dispatch({
        type: "ADD_FIELD",
        componentType: drag.componentType,
        atIndex: index,
        parentId: parentId ?? undefined,
      });
    } else if (drag.type === "reorder" && drag.fieldId) {
      dispatch({ type: "MOVE_FIELD", fieldId: drag.fieldId, toIndex: index, toParentId: parentId });
    }
    dispatch({ type: "SET_DRAG_STATE", dragState: null });
  };

  return {
    drag,
    canDropAt,
    hover,
    drop,
    dropEffect: (drag?.type === "palette" ? "copy" : "move") as DataTransfer["dropEffect"],
  };
}

/**
 * Start a drag. Deferred a tick: changing state (and so the DOM) inside
 * dragstart can make Chrome cancel the drag immediately.
 */
export function startDrag(
  dispatch: ReturnType<typeof useFormBuilder>["dispatch"],
  dragState: DragState
) {
  setTimeout(() => dispatch({ type: "SET_DRAG_STATE", dragState }), 0);
}

// ─── DropZone ─────────────────────────────────────────────────────────────

interface DropZoneProps {
  parentId: string | null;
  /** Slot index in the parent's list (0 = above the first item) */
  index: number;
  /** Set for an empty list — renders a visible "drop here" target */
  emptyLabel?: string;
}

/**
 * Gap between canvas items that accepts drops. Idle it's 10px of spacing;
 * during a drag it shows a thin guide line, and expands to a 36px dashed
 * blue target when hovered.
 */
export function DropZone({ parentId, index, emptyLabel }: DropZoneProps) {
  const dnd = useCanvasDnd();
  const id = dropZoneId(parentId, index);
  const droppable = dnd.canDropAt(parentId);
  const hovered = droppable && dnd.drag?.overDropZoneId === id;
  const isEmptyList = emptyLabel !== undefined;

  const handleDragOver = (e: React.DragEvent) => {
    if (!droppable) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = dnd.dropEffect;
    dnd.hover(id);
  };

  const handleDrop = (e: React.DragEvent) => {
    if (!droppable) return;
    e.preventDefault();
    e.stopPropagation();
    dnd.drop(parentId, index);
  };

  if (isEmptyList) {
    return (
      <div
        data-drop-zone={id}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          minHeight: 44,
          padding: "12px 16px",
          borderRadius: 8,
          borderWidth: 2,
          borderStyle: "dashed",
          borderColor: hovered ? "#1e5fa8" : droppable ? "#93c5fd" : "#cbd5e1",
          background: hovered ? "#f0f6ff" : "transparent",
          fontSize: 12,
          color: hovered ? "#1e5fa8" : "#94a3b8",
          textAlign: "center",
          transition: "border-color .15s, background .15s",
        }}
      >
        {hovered ? "Release to drop here" : emptyLabel}
      </div>
    );
  }

  return (
    <div
      data-drop-zone={id}
      aria-hidden
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      style={{
        height: hovered ? 36 : 10,
        margin: hovered ? "4px 0" : 0,
        borderRadius: 8,
        borderWidth: 2,
        borderStyle: "dashed",
        borderColor: hovered ? "#1e5fa8" : "transparent",
        // Thin guide line while a valid drag is in progress
        background: hovered
          ? "#f0f6ff"
          : droppable
            ? "linear-gradient(#bfdbfe, #bfdbfe) center / 100% 2px no-repeat"
            : "transparent",
        transition: "height .15s, margin .15s, background .15s",
        flexShrink: 0,
      }}
    />
  );
}
