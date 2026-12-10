import type { LinkCheckResult } from "@/lib/api/report-config-service";

export type Tone = "good" | "warn" | "bad" | "muted";

/** One plain sentence about a link between two sources. */
export function describeLink(result: LinkCheckResult): { tone: Tone; text: string } {
  const share = result.sampled > 0 ? Math.round((result.matched / result.sampled) * 100) : 0;
  const slowNote = result.indexed ? "" : " This link may make the report slow.";
  switch (result.verdict) {
    case "ok":
      return {
        tone: "good",
        text: `Link works: ${result.matched.toLocaleString()} of the newest ${result.sampled.toLocaleString()} rows found a match (${share}%).${slowNote}`,
      };
    case "few":
      return {
        tone: "warn",
        text: `Only ${result.matched.toLocaleString()} of the newest ${result.sampled.toLocaleString()} rows found a match (${share}%). Most rows will have empty columns from the second source.${slowNote}`,
      };
    case "none":
      return {
        tone: "bad",
        text:
          result.withValue === 0
            ? "No row has a value in the chosen main field, so nothing can link. Pick another field."
            : `None of the newest ${result.sampled.toLocaleString()} rows found a match. These two fields don't hold the same values: pick other fields.`,
      };
    case "empty":
      return { tone: "muted", text: "The main source has no rows in this project yet, so the link can't be checked." };
    case "slow":
      return {
        tone: "warn",
        text: "The check ran out of time. This link will likely make the report very slow; pick fields that are indexed, like an ID.",
      };
  }
}

/** How full a column is in the rows the preview looked at. */
export function describeFill(filled: number, checked: number): { tone: Tone; label: string } {
  if (checked === 0) return { tone: "muted", label: "no rows" };
  if (filled === 0) return { tone: "bad", label: "empty" };
  const share = filled / checked;
  const label = `${filled.toLocaleString()} of ${checked.toLocaleString()}`;
  if (share < 0.2) return { tone: "warn", label };
  return { tone: "good", label };
}

/** The link to test, flipped for a right join so the side that keeps every row is checked. */
export function linkToCheck(input: {
  primarySourceKey: string;
  secondarySourceKey: string;
  joinType: "left" | "right" | "inner";
  primaryKeyField: string;
  secondaryKeyField: string;
}) {
  if (!input.primarySourceKey || !input.secondarySourceKey || !input.primaryKeyField || !input.secondaryKeyField) {
    return null;
  }
  if (input.joinType === "right") {
    return {
      primarySourceKey: input.secondarySourceKey,
      secondarySourceKey: input.primarySourceKey,
      primaryKeyField: input.secondaryKeyField,
      secondaryKeyField: input.primaryKeyField,
    };
  }
  return {
    primarySourceKey: input.primarySourceKey,
    secondarySourceKey: input.secondarySourceKey,
    primaryKeyField: input.primaryKeyField,
    secondaryKeyField: input.secondaryKeyField,
  };
}

const PREVIEW_KEYS = [
  "accessRoles",
  "dataDesignationIds",
  "primarySource",
  "secondarySource",
  "joinConfig",
  "dataScope",
  "selectedColumns",
  "calculatedFields",
  "filters",
  "dateFilter",
  "dynamicUdf",
  "sourceFilter",
  "enrichmentGroups",
  "outputSettings",
] as const;

/**
 * The parts of a report that change which rows and values the preview shows.
 * Name, description and status are left out: they don't change the rows, and an
 * empty name would not pass the server's checks for a saved report.
 */
export function draftPreviewConfig<T extends object>(payload: T): Partial<T> {
  const source = payload as Record<string, unknown>;
  const config: Record<string, unknown> = {};
  for (const key of PREVIEW_KEYS) {
    if (source[key] !== undefined && source[key] !== null) config[key] = source[key];
  }
  return config as Partial<T>;
}

/** Changes when the preview would show something different. */
export function previewSignature(payload: object): string {
  const config: Record<string, unknown> = { ...draftPreviewConfig(payload) };
  delete config.outputSettings;
  return JSON.stringify(config);
}
