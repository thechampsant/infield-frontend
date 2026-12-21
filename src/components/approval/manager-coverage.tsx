"use client";
import { useState } from "react";
import { projectUsersService } from "@/lib/api/project-users-service";
import { userReporteeMappingService as mappings } from "@/lib/api/user-reportee-mapping-service";
import styles from "./manager-editor.module.css";

type Users = Awaited<ReturnType<typeof projectUsersService.listAllByProject>>;
type Person = Pick<
  Users[number],
  "backendId" | "designationId" | "designation" | "id" | "name" | "status" | "employeeCode"
>;
const categories = ["Both mapped", "L1 only", "L2 only", "Neither"] as const;
export function coverage(
  users: Person[],
  designations: string[],
  edges: Map<string, string[]>,
  configuration: string,
) {
  const active = new Map(
    users.filter((u) => u.status === "active" && u.backendId).map((u) => [u.backendId, u]),
  );
  const manager = (id: string) => {
    const ids = edges.get(id);
    return ids?.length === 1 && ids[0] !== id ? active.get(ids[0]) : undefined;
  };
  return [...active.values()]
    .filter((u) => u.designationId && designations.includes(u.designationId))
    .map((u) => {
      const first = manager(u.backendId!);
      const second = first?.backendId ? manager(first.backendId) : undefined;
      const l2 = second && second.backendId !== u.backendId && second !== first ? second : undefined;
      return [
        u.name,
        u.employeeCode || u.id,
        u.designation,
        configuration,
        first?.name ?? "",
        l2?.name ?? "",
        first ? (l2 ? categories[0] : categories[1]) : categories[3],
      ];
    });
}
async function fetchCoverage(project: string, designations: string[], config: string) {
  const users = await projectUsersService.listAllByProject(project);
  const edges = new Map<string, string[]>();
  // The paged mapping summaries only include sample names. Load IDs for mapped managers.
  for (let page = 1; ; page++) {
    const result = await mappings.listPage(project, page, 100, undefined, "mapped", "active");
    for (let i = 0; i < result.data.length; i += 4) {
      await Promise.all(
        result.data.slice(i, i + 4).map(async (m) => {
          for (const id of await mappings.getMappedReporteeIds(project, m.userId)) {
            edges.set(id, [...(edges.get(id) ?? []), m.userId]);
          }
        }),
      );
    }
    if (page >= result.meta.totalPages) break;
  }
  return coverage(users, designations, edges, config);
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
    ["Employee", "Code", "Designation", "Configuration", "L1", "L2 (inferred)", "Status"],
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
      <h3>Approver coverage · Hierarchy estimate</h3>
      <p>
        Active users in the selected designations. L2 is inferred from L1’s manager. The current map cannot
        identify L2-only employees. Ambiguous mappings count as missing.
      </p>
      <button type="button" disabled={busy || !designations.some(Boolean)} onClick={refresh}>
        {busy ? "Checking…" : "Check coverage"}
      </button>
      {rows && (
        <>
          <p>
            {categories
              .map(
                (c, i) => c + ": " + (i === 2 ? "unavailable" : rows.filter((row) => row[6] === c).length),
              )
              .join(" · ")}
          </p>
          <button
            type="button"
            onClick={() => {
              download(rows.filter((row) => row[6] !== categories[0]));
              message("Coverage gaps exported for Excel.");
            }}
          >
            Export list · Excel XML
          </button>
        </>
      )}
      <span role="status">{status}</span>
    </section>
  );
}
