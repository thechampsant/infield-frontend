"use client";

import { use } from "react";
import { ReportViewPage } from "@/components/reports/report-view/report-view-page";

export default function WorkspaceViewReportPage({
  params,
}: {
  params: Promise<{ reportId: string }>;
}) {
  const { reportId } = use(params);

  return <ReportViewPage reportId={reportId} baseUrl="/workspace/reports" />;
}
