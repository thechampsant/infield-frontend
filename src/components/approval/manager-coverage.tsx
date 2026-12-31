"use client";
import { useEffect, useMemo, useState } from "react";
import { approverMappingService } from "@/lib/api/approver-mapping-service";
import { projectUsersService } from "@/lib/api/project-users-service";
import { downloadCoverage } from "@/lib/approval/coverage-workbook";
import type { Rules } from "@/lib/approval/manager-rules";
import type { ToastState } from "@/components/accounts/if2-toast";
import styles from "./manager-editor.module.css";

type Users = Awaited<ReturnType<typeof projectUsersService.listAllByProject>>;
type Person = Pick<
  Users[number],
  "backendId" | "designationId" | "designation" | "id" | "name" | "status" | "employeeCode" | "reporteeIds" | "manager2Id"
>;
const categories = ["Both mapped", "L1 only", "L2 only", "Neither"] as const;
export function coverage(
  users: Person[],
  designations: string[],
  configuration: string,
  source: "VISIT" | "REPORTEE_MAP" | ReadonlyMap<string, string> = "VISIT",
) {
  const selected = new Set(designations);
  const active = new Map(
    users.filter((u) => u.status === "active" && u.backendId).map((u) => [u.backendId, u]),
  );
  // Claims follow two reporting links unless an independent uploaded L2 is selected.
  const direct = new Map<string, Person | null>();
  for (const manager of active.values()) {
    for (const id of new Set(manager.reporteeIds)) {
      if (manager.backendId !== id) direct.set(id, direct.has(id) ? null : manager);
    }
  }
  return [...active.values()]
    .filter((u) => u.designationId && selected.has(u.designationId))
    .map((u) => {
      const first = direct.get(u.backendId);
      const secondId = source === "VISIT" ? u.manager2Id :
        source === "REPORTEE_MAP" ? first && direct.get(first.backendId)?.backendId : source.get(u.backendId);
      const second = secondId ? active.get(secondId) : undefined;
      const l2 = second !== u && second !== first ? second : undefined;
      return [
        u.name,
        u.employeeCode || u.id,
        u.designation,
        configuration,
        first?.name ?? "",
        l2?.name ?? "",
        first ? (l2 ? categories[0] : categories[1]) : l2 ? categories[2] : categories[3],
      ];
    });
}

export function summarizeCoverage(rows: string[][], rules?: Rules) {
  const counts = [0, 0, 0, 0];
  const gaps = rows.filter(row => {
    const index = categories.indexOf(row[6] as typeof categories[number]);
    counts[index]++;
    return index !== 0;
  });
  // Each category is disjoint, so an employee missing both managers is counted once.
  let blocked = 0;
  if (rules?.projectAdminEscalationEnabled === false && rules.levels.length) {
    const [first, second] = rules.levels;
    const blockFirst = first.missingApproverAction === "BLOCK_SUBMISSION";
    const blockSecond = second?.missingApproverAction === "BLOCK_SUBMISSION";
    if (blockSecond) blocked += counts[1];
    if (blockFirst || (!second && rules.allLevelsSkippedAction === "BLOCK_SUBMISSION")) blocked += counts[2];
    if (blockFirst || blockSecond || rules.allLevelsSkippedAction === "BLOCK_SUBMISSION") blocked += counts[3];
  }
  return { counts, gaps, blocked };
}

interface CoverageProps {
  projectId: string;
  configuration: string;
  designations: string[];
  rules?: Rules;
  visit?: boolean;
  onNotify: (toast: ToastState) => void;
}

export function ManagerCoverage(props: CoverageProps) {
  const [revision, setRevision] = useState(0);
  return (
    <section className={styles.coverageBox} aria-label="Approver coverage">
      <strong>Approver coverage</strong>
      {!props.projectId || !props.designations.some(Boolean) ? (
        <p>Select a designation to check its active employees against the selected approval sources.</p>
      ) : (
        <CoverageView key={[props.projectId, props.rules?.levels[1]?.approverSource, revision].join(":")} {...props}
          refresh={() => setRevision(value => value + 1)} />
      )}
    </section>
  );
}

function CoverageView({
  projectId, configuration, designations, rules, visit, onNotify, refresh,
}: CoverageProps & { refresh: () => void }) {
  const uploaded = !visit && rules?.levels[1]?.approverSource === "APPROVER_MAPPING";
  const [data, setData] = useState<{ users: Users; mappings?: Map<string, string> } | null>();
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      projectUsersService.listAllByProject(projectId),
      uploaded ? approverMappingService.uploadedL2(projectId, controller.signal) : undefined,
    ]).then(
      ([users, mappings]) => { if (!controller.signal.aborted) setData({ users, mappings }); },
      () => { if (!controller.signal.aborted) setData(null); },
    );
    return () => controller.abort();
  }, [projectId, uploaded]);

  const rows = useMemo(() => coverage(data?.users ?? [], designations, configuration,
    data?.mappings ?? (visit ? "VISIT" : "REPORTEE_MAP")), [data, designations, configuration, visit]);
  const { counts, gaps, blocked } = useMemo(() => summarizeCoverage(rows, rules), [rows, rules]);
  if (data === undefined) return <p role="status">Checking approver coverage…</p>;
  if (!data) return (
    <div role="alert">
      <p>Could not load approver coverage.</p>
      <button type="button" onClick={refresh}>Try again</button>
    </div>
  );

  async function exportList() {
    setExporting(true);
    try {
      await downloadCoverage(gaps);
      onNotify({ type: "success", message: "Coverage list exported · employees with no L1, no L2 or neither" });
    } catch {
      onNotify({ type: "error", message: "Could not export approver coverage. Try again." });
    } finally {
      setExporting(false);
    }
  }
  return (
    <>

      {uploaded && <p>L1 from Reportee Map · L2 from Approver Mapping</p>}
      <dl className={styles.coverage} aria-live="polite">
        {categories.map((category, index) => (
          <div key={category}>
            <dt>{index === 0 ? "L1 and L2 mapped" : category}</dt>
            <dd>{counts[index].toLocaleString("en-IN")}</dd>
          </div>
        ))}
      </dl>
      <div role="status">
        {!rows.length ? "No active employees in the selected designations." :
          !gaps.length ? "Every active employee has both managers mapped." :
          <p>{gaps.length} of {rows.length} active employees missing L1, L2 or both.</p>}
        {blocked > 0 && (
          <p className={styles.warn}>These rules would block {blocked} {blocked === 1 ? "employee" : "employees"} from submitting a claim.</p>
        )}
      </div>
      <div className={styles.exports}>
        <button type="button" disabled={exporting} onClick={refresh}>Refresh</button>
        <button type="button" disabled={exporting || !gaps.length} onClick={exportList}>
          {exporting ? "Exporting…" : "Export list"}
        </button>
      </div>
    </>
  );
}
