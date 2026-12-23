import type { DisplayField } from "@/lib/api/inbox-service";

export function inboxRulesLabel(value: unknown): string {
  return typeof value === "string" ? value.replace(/^rules\s*:\s*/i, "").trim() : "";
}

export function isVisibleInboxField(key: string, value: unknown): boolean {
  if (key === "rulesLabel") return Boolean(inboxRulesLabel(value));
  return key !== "resubmissionMetadataVersion" && key !== "rootRequestId" && (key !== "reApplied" || value === "Yes");
}

/** Workspace inbox uses resolved fields rather than module field definitions. */
export function inboxSubmissionFields(
  fields: DisplayField[],
  moduleData: Record<string, unknown>,
): DisplayField[] {
  const rules = inboxRulesLabel(moduleData.rulesLabel);
  const visible = fields.filter(field => {
    const label = field.label.replace(/[^a-z]/gi, "").toLowerCase();
    if (rules && (label === "rules" || label === "ruleslabel")) return false;
    return label !== "resubmissionmetadataversion" && label !== "rootrequestid" && label !== "reapplied";
  });
  if (rules) visible.push({ label: "Rules", value: rules, fullWidth: true });
  if (moduleData.reApplied === "Yes") visible.push({ label: "Re-Applied", value: "Yes" });
  return visible;
}
