import { describe, expect, it } from "vitest";
import { isActiveRunStatus } from "./integration-sync-service";

describe("isActiveRunStatus", () => {
  it("treats a queued manual run as active, so the Sync Jobs page keeps polling it", () => {
    expect(isActiveRunStatus("queued")).toBe(true);
    expect(isActiveRunStatus("running")).toBe(true);
  });

  it("treats finished or missing runs as inactive", () => {
    for (const status of ["completed", "partial_failed", "failed", "abandoned", "", null, undefined]) {
      expect(isActiveRunStatus(status)).toBe(false);
    }
  });
});
