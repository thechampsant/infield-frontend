"use client";

import type { ReactNode } from "react";
import { ReportsShell } from "@/components/reports/reports-shell";

export default function WorkspaceReportsLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <ReportsShell baseUrl="/workspace/reports">{children}</ReportsShell>;
}
