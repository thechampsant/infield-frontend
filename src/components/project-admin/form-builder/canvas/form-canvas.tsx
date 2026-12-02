"use client";

import { Fragment } from "react";
import { Plus } from "lucide-react";
import { useFormBuilder } from "@/lib/form-builder/form-builder-context";
import { FieldCard } from "./field-card";
import { SectionGroupContainer } from "./section-group-container";
import { AddMoreBlockContainer } from "./add-more-block-container";
import { DropZone, useCanvasDnd } from "./drop-zone";
import type { FormField } from "@/lib/form-builder/types";
import { countFormFields } from "@/lib/form-builder/field-count";
import { dropZoneId } from "@/lib/form-builder/drag-drop";

// ─── Helpers ──────────────────────────────────────────────────────────────

/**
 * Builds a sequential question number map across all visible fields,
 * including nested children, in display order.
 */
function buildQuestionNumberMap(
  topLevelFields: FormField[],
  allFields: FormField[]
): Map<string, number> {
  const numberMap = new Map<string, number>();
  let counter = 1;

  for (const field of topLevelFields) {
    numberMap.set(field.id, counter++);

    // If this field supports children, number its children sequentially
    if (field.type === "section-group" || field.type === "add-more-block") {
      const children = allFields
        .filter((f) => f.parentId === field.id)
        .sort((a, b) => a.order - b.order);

      for (const child of children) {
        numberMap.set(child.id, counter++);
      }
    }
  }

  return numberMap;
}

// ─── Form Header Card ─────────────────────────────────────────────────────

function FormHeaderCard({
  formName,
  fieldCount,
  designations,
  editBadgeText,
}: {
  formName: string;
  fieldCount: number;
  designations: string[];
  editBadgeText: string;
}) {
  const designationsText = designations.length > 0
    ? designations.join(", ")
    : "";

  return (
    <div
      style={{
        padding: "16px 20px",
        borderRadius: 10,
        border: "1px solid #e2e8f0",
        background: "#ffffff",
        marginBottom: 16,
        boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
      }}
    >
      <div
        style={{
          fontSize: 16,
          fontWeight: 700,
          color: "#0f172a",
          marginBottom: 6,
        }}
      >
        {formName}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <span
          style={{
            fontSize: 13,
            color: "#94a3b8",
          }}
        >
          {fieldCount} {fieldCount === 1 ? "field" : "fields"}
          {designationsText ? ` · ${designationsText}` : ""}
        </span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            fontSize: 11,
            fontWeight: 600,
            padding: "2px 8px",
            borderRadius: 4,
            background: "#dcfce7",
            color: "#16a34a",
          }}
        >
          ✎ {editBadgeText}
        </span>
      </div>
    </div>
  );
}

// ─── CanvasItem — drop targeting on a card ────────────────────────────────

/**
 * Wraps one canvas item. Dragging over its top half targets the slot above
 * it, bottom half the slot below — so drops don't need to hit the 10px gap.
 * Nested items handle their own events first (stopPropagation); a drag that
 * can't land in this list (e.g. a section over another section's children)
 * bubbles up to the parent item instead.
 */
function CanvasItem({
  field,
  parentId,
  index,
  children,
}: {
  field: FormField;
  parentId: string | null;
  index: number;
  children: React.ReactNode;
}) {
  const dnd = useCanvasDnd();
  const droppable = dnd.canDropAt(parentId);
  const isBeingDragged = dnd.drag?.type === "reorder" && dnd.drag.fieldId === field.id;

  const slotFor = (e: React.DragEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return e.clientY < rect.top + rect.height / 2 ? index : index + 1;
  };

  return (
    <div
      data-fb-item={field.id}
      onDragOver={(e) => {
        if (!droppable) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = dnd.dropEffect;
        dnd.hover(dropZoneId(parentId, slotFor(e)));
      }}
      onDrop={(e) => {
        if (!droppable) return;
        e.preventDefault();
        e.stopPropagation();
        dnd.drop(parentId, slotFor(e));
      }}
      style={{
        opacity: isBeingDragged ? 0.4 : 1,
        transition: "opacity .15s",
      }}
    >
      {children}
    </div>
  );
}

// ─── FormCanvas Component ─────────────────────────────────────────────────

