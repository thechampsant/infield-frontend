"use client";

import { AlertTriangle, CheckCircle2, Loader2, XCircle } from "lucide-react";
import type { LinkCheckResult } from "@/lib/api/report-config-service";
import { describeLink, type Tone } from "@/lib/reports/draft-preview";

export type LinkCheckState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "done"; result: LinkCheckResult }
  | { status: "error"; message: string };

const TONE_STYLES: Record<Tone, string> = {
  good: "border-emerald-200 bg-emerald-50 text-emerald-800",
  warn: "border-amber-200 bg-amber-50 text-amber-800",
  bad: "border-red-200 bg-red-50 text-red-700",
  muted: "border-[#dde6f0] bg-[#f7fafd] text-[#3a5272]",
};

/** Says, under the link fields, whether the two sources actually link on them. */
export function LinkCheckNote({ state }: { state: LinkCheckState }) {
  if (state.status === "idle") return null;

  if (state.status === "checking") {
    return (
      <p className="flex items-center gap-2 text-xs text-[#3a5272]" role="status">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Checking the link on recent rows…
      </p>
    );
  }

  if (state.status === "error") {
    return (
      <p className="text-xs text-[#7a95b5]" role="status">
        Couldn&apos;t check this link: {state.message}
      </p>
    );
  }

  const { tone, text } = describeLink(state.result);
  const Icon = tone === "good" ? CheckCircle2 : tone === "bad" ? XCircle : AlertTriangle;
  return (
    <div className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs leading-5 ${TONE_STYLES[tone]}`} role="status">
      <Icon className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" aria-hidden />
      <span>{text}</span>
    </div>
  );
}
