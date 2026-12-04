import { describe, it, expect } from "vitest";
import type { ApiUdfField } from "./form-builder-api";
import { mapFieldsToSaveSchemaPayload, mapUdfFieldToFrontend } from "./form-builder-mapper";
import { formBuilderReducer, initialFormBuilderState } from "./form-builder-reducer";
import type { FormBuilderState, FormField } from "./types";

function makeField(overrides: Partial<FormField> = {}): FormField {
  return {
    id: "docs",
    type: "file-upload",
    label: "Supporting Documents",
    helpText: "",
    parentId: null,
    order: 0,
    visibility: "always",
    visibilityRules: [],
    readOnly: false,
    prefillSource: null,
    prefillField: "",
    prefillCustomValue: "",
    required: "no",
    requiredRules: [],
    typeConfig: {},
    optionsSource: null,
    manualOptions: [],
    excelOptionsCount: 0,
    masterEntity: "",
    masterField: "",
    mappingParentField: "",
    dataSource: null,
    formula: "",
    formulaResultFormat: "number",
    sectionLabel: "",
    addMoreLabel: "",
    addMoreMin: 1,
    addMoreMax: 5,
    toggleOnLabel: "Yes",
    toggleOffLabel: "No",
    conditionAction: "show",
    conditionRules: [],
    ...overrides,
  };
}

function saveOne(field: FormField) {
  return mapFieldsToSaveSchemaPayload([field])[0];
}

function toApi(saved: ReturnType<typeof saveOne>): ApiUdfField {
  return { ...saved, status: true } as ApiUdfField;
}

describe("File Upload save mapping", () => {
  it("saves a new File Upload field with the canonical single-file config", () => {
    const saved = saveOne(makeField());

    expect(saved.type).toBe("FILE");
    expect(saved.config).toEqual({
      componentType: "FILE_UPLOAD",
      visibilityMode: "always",
      isReadOnly: false,
      validation: { requiredMode: "never" },
      multiple: false,
      maxCount: 1,
      maxFileSizeMB: 10,
      allowedExtensions: [],
    });
  });

  it("saves configured settings at the top level, not under validation", () => {
    const saved = saveOne(
      makeField({
        required: "always",
        typeConfig: {
          multiple: true,
          maxCount: 3,
          maxFileSizeMB: 10,
          allowedExtensions: ["pdf", "jpg", "png", "docx"],
          accept: [],
        },
      }),
    );

    expect(saved.required).toBe(true);
    expect(saved.config).toMatchObject({
      validation: { requiredMode: "always" },
      multiple: true,
      maxCount: 3,
      maxFileSizeMB: 10,
      allowedExtensions: ["pdf", "jpg", "png", "docx"],
    });
    expect(saved.config).not.toHaveProperty("accept");
    expect(saved.config.validation).toEqual({ requiredMode: "always" });
  });

  it("clamps out-of-range values and normalises extensions", () => {
    const saved = saveOne(
      makeField({
        typeConfig: {
          multiple: true,
          maxCount: 25,
          maxFileSizeMB: 80,
          allowedExtensions: ["PDF", ".png", "pdf"],
          accept: ["application/pdf"],
        },
      }),
    );

    expect(saved.config).toMatchObject({
      multiple: true,
      maxCount: 10,
      maxFileSizeMB: 50,
      allowedExtensions: ["pdf", "png"],
      accept: ["application/pdf"],
    });
  });
});

