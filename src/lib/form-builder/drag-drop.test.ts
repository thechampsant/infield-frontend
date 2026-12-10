import { describe, expect, it } from "vitest";
import type { ComponentType, FormBuilderState, FormField } from "./types";
import { canPlaceInParent, moveField } from "./drag-drop";
import { formBuilderReducer, initialFormBuilderState } from "./form-builder-reducer";

function field(id: string, type: ComponentType, order: number, parentId: string | null = null): FormField {
  return { id, type, order, parentId, label: id } as FormField;
}

/** ids per parent, in order — easy to assert on */
function layout(fields: FormField[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  [...fields]
    .sort((a, b) => a.order - b.order)
    .forEach((f) => {
      const key = f.parentId ?? "root";
      (out[key] ??= []).push(f.id);
    });
  return out;
}

// root: a, b, c, S(section: s1, s2), R(add-more: empty)
const base = (): FormField[] => [
  field("a", "short-text", 0),
  field("b", "number", 1),
  field("c", "dropdown", 2),
  field("S", "section-group", 3),
  field("s1", "email", 0, "S"),
  field("s2", "phone", 1, "S"),
  field("R", "add-more-block", 4),
];

describe("moveField — reorder within a list (AC13)", () => {
  it("moves the third field to the top", () => {
    const out = moveField(base(), "c", null, 0)!;
    expect(layout(out).root).toEqual(["c", "a", "b", "S", "R"]);
  });

  it("moves a field down — slot index counts the field itself", () => {
    // slot 3 = between c and S in the rendered list
    const out = moveField(base(), "a", null, 3)!;
    expect(layout(out).root).toEqual(["b", "c", "a", "S", "R"]);
  });

  it("moves to the very end", () => {
    const out = moveField(base(), "a", null, 5)!;
    expect(layout(out).root).toEqual(["b", "c", "S", "R", "a"]);
  });

  it("returns null for drops directly above or below the field", () => {
    expect(moveField(base(), "b", null, 1)).toBeNull();
    expect(moveField(base(), "b", null, 2)).toBeNull();
  });

  it("keeps orders contiguous", () => {
    const out = moveField(base(), "c", null, 0)!;
    expect(out.filter((f) => f.parentId === null).map((f) => f.order).sort()).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("moveField — nesting (AC14)", () => {
  it("moves a top-level field into a section at a position", () => {
    const out = moveField(base(), "a", "S", 1)!;
    const l = layout(out);
    expect(l.S).toEqual(["s1", "a", "s2"]);
    expect(l.root).toEqual(["b", "c", "S", "R"]);
    expect(out.find((f) => f.id === "a")!.order).toBe(1);
  });

  it("moves into an empty add-more block", () => {
    const out = moveField(base(), "b", "R", 0)!;
    expect(layout(out).R).toEqual(["b"]);
  });

  it("moves a child out of a section and closes the gap", () => {
    const out = moveField(base(), "s1", null, 0)!;
    const l = layout(out);
    expect(l.root).toEqual(["s1", "a", "b", "c", "S", "R"]);
    expect(l.S).toEqual(["s2"]);
    expect(out.find((f) => f.id === "s2")!.order).toBe(0);
  });

  it("rejects a section dropped into another container", () => {
    expect(moveField(base(), "S", "R", 0)).toBeNull();
  });

  it("rejects a field dropped into a non-container", () => {
    expect(moveField(base(), "a", "b", 0)).toBeNull();
  });

  it("rejects a container dropped into itself", () => {
    expect(moveField(base(), "S", "S", 0)).toBeNull();
  });

  it("returns null for an unknown field", () => {
    expect(moveField(base(), "nope", null, 0)).toBeNull();
  });
});

describe("canPlaceInParent", () => {
  it("allows anything at the top level", () => {
    expect(canPlaceInParent("section-group", null)).toBe(true);
  });
  it("blocks containers inside containers", () => {
    expect(canPlaceInParent("add-more-block", "S")).toBe(false);
    expect(canPlaceInParent("repeatable-group", "S")).toBe(false);
  });
  it("allows normal fields inside containers", () => {
    expect(canPlaceInParent("short-text", "S")).toBe(true);
  });
});

describe("reducer drag actions", () => {
  const stateWith = (fields: FormField[]): FormBuilderState => ({
    ...initialFormBuilderState,
    activeConfigId: "c1",
    configurations: [
      {
        id: "c1",
        name: "Store Audit",
        designations: [],
        editPermission: "editable",
        editWindow: "custom-hours",
        editWindowHours: 24,
        fields,
        status: "draft",
        createdAt: "",
        updatedAt: "",
      },
    ],
  });

  it("ADD_FIELD inserts a palette drop at the slot (AC10)", () => {
    const next = formBuilderReducer(stateWith(base()), {
      type: "ADD_FIELD",
      componentType: "number",
      atIndex: 2,
    });
    const fields = next.configurations[0].fields;
    const added = fields.find((f) => f.id === next.selectedFieldId)!;
    expect(layout(fields).root.indexOf(added.id)).toBe(2);
  });

  it("ADD_FIELD inserts into a section", () => {
    const next = formBuilderReducer(stateWith(base()), {
      type: "ADD_FIELD",
      componentType: "short-text",
      atIndex: 0,
      parentId: "S",
    });
    const l = layout(next.configurations[0].fields);
    expect(l.S[0]).toBe(next.selectedFieldId);
    expect(l.S).toHaveLength(3);
  });

  it("ADD_FIELD ignores a container dropped into a container", () => {
    const state = stateWith(base());
    const next = formBuilderReducer(state, {
      type: "ADD_FIELD",
      componentType: "section-group",
      parentId: "S",
    });
    expect(next).toBe(state);
  });

  it("MOVE_FIELD records one undo step; no-op moves record none", () => {
    const state = stateWith(base());
    const moved = formBuilderReducer(state, { type: "MOVE_FIELD", fieldId: "c", toIndex: 0, toParentId: null });
    expect(moved.undoStack).toHaveLength(1);

    const noop = formBuilderReducer(state, { type: "MOVE_FIELD", fieldId: "b", toIndex: 1, toParentId: null });
    expect(noop).toBe(state);
  });
});