export function FormCanvas() {
  const { state, dispatch } = useFormBuilder();
  const dnd = useCanvasDnd();

  // Derive active configuration and its top-level fields
  const activeConfig = state.configurations.find(
    (c) => c.id === state.activeConfigId
  );

  const allFields = activeConfig?.fields ?? [];

  const topLevelFields = allFields
    .filter((f) => f.parentId === null)
    .sort((a, b) => a.order - b.order);

  const questionNumberMap = buildQuestionNumberMap(topLevelFields, allFields);

  const handleFieldClick = (fieldId: string) => {
    dispatch({ type: "SELECT_FIELD", fieldId });
  };

  const handleDeleteField = (fieldId: string) => {
    dispatch({ type: "DELETE_FIELD", fieldId });
  };

  // Get children of a container field, sorted by order
  const getChildFields = (parentId: string): FormField[] => {
    return allFields
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => a.order - b.order);
  };

  // Compute edit badge text
  const getEditBadgeText = (): string => {
    if (!activeConfig) return "Editable";
    if (activeConfig.editPermission === "locked") return "Locked after submit";
    if (activeConfig.editWindow === "custom-hours" && activeConfig.editWindowHours > 0) {
      return `Editable for ${activeConfig.editWindowHours}h`;
    }
    if (activeConfig.editWindow === "until-checkout") return "Editable until checkout";
    if (activeConfig.editWindow === "manager-approval") return "Editable with approval";
    return "Editable";
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      dispatch({ type: "SELECT_FIELD", fieldId: null });
    }
  };

  const renderLeaf = (field: FormField) => (
    <FieldCard
      field={field}
      questionNumber={questionNumberMap.get(field.id) ?? 0}
      isSelected={state.selectedFieldId === field.id}
      onClick={() => handleFieldClick(field.id)}
      onDuplicate={() => dispatch({ type: "DUPLICATE_FIELD", fieldId: field.id })}
      onDelete={() => handleDeleteField(field.id)}
    />
  );

  /** A list of items with a drop zone in every gap (or one target when empty) */
  const renderList = (
    items: FormField[],
    parentId: string | null,
    renderItem: (field: FormField) => React.ReactNode,
    emptyLabel: string
  ) => {
    if (items.length === 0) {
      return <DropZone parentId={parentId} index={0} emptyLabel={emptyLabel} />;
    }
    return (
      <>
        <DropZone parentId={parentId} index={0} />
        {items.map((item, i) => (
          <Fragment key={item.id}>
            <CanvasItem field={item} parentId={parentId} index={i}>
              {renderItem(item)}
            </CanvasItem>
            <DropZone parentId={parentId} index={i + 1} />
          </Fragment>
        ))}
      </>
    );
  };

  // Render a top-level item — a container with its children, or a field card
  const renderTopLevel = (field: FormField) => {
    const questionNumber = questionNumberMap.get(field.id) ?? 0;

    if (field.type === "section-group") {
      return (
        <SectionGroupContainer
          field={field}
          questionNumber={questionNumber}
          isSelected={state.selectedFieldId === field.id}
          onClick={() => handleFieldClick(field.id)}
        >
          {renderList(getChildFields(field.id), field.id, renderLeaf, "Drop fields here")}
        </SectionGroupContainer>
      );
    }

    if (field.type === "add-more-block") {
      return (
        <AddMoreBlockContainer
          field={field}
          questionNumber={questionNumber}
          isSelected={state.selectedFieldId === field.id}
          onClick={() => handleFieldClick(field.id)}
        >
          {renderList(
            getChildFields(field.id),
            field.id,
            renderLeaf,
            "Drop fields here — they repeat per entry"
          )}
        </AddMoreBlockContainer>
      );
    }

    return renderLeaf(field);
  };

  return (
    <div
      onClick={handleCanvasClick}
      onDragLeave={(e) => {
        // Drag left the canvas entirely — drop the highlight so it doesn't look armed
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) dnd.hover(null);
      }}
      style={{
        display: "flex",
        flexDirection: "column",
        // Spacing between items comes from the DropZones
        padding: 24,
        maxWidth: 720,
        minHeight: "100%",
        margin: "0 auto",
      }}
    >
      {/* Form header card */}
      <FormHeaderCard
        formName={activeConfig?.name ?? "Untitled Form"}
        fieldCount={countFormFields(allFields)}
        designations={activeConfig?.designations ?? []}
        editBadgeText={getEditBadgeText()}
      />

      {/* Field cards */}
      {renderList(
        topLevelFields,
        null,
        renderTopLevel,
        "No fields yet — click or drag a component from the left"
      )}

      {/* Add field prompt at bottom */}
      <button
        type="button"
        aria-label="Add a new field"
        onClick={() => {
          // Scroll palette into focus / no-op for now — palette click adds fields
        }}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          padding: "14px 16px",
          borderRadius: 10,
          border: "2px dashed #86efac",
          background: "transparent",
          cursor: "pointer",
          transition: "border-color .15s, background .15s",
          marginTop: 4,
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = "#22c55e";
          e.currentTarget.style.background = "#f0fdf4";
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = "#86efac";
          e.currentTarget.style.background = "transparent";
        }}
      >
        <Plus size={16} color="#22c55e" />
        <span
          style={{
            fontSize: 13,
            fontWeight: 500,
            color: "#16a34a",
          }}
        >
          Add field from palette
        </span>
      </button>
    </div>
  );
}