describe("File Upload load mapping", () => {
  it("converts legacy nested validation keys into canonical typeConfig", () => {
    const field = mapUdfFieldToFrontend({
      fieldKey: "permit",
      label: "Trade Permit",
      type: "FILE",
      required: false,
      order: 0,
      status: true,
      config: {
        componentType: "FILE_UPLOAD",
        validation: {
          requiredMode: "never",
          allowedExtensions: ["pdf", "jpg"],
          allowedMimeTypes: ["application/pdf"],
          maxFileSizeMB: 8,
          maxFileCount: 4,
        },
      },
    });

    expect(field.type).toBe("file-upload");
    expect(field.typeConfig).toEqual({
      multiple: true,
      maxCount: 4,
      maxFileSizeMB: 8,
      allowedExtensions: ["pdf", "jpg"],
      accept: ["application/pdf"],
    });
  });

  it("round-trips save → load → save without drift", () => {
    const original = makeField({
      required: "always",
      typeConfig: { multiple: true, maxCount: 3, maxFileSizeMB: 5, allowedExtensions: ["pdf", "docx"] },
    });

    const firstSave = saveOne(original);
    const loaded = mapUdfFieldToFrontend(toApi(firstSave));
    const secondSave = saveOne(loaded);

    expect(loaded.typeConfig).toEqual({
      multiple: true,
      maxCount: 3,
      maxFileSizeMB: 5,
      allowedExtensions: ["pdf", "docx"],
    });
    expect(secondSave).toEqual(firstSave);
  });

  it("does not resurrect a removed extension from a stale nested list", () => {
    const loaded = mapUdfFieldToFrontend({
      fieldKey: "docs",
      label: "Docs",
      type: "FILE",
      required: false,
      order: 0,
      status: true,
      config: {
        componentType: "FILE_UPLOAD",
        allowedExtensions: ["pdf", "png"],
        validation: { requiredMode: "never", allowedExtensions: ["pdf", "png"] },
      },
    });
    const edited = { ...loaded, typeConfig: { ...loaded.typeConfig, allowedExtensions: ["pdf"] } };

    const reloaded = mapUdfFieldToFrontend(toApi(saveOne(edited)));

    expect(reloaded.typeConfig.allowedExtensions).toEqual(["pdf"]);
  });
});

describe("other field types are unchanged", () => {
  it("keeps the dropdown multiple flag on save and load", () => {
    const saved = saveOne(
      makeField({ id: "pick", type: "multi-select", typeConfig: { multiple: true }, manualOptions: ["A", "B"], optionsSource: "manual" }),
    );
    expect(saved.type).toBe("SELECT");
    expect(saved.config.multiple).toBe(true);
    expect(saved.config.validation).toEqual({ multiple: true, requiredMode: "never" });

    const loaded = mapUdfFieldToFrontend(toApi(saved));
    expect(loaded.typeConfig.multiple).toBe(true);
  });

  it("keeps the image-capture source and count mapping", () => {
    const saved = saveOne(
      makeField({ id: "photo", type: "image-capture", typeConfig: { captureMode: "gallery", maxPhotos: 3 } }),
    );

    expect(saved.type).toBe("IMAGE");
    expect(saved.config).toMatchObject({ source: "Gallery", multiple: true, maxCount: 3 });
    expect(saved.config).not.toHaveProperty("allowedExtensions");
  });
});

describe("new File Upload field default", () => {
  it("starts as a single file with any extension", () => {
    const state: FormBuilderState = {
      ...initialFormBuilderState,
      activeConfigId: "c1",
      configurations: [
        {
          id: "c1",
          name: "Store Audit",
          designations: [],
          editPermission: "editable",
          editWindow: "custom-hours",
          editWindowHours: 0,
          fields: [],
          status: "draft",
          createdAt: "",
          updatedAt: "",
        },
      ],
    };

    const next = formBuilderReducer(state, { type: "ADD_FIELD", componentType: "file-upload" });
    const field = next.configurations[0].fields[0];

    expect(field.typeConfig).toEqual({ multiple: false, maxCount: 1, maxFileSizeMB: 10, allowedExtensions: [] });
    expect(saveOne(field).config).toMatchObject({ multiple: false, maxCount: 1, allowedExtensions: [] });
  });
});

