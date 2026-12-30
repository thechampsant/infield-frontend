"use client";

import { useEffect, useState } from "react";
import { visitConfigService, type VisitConfigDocument } from "@/lib/api/visit-config-service";

const distanceMethods: Record<string, string> = {
  google_api_random: "Google API — Random",
  google_api_breadcrumb: "Google API — Breadcrumb",
};

export function visitClaimRows(config: VisitConfigDocument, finance?: string) {
  const { perKmRate, multiplicationFactor } = config.reimbursementConfig;
  const cap = config.claimDistanceCapping;
  const method = config.distanceConfig.calculationMethod;
  const workflow = config.approvalWorkflow;
  const levels = workflow.levels.map(level => `L${level.level}`);
  if (finance) levels.push("V5 Finance");
  const attempts = workflow.maximumResubmissionAttempts ?? 0;
  return [
    ["Rate and distance", `₹${perKmRate.toFixed(2)}/km × ${multiplicationFactor.toFixed(2)} · ${distanceMethods[method] || method || "Distance method unavailable"}`],
    ["Maximum claimable distance per day", cap.isEnabled && cap.maxDistanceKm > 0
      ? `${cap.maxDistanceKm} km (₹${(cap.maxDistanceKm * perKmRate * multiplicationFactor).toFixed(2)})` : "No daily cap"],
    ["Resubmission after rejection", `${attempts} ${attempts === 1 ? "attempt" : "attempts"}`],
    ["Approval", workflow.isEnabled && workflow.levels.length ? levels.join(" → ") : "Off"],
  ];
}

function VisitSettings({ projectId, designationId, finance }: { projectId: string; designationId: string; finance?: string }) {
  const [config, setConfig] = useState<VisitConfigDocument | null>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    visitConfigService.getConfig(projectId, designationId)
      .then(value => { if (current) setConfig(value); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [projectId, designationId]);

  if (failed) return <p role="alert">Unable to load Visit settings for this designation.</p>;
  if (config === undefined) return <p role="status">Loading Visit settings…</p>;
  if (!config?.isModuleEnabled || config.daySummaryMode === "od_visit" ||
      !config.reimbursementConfig.isEnabled || !config.daySummaryEnabled) {
    return <p>Visit claims are off for this designation.</p>;
  }
  return <dl className="claims-paEscalation__rulesList">
    {visitClaimRows(config, finance).map(([label, value]) => (
      <div className="claims-paEscalation__ruleCard" key={label}>
        <dt className="claims-paEscalation__ruleBody"><strong>{label}</strong></dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>;
}

export function VisitClaimSummary({ projectId, designationIds, names, finance }: {
  projectId: string; designationIds: string[]; names: Map<string, string>; finance?: string;
}) {
  const [selected, setSelected] = useState("");
  const id = designationIds.includes(selected) ? selected : designationIds[0];
  if (!id) return <p>Select an applicable designation to see its Visit settings.</p>;
  return <>
    <label className="claims-field">
      <span>Visit settings for</span>
      <select className="form-input" value={id} onChange={event => setSelected(event.target.value)}>
        {designationIds.map(value => <option key={value} value={value}>{names.get(value) ?? value}</option>)}
      </select>
    </label>
    <VisitSettings key={projectId + id} projectId={projectId} designationId={id} finance={finance} />
  </>;
}
