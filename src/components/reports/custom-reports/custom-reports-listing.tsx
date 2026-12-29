"use client";

import Link from "next/link";
import { Eye, FileText } from "lucide-react";
import { useOptionalReportsShell } from "../reports-shell";

export function CustomReportsListing() {
  const shell = useOptionalReportsShell();
  if (shell?.customAvailabilityLoading) return (
    <div className="mx-auto flex max-w-6xl items-center justify-center rounded-xl border border-[#dde6f0] bg-white py-12">
      <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-[#1e5fa8]" />
    </div>
  );
  if (!shell?.customEnabled) return (
    <div className="mx-auto max-w-6xl rounded-xl border border-dashed border-[#c8d8eb] bg-white py-12 text-center text-sm text-[#3a5272]">No custom reports available for this project.</div>
  );
  return (
    <div className="mx-auto max-w-6xl grid gap-3.5">
      <Link href={`${shell.baseUrl}/custom/monthly-active-users`} className="group flex items-center gap-4 rounded-xl border border-[#dde6f0] bg-white p-4 shadow-[0_2px_8px_rgba(30,95,168,0.06)] transition hover:border-[#c8d8eb] hover:shadow-[0_4px_20px_rgba(30,95,168,0.12)]">
        <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg bg-[#f0f6ff] text-[#1e5fa8]"><FileText className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1">
          <h3 className="mb-1 truncate text-sm font-bold text-[#0c1929]">Monthly Active Users</h3>
          <p className="text-xs leading-5 text-[#3a5272]">USHA users active on the last day of the previous month.</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-lg border border-[#c8d8eb] bg-white px-3 py-2 text-xs font-bold text-[#3a5272] group-hover:bg-[#f7fafd]"><Eye className="h-4 w-4" />View</span>
      </Link>
    </div>
  );
}