describe("component settings through publish and reopen", () => {
  it("retains manual, imported, master and mapping option sources", () => {
    const imported = makeField({ type: "dropdown", optionsSource: "excel", excelOptions: ["001", "A, B"] });
    const restored = mapUdfFieldToFrontend(saveOne(imported));
    expect(restored).toMatchObject({ optionsSource: "excel", excelOptionsCount: 2, excelOptions: imported.excelOptions });
    for (const type of ["from-master", "from-mapping"] as const) {
      const entity = type === "from-master" ? "store-master" : "store-mapping";
      const field = makeField({ type: "multi-select", optionsSource: type, masterEntity: entity, displayColumns: ["Store Code", "City"] });
      expect(mapUdfFieldToFrontend(saveOne(field))).toMatchObject({ optionsSource: type, masterEntity: entity, displayColumns: field.displayColumns });
    }
  });

  it("publishes and reopens a custom hierarchy and a table with typed columns", () => {
    const data = { source: "custom" as const, customName: "Geography", headers: ["State", "City"], rows: [["Karnataka", "Bengaluru"]],
      chainLevels: ["State", "City"], filterColumns: ["State"], readOnlyColumns: ["City"],
      editableColumns: [{ name: "Qty", type: "number" as const, required: true, min: 0, max: 100 }] };
    const hierarchy = saveOne(makeField({ type: "dependent-dropdown", dataSource: { ...data, mode: "hierarchy" } }));
    expect(hierarchy.type).toBe("SELECT");
    expect(mapUdfFieldToFrontend(hierarchy).dataSource).toMatchObject(data);
    const table = saveOne(makeField({ type: "list-view", dataSource: { ...data, mode: "table" } }));
    expect(table.type).toBe("REPEATABLE_GROUP");
    expect(table.config.fields[1]).toMatchObject({ label: "Qty", type: "NUMBER", required: true, config: { validation: { minValue: 0, maxValue: 100 } } });
    expect(mapUdfFieldToFrontend(table).dataSource).toMatchObject(data);
  });

  it("keeps the parent of an existing linked dropdown on republish", () => {
    const legacy = { fieldKey: "child", label: "City", type: "CASCADING_SELECT", order: 1, status: true, required: false,
      config: { componentType: "DEPENDENT_DROPDOWN", dependsOn: "state", options: [{ value: "LA", parentValue: "CA" }] } };
    const field = mapUdfFieldToFrontend(legacy);
    expect(field.dataSource?.mode).toBe("linked");
    expect(saveOne(field)).toMatchObject({ type: "CASCADING_SELECT", config: legacy.config });
  });

  it("compiles calculation references and SUM to native formula tokens", () => {
    const qty = makeField({ id: "qty", type: "number", label: "Qty" });
    const field = makeField({ id: "amount", type: "calculation", order: 1, formula: "SUM({Qty} × 2, 3)", formulaResultFormat: "currency" });
    const saved = mapFieldsToSaveSchemaPayload([qty, field])[1];
    expect(saved.type).toBe("FORMULA");
    expect(saved.config.expression).toEqual([{ type: "paren", paren: "OPEN" }, { type: "field", fieldKey: "qty" },
      { type: "operator", operator: "MULTIPLY" }, { type: "constant", value: 2 }, { type: "operator", operator: "ADD" },
      { type: "constant", value: 3 }, { type: "paren", paren: "CLOSE" }]);
    expect(mapUdfFieldToFrontend(saved)).toMatchObject({ formula: field.formula, formulaResultFormat: "currency" });
    expect(() => saveOne(field)).toThrow("unique numeric field");
  });

  it("publishes block targets, operators and conditional requirements", () => {
    const rule = { id: "r", sourceFieldId: "tier", operator: "contains" as const, value: "Gold" };
    const fields = [makeField({ id: "tier", type: "dropdown" }),
      makeField({ id: "logic", order: 1, type: "conditional-logic", conditionAction: "hide", conditionRules: [rule] }),
      makeField({ id: "sign", order: 2, type: "signature", required: "conditional", requiredRules: [rule], typeConfig: { signatureFormat: "jpeg" } })];
    const [, logic, signature] = mapFieldsToSaveSchemaPayload(fields);
    expect(logic.config.conditionGroups[0].targetFieldIds).toEqual(["sign"]);
    expect(mapUdfFieldToFrontend(logic)).toMatchObject({ conditionAction: "hide", conditionRules: [{ sourceFieldId: "tier", operator: "contains" }] });
    expect(signature.config).toMatchObject({ signatureMode: true, format: "jpeg" });
    expect(mapUdfFieldToFrontend(signature)).toMatchObject({ required: "conditional", requiredRules: [rule] });
  });

  it.each([
    ["geo-fencing", { radiusMeters: 200, latLongSource: "user-master" }],
    ["phone", { countryCode: "+91" }], ["number", { allowDecimals: false }],
    ["gps-location", { accuracyMeters: 15 }], ["image-capture", { watermark: true }],
    ["barcode-qr", { codeType: "qr", barcodeMaster: "product-master", validateAgainstMaster: true }],
  ] as const)("restores %s settings", (type, typeConfig) => {
    expect(mapUdfFieldToFrontend(saveOne(makeField({ type, typeConfig }))).typeConfig).toMatchObject(typeConfig);
  });

  it("retains instruction text and repeat controls", () => {
    expect(mapUdfFieldToFrontend(saveOne(makeField({type: "info-label", content: "Count every shelf."}))).content).toBe("Count every shelf.");
    expect(mapUdfFieldToFrontend(saveOne(makeField({type: "add-more-block", addMoreMin: 0, addMoreMax: 8, addMoreLabel: "+ Add shelf"}))))
      .toMatchObject({ addMoreMin: 0, addMoreMax: 8, addMoreLabel: "+ Add shelf" });
  });
});
