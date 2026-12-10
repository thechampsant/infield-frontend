import { describe, expect, it } from "vitest";
import { builtInDetails, joinTypeNote, knownLinkLabel, linkFieldOptions, suggestLink } from "./source-links";

const visitFields = [
  { fieldKey: "_id", displayName: "ID (_id)" },
  { fieldKey: "userId", displayName: "User Id" },
  { fieldKey: "storeId", displayName: "Store Id" },
  { fieldKey: "createdBy", displayName: "Created By" },
  { fieldKey: "tabData", displayName: "Tab Data" },
  { fieldKey: "udf.store_id", displayName: "Store" },
  { fieldKey: "userMaster.employeeId", displayName: "Employee Login ID", valueKind: "computed" },
  { fieldKey: "mappedStore.storeCode", displayName: "Mapped Store Code", valueKind: "computed" },
  { fieldKey: "visitPage.abc.field_1", displayName: "Store Check In - Facade" },
];
const masterFields = [{ fieldKey: "_id" }, { fieldKey: "employeeId" }];

describe("suggestLink", () => {
  it("links to the employee and store master lists by their ID", () => {
    expect(suggestLink("VISITS", "USER_MASTER", visitFields, masterFields)).toEqual({
      joinType: "left",
      primaryKeyField: "userId",
      secondaryKeyField: "_id",
      label: "Linked by employee",
    });
    expect(suggestLink("VISITS", "STORE_MASTER", visitFields, masterFields)?.label).toBe("Linked by store");
  });

  it("never guesses a link between two activity sources, which would repeat rows", () => {
    expect(suggestLink("VISITS", "ATTENDANCE", visitFields, [{ fieldKey: "userId" }])).toBeNull();
  });

  it("does not suggest a link the main source has no field for", () => {
    expect(suggestLink("USER_MASTER", "STORE_MASTER", [{ fieldKey: "_id" }], masterFields)).toBeNull();
  });
});

describe("knownLinkLabel", () => {
  it("names a saved link that follows a known rule, and nothing else", () => {
    expect(knownLinkLabel("USER_MASTER", { joinType: "left", primaryKeyField: "userId", secondaryKeyField: "_id" })).toBe(
      "Linked by employee",
    );
    expect(knownLinkLabel("USER_MASTER", { joinType: "left", primaryKeyField: "_id", secondaryKeyField: "_id" })).toBeNull();
    expect(knownLinkLabel("USER_MASTER", null)).toBeNull();
  });
});

describe("joinTypeNote", () => {
  it("explains saved right and inner joins, and says nothing for the default", () => {
    expect(joinTypeNote("left", "Attendance")).toBeNull();
    expect(joinTypeNote(undefined, "Attendance")).toBeNull();
    expect(joinTypeNote("right", "Attendance")).toContain("Every Attendance row is kept");
    expect(joinTypeNote("inner", "Attendance")).toContain("Only rows that find a match");
  });
});

describe("linkFieldOptions", () => {
  it("offers IDs and codes stored on the row, not computed or form-page fields", () => {
    expect(linkFieldOptions(visitFields, "").map((field) => field.fieldKey)).toEqual(["_id", "userId", "storeId", "udf.store_id"]);
  });

  it("always keeps the field a saved report already uses", () => {
    const fields = [{ fieldKey: "_id" }, { fieldKey: "isActive", displayName: "Is Active" }];
    expect(linkFieldOptions(fields, "isActive").map((field) => field.fieldKey)).toEqual(["isActive", "_id"]);
    expect(linkFieldOptions(fields, "gone.field").map((field) => field.fieldKey)).toEqual(["gone.field", "_id"]);
  });
});

describe("builtInDetails", () => {
  it("reads which details the source already brings", () => {
    expect(builtInDetails(visitFields)).toEqual({ employee: true, store: true });
    expect(builtInDetails([{ fieldKey: "userMaster.fullName" }])).toEqual({ employee: true, store: false });
    expect(builtInDetails([{ fieldKey: "_id" }])).toEqual({ employee: false, store: false });
  });
});
