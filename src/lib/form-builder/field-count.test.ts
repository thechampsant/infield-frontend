import { describe, expect, it } from "vitest";
import type { ComponentType } from "./types";
import { countFormFields, formatFieldCount, isQuestionField } from "./field-count";

const f = (type: ComponentType) => ({ type });

describe("countFormFields", () => {
  it("returns 0 for an empty form", () => {
    expect(countFormFields([])).toBe(0);
  });

  it("counts children of containers but not the containers", () => {
    // Section "Store Details" with 2 children + Add More block with 1 child
    const fields = [
      f("section-group"),
      f("alphanumeric"),
      f("short-text"),
      f("add-more-block"),
      f("number"),
      f("repeatable-group"),
    ];
    expect(countFormFields(fields)).toBe(3);
  });

  it("excludes display-only and logic blocks", () => {
    const fields = [f("dropdown"), f("divider"), f("info-label"), f("conditional-logic"), f("signature")];
    expect(countFormFields(fields)).toBe(2);
  });

  it("counts every data-collecting type", () => {
    const fields = [f("calculation"), f("list-view"), f("dependent-dropdown"), f("gps-location")];
    expect(countFormFields(fields)).toBe(4);
  });
});

describe("isQuestionField", () => {
  it("is false for containers and display blocks", () => {
    expect(isQuestionField(f("section-group"))).toBe(false);
    expect(isQuestionField(f("divider"))).toBe(false);
  });

  it("is true for input fields", () => {
    expect(isQuestionField(f("short-text"))).toBe(true);
  });
});

describe("formatFieldCount", () => {
  it("uses singular for one field", () => {
    expect(formatFieldCount([f("email")])).toBe("1 field");
  });

  it("uses plural otherwise", () => {
    expect(formatFieldCount([])).toBe("0 fields");
    expect(formatFieldCount([f("email"), f("phone")])).toBe("2 fields");
  });
});
