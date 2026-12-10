import { describe, expect, it } from "vitest";
import { describeFill, describeLink, draftPreviewConfig, linkToCheck, previewSignature } from "./draft-preview";

describe("describeLink", () => {
  it("says a link works, with the share that matched", () => {
    const result = describeLink({ verdict: "ok", sampled: 1000, withValue: 1000, matched: 982, indexed: true });
    expect(result.tone).toBe("good");
    expect(result.text).toContain("982 of the newest 1,000 rows");
    expect(result.text).toContain("98%");
    expect(result.text).not.toContain("slow");
  });

  it("tells the user to pick other fields when nothing matches", () => {
    expect(describeLink({ verdict: "none", sampled: 1000, withValue: 1000, matched: 0, indexed: false }).text).toContain(
      "pick other fields",
    );
    expect(describeLink({ verdict: "none", sampled: 1000, withValue: 0, matched: 0, indexed: true }).text).toContain(
      "No row has a value",
    );
  });

  it("warns about a link without an index", () => {
    const result = describeLink({ verdict: "ok", sampled: 1000, withValue: 1000, matched: 900, indexed: false });
    expect(result.text).toContain("slow");
  });

  it("explains a check that ran out of time", () => {
    expect(describeLink({ verdict: "slow", sampled: 0, withValue: 0, matched: 0, indexed: false }).tone).toBe("warn");
  });
});

describe("describeFill", () => {
  it("flags empty and nearly empty columns", () => {
    expect(describeFill(0, 1107)).toEqual({ tone: "bad", label: "empty" });
    expect(describeFill(167, 1107)).toEqual({ tone: "warn", label: "167 of 1,107" });
    expect(describeFill(1107, 1107)).toEqual({ tone: "good", label: "1,107 of 1,107" });
    expect(describeFill(0, 0).tone).toBe("muted");
  });
});

describe("linkToCheck", () => {
  const base = { primarySourceKey: "VISITS", secondarySourceKey: "ATTENDANCE", primaryKeyField: "userId", secondaryKeyField: "user" };

  it("waits until both sides and both fields are chosen", () => {
    expect(linkToCheck({ ...base, joinType: "left", secondaryKeyField: "" })).toBeNull();
  });

  it("checks from the side that keeps every row", () => {
    expect(linkToCheck({ ...base, joinType: "left" })).toEqual({
      primarySourceKey: "VISITS",
      secondarySourceKey: "ATTENDANCE",
      primaryKeyField: "userId",
      secondaryKeyField: "user",
    });
    expect(linkToCheck({ ...base, joinType: "right" })).toEqual({
      primarySourceKey: "ATTENDANCE",
      secondarySourceKey: "VISITS",
      primaryKeyField: "user",
      secondaryKeyField: "userId",
    });
  });
});

describe("previewSignature", () => {
  it("ignores the report name but not the columns", () => {
    const payload = { reportName: "A", primarySource: { sourceKey: "VISITS" }, selectedColumns: [{ fieldKey: "a" }] };
    expect(previewSignature({ ...payload, reportName: "B" })).toBe(previewSignature(payload));
    expect(previewSignature({ ...payload, selectedColumns: [{ fieldKey: "b" }] })).not.toBe(previewSignature(payload));
  });
});

describe("draftPreviewConfig", () => {
  it("sends only what changes the rows, and drops empty parts", () => {
    expect(
      draftPreviewConfig({
        projectId: "p",
        reportName: "",
        status: "draft",
        accessRoles: ["d1"],
        primarySource: { sourceKey: "VISITS" },
        joinConfig: null,
        selectedColumns: [],
      }),
    ).toEqual({ accessRoles: ["d1"], primarySource: { sourceKey: "VISITS" }, selectedColumns: [] });
  });
});
