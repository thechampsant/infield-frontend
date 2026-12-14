"use client";

import { ArrowRight, Sparkles } from "lucide-react";

interface SectionPlaceholderProps {
  sectionNumber: number;
  title: string;
  description: string;
  variant?: "schedule" | "ai" | "default";
}

function ComingSoonPill() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fde68a] bg-[#fef3c7] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#92400e]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#f59e0b]" aria-hidden="true" />
      Coming Soon
    </span>
  );
}

export function SectionPlaceholder({
  sectionNumber,
  title,
  description,
  variant = "default",
}: SectionPlaceholderProps) {
  return (
    <section className="overflow-hidden rounded-xl border border-[#dde6f0] bg-white shadow-[0_2px_8px_rgba(30,95,168,0.06)]">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 border-b border-[#eef3f9] px-5 py-3.5">
        <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[#1e5fa8] text-xs font-bold text-white">
          {sectionNumber}
        </span>
        <h3 className="text-sm font-bold text-[#0c1929]">{title}</h3>
        <ComingSoonPill />
      </div>

      {/* Body */}
      <div className="pointer-events-none select-none p-5">
        {variant === "schedule" ? (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 opacity-75">
            {[
              {
                label: "Scheduled Delivery",
                sub: "Auto-email the report on a recurring schedule",
              },
              {
                label: "Share with Recipients",
                sub: "Send to specific users or distribution lists",
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between gap-3 rounded-lg border border-[#dde6f0] bg-[#f8fafd] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#0c1929]">
                    {item.label}
                  </div>
                  <div className="truncate text-[11px] text-[#7a95b5]">
                    {item.sub}
                  </div>
                </div>
                <span
                  aria-hidden="true"
                  className="relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full bg-[#cbd5e1]"
                >
                  <span className="inline-block h-4 w-4 translate-x-0.5 rounded-full bg-white shadow-sm" />
                </span>
              </div>
            ))}
          </div>
        ) : variant === "ai" ? (
          <div className="flex flex-col gap-3 rounded-xl border border-[#ddd6fe] bg-gradient-to-r from-[#f5f3ff] via-[#faf5ff] to-[#f3e8ff] p-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6366f1] to-[#9333ea] text-white shadow-sm">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#7c3aed]">
                  AI Assist · Future
                </div>
                <div className="text-xs font-bold text-[#0c1929]">
                  Build reports using plain English
                </div>
                <div className="truncate text-[11px] text-[#5b4b8a]">
                  Describe what you need — we&apos;ll pick fields, filters &amp;
                  data sources.
                </div>
              </div>
            </div>

            <div className="flex flex-shrink-0 items-center gap-2 md:w-[46%]">
              <input
                type="text"
                disabled
                readOnly
                value=""
                placeholder="e.g. Monthly attendance for all active users in North region..."
                className="h-10 flex-1 rounded-lg border border-[#e2d8fd] bg-white/90 px-3 text-xs text-[#3a5272] placeholder:text-[#9ca3af]"
              />
              <button
                type="button"
                disabled
                className="inline-flex h-10 flex-shrink-0 items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#6366f1] to-[#9333ea] px-4 text-xs font-bold text-white opacity-75"
              >
                <span>Generate</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#7a95b5]">{description}</p>
        )}
      </div>
    </section>
  );
}
