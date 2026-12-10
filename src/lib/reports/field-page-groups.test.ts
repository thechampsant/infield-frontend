import { describe, expect, it } from "vitest";
import { groupFieldsByPage, isRawVisitField, OTHER_FIELDS_GROUP } from "./field-page-groups";

describe("groupFieldsByPage", () => {
  it("keeps a flat list when no field is on a page", () => {
    const fields: Array<{ fieldKey: string; pageName?: string }> = [{ fieldKey: "a" }, { fieldKey: "b" }];
    expect(groupFieldsByPage(fields)).toEqual([{ name: null, fields }]);
  });

  it("groups by page in visit order, with other fields last", () => {
    const groups = groupFieldsByPage([
      { fieldKey: "checkInTime" },
      { fieldKey: "udf.hmg", pageName: "Store Check Out", pageOrder: 3 },
      { fieldKey: "udf.field_20", pageName: "OFR Information", pageOrder: 2 },
      { fieldKey: "udf.field_6", pageName: "Store Check In", pageOrder: 1 },
      { fieldKey: "udf.field_1", pageName: "Any page", pageOrder: Number.MAX_SAFE_INTEGER },
      { fieldKey: "udf.field_20_copy", pageName: "OFR Information", pageOrder: 2 },
    ]);

    expect(groups.map((group) => group.name)).toEqual([
      "Store Check In",
      "OFR Information",
      "Store Check Out",
      "Any page",
      OTHER_FIELDS_GROUP,
    ]);
    expect(groups[1].fields.map((field) => field.fieldKey)).toEqual(["udf.field_20", "udf.field_20_copy"]);
  });
});

describe("isRawVisitField", () => {
  it("hides raw visit storage only on visit reports", () => {
    expect(isRawVisitField("tabData", "VISITS")).toBe(true);
    expect(isRawVisitField("tabStatus", "VISITS")).toBe(true);
    expect(isRawVisitField("tabData", "FORM_BUILDER")).toBe(false);
    expect(isRawVisitField("checkInTime", "VISITS")).toBe(false);
  });
});
