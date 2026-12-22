"use client";
import { useState } from "react";
import { projectUsersService } from "@/lib/api/project-users-service";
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
) {
  const active = new Map(
    users.filter((u) => u.status === "active" && u.backendId).map((u) => [u.backendId, u]),
  );
  // L1 is stored on the direct manager. L2 is stored on the employee, even without L1.
  const direct = new Map<string, Person | null>();
  for (const manager of active.values()) {
    for (const id of new Set(manager.reporteeIds)) {
      if (manager.backendId !== id) direct.set(id, direct.has(id) ? null : manager);
    }
  }
  return [...active.values()]
    .filter((u) => u.designationId && designations.includes(u.designationId))
    .map((u) => {
      const first = direct.get(u.backendId);
      const second = u.manager2Id ? active.get(u.manager2Id) : undefined;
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
async function fetchCoverage(project: string, designations: string[], config: string) {
  const users = await projectUsersService.listAllByProject(project);
  return coverage(users, designations, config);
}
function download(rows: string[][]) {
  // SpreadsheetML string cells keep employee codes intact and never evaluate formulas.
  const escape = (s: string) =>
    s
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  const table = [
    ["Employee", "Code", "Designation", "Configuration", "L1", "L2", "Status"],
    ...rows,
  ]
    .map(
      (row) =>
        "<Row>" +
        row.map((v) => '<Cell><Data ss:Type="String">' + escape(v) + "</Data></Cell>").join("") +
        "</Row>",
    )
    .join("");
  const xml =
    '<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Coverage gaps"><Table>' +
    table +
    "</Table></Worksheet></Workbook>";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([xml], { type: "application/vnd.ms-excel" }));
  a.download = "approver-coverage.xml";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function ManagerCoverage(props: {
  projectId: string;
  configuration: string;
  designations: string[];
}) {
  return <CoverageView key={JSON.stringify(props)} {...props} />;
}
function CoverageView({
  projectId,
  configuration,
  designations,
}: {
  projectId: string;
  configuration: string;
  designations: string[];
}) {
  const [rows, setRows] = useState<string[][]>();
  const [busy, setBusy] = useState(false);
  const [status, message] = useState("");
  async function refresh() {
    setBusy(true);
    setRows(undefined);
    message("");
    try {
      setRows(await fetchCoverage(projectId, designations, configuration));
    } catch {
      message("Could not load the full Reportee Map. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.panel}>
      <h3>Approver coverage</h3>
      <p>
        Check active employees in the selected designations. Manager 1 and Manager 2 are read
        independently from the Reportee Map. An inactive manager, self-mapping or repeated L2 counts as missing.
      </p>
      <button type="button" disabled={busy || !designations.some(Boolean)} onClick={refresh}>
        {busy ? "Checking…" : "Check coverage"}
      </button>
      {rows && (
        <>
          <dl className={styles.coverage} aria-live="polite">
            {categories.map(category => (
              <div key={category}>
                <dt>{category}</dt>
                <dd>{rows.filter(row => row[6] === category).length}</dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            onClick={() => {
              download(rows.filter((row) => row[6] !== categories[0]));
              message("Exported employees missing L1, L2 or both.");
            }}
          >
            Export missing mappings for Excel
          </button>
        </>
      )}
      <span role="status">{status}</span>
    </section>
  );
}
