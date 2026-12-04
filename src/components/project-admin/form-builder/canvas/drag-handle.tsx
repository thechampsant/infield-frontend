"use client";

import { GripVertical } from "lucide-react";
import { useFormBuilder } from "@/lib/form-builder/form-builder-context";
import { DRAG_MIME } from "@/lib/form-builder/drag-drop";
import { startDrag } from "./drop-zone";

interface DragHandleProps {
  fieldId: string;
  label: string;
  /** Icon colour — matches the container accent */
  color?: string;
}

/**
 * Grip handle that drags its canvas item (the nearest `[data-fb-item]`).
 * Only the handle starts a drag, so text in cards stays selectable.
 */
export function DragHandle({ fieldId, label, color = "#94a3b8" }: DragHandleProps) {
  const { dispatch } = useFormBuilder();

  return (
    <span
      draggable
      title="Drag to reorder"
      aria-label={`Drag to reorder ${label}`}
      onClick={(e) => e.stopPropagation()}
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData(DRAG_MIME, fieldId);
        // Drag the whole card, not just the grip icon
        const item = e.currentTarget.closest<HTMLElement>("[data-fb-item]");
        if (item) {
          const rect = item.getBoundingClientRect();
          e.dataTransfer.setDragImage(item, e.clientX - rect.left, e.clientY - rect.top);
        }
        startDrag(dispatch, { type: "reorder", fieldId, overDropZoneId: null });
      }}
      onDragEnd={() => dispatch({ type: "SET_DRAG_STATE", dragState: null })}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: 18,
        height: 24,
        marginLeft: -4,
        borderRadius: 4,
        color,
        cursor: "grab",
        flexShrink: 0,
      }}
    >
      <GripVertical size={14} />
    </span>
  );
}
