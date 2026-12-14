"use client";

import { use } from "react";
import { ReportsShell } from "@/components/reports/reports-shell";

export default function ReportsLayout({
  params,
  children,
}: {
  params: Promise<{ accountCode: string; projectCode: string }>;
  children: React.ReactNode;
}) {
  const { accountCode, projectCode } = use(params);

  return (
    <ReportsShell accountCode={accountCode} projectCode={projectCode}>
      {children}
    </ReportsShell>
  );
}
