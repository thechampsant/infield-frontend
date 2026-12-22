"use client";

import type { ReportOutputSettings } from "@/lib/api/report-config-service";

interface SectionOutputSettingsProps {
  outputSettings: ReportOutputSettings;
  onChange: (settings: ReportOutputSettings) => void;
  excelOnly?: boolean;
}

function RadioDot({ selected }: { selected: boolean }) {
  return (
    <span
      className={`flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full border transition ${
        selected
          ? "border-[#1e5fa8] bg-white"
          : "border-[#c8d8eb] bg-white"
      }`}
      aria-hidden="true"
    >
      {selected && <span className="h-2 w-2 rounded-full bg-[#1e5fa8]" />}
    </span>
  );
}

export function SectionOutputSettings({
  outputSettings,
  onChange,
  excelOnly = false,
}: SectionOutputSettingsProps) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* File Format */}
        <div>
          <h4 className="mb-2 text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
            File Format
          </h4>
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                { value: "xls", label: "XLS", ext: ".xlsx" },
                { value: "csv", label: "CSV", ext: ".csv" },
              ] as const
            ).filter(opt => !excelOnly || opt.value === "xls").map((opt) => {
              const selected = outputSettings.fileFormat === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() =>
                    onChange({ ...outputSettings, fileFormat: opt.value })
                  }
                  className={`flex h-10 items-center justify-between rounded-lg border px-3 text-left transition ${
                    selected
                      ? "border-[#1e5fa8] bg-[#f0f6ff] ring-1 ring-[#1e5fa8]"
                      : "border-[#dde6f0] bg-white hover:border-[#c8d8eb] hover:bg-[#f8fafd]"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <RadioDot selected={selected} />
                    <span
                      className={`text-xs font-bold ${
                        selected ? "text-[#0c1929]" : "text-[#3a5272]"
                      }`}
                    >
                      {opt.label}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-[#7a95b5]">
                    {opt.ext}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Export Behaviour */}
        <div>
          <h4 className="mb-2 text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
            Export Behaviour
          </h4>
          <div className="space-y-2">
            {(
              [
                {
                  value: "direct",
                  label: "Direct Export",
                  hint: "Instant download",
                  ariaLabel: "Direct Export",
                },
                {
                  value: "load-then-export",
                  label: "Load then Export",
                  hint: "Preview first",
                  ariaLabel: "Load then Export",
                },
                // {
                //   value: "both",
                //   label: "Both",
                //   hint: "Preview + download",
                //   ariaLabel: "Both (Preview + Download)",
                // },
              ] as const
            ).map((opt) => {
              const selected = outputSettings.exportBehaviour === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={opt.ariaLabel}
                  onClick={() =>
                    onChange({ ...outputSettings, exportBehaviour: opt.value })
                  }
                  className={`flex h-10 w-full items-center justify-between rounded-lg border px-3 text-left transition ${
                    selected
                      ? "border-[#1e5fa8] bg-[#f0f6ff] ring-1 ring-[#1e5fa8]"
                      : "border-[#dde6f0] bg-white hover:border-[#c8d8eb] hover:bg-[#f8fafd]"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <RadioDot selected={selected} />
                    <span
                      className={`text-xs font-bold ${
                        selected ? "text-[#0c1929]" : "text-[#3a5272]"
                      }`}
                    >
                      {opt.label}
                    </span>
                  </span>
                  <span className="text-[11px] font-medium text-[#7a95b5]">
                    {opt.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Export Details */}
      <div className="grid grid-cols-1 gap-4 border-t border-[#eef3f9] pt-4 md:grid-cols-2 md:items-end">
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
            File Name Pattern
          </span>
          <input
            type="text"
            value={outputSettings.fileNamePattern || ""}
            onChange={(e) =>
              onChange({ ...outputSettings, fileNamePattern: e.target.value })
            }
            placeholder="{reportName}_{date}"
            className="h-10 w-full rounded-lg border border-[#c8d8eb] bg-white px-3 text-sm text-[#0c1929] placeholder:text-[#94a8c0] focus:border-[#1e5fa8] focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
          />
        </label>

        <label className="flex h-10 cursor-pointer items-center justify-between rounded-lg border border-[#dde6f0] bg-[#f8fafd] px-3.5 transition hover:border-[#c8d8eb]">
          <span className="text-xs font-semibold text-[#3a5272]">
            Include approval audit log sheet
          </span>
          <input
            type="checkbox"
            checked={!!outputSettings.auditLogSheet}
            onChange={(e) =>
              onChange({ ...outputSettings, auditLogSheet: e.target.checked })
            }
            className="h-4 w-4 rounded border-[#c8d8eb] text-[#1e5fa8] focus:ring-[#1e5fa8]"
          />
        </label>
      </div>
    </div>
  );
}
