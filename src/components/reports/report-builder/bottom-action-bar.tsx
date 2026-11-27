"use client";

import { Bookmark, Check, Eye, Loader2 } from "lucide-react";

export type AutoSaveStatus = "saved" | "saving" | "unsaved";

interface BottomActionBarProps {
  autoSaveStatus: AutoSaveStatus;
  onCancel: () => void;
  onPreview: () => void;
  onSaveDraft: () => void;
  onSaveReport: () => void;
  isSaving: boolean;
  isPreviewing: boolean;
}

export function BottomActionBar({
  autoSaveStatus,
  onCancel,
  onPreview,
  onSaveDraft,
  onSaveReport,
  isSaving,
  isPreviewing,
}: BottomActionBarProps) {
  const statusConfig = {
    saved: {
      text: "All changes saved",
      dotClass: "bg-emerald-500",
      textClass: "text-[#3a5272]",
    },
    saving: {
      text: "Saving...",
      dotClass: "bg-[#1e5fa8]",
      textClass: "text-[#1e5fa8]",
    },
    unsaved: {
      text: "Unsaved changes",
      dotClass: "bg-amber-500",
      textClass: "text-amber-700",
    },
  }[autoSaveStatus];

  return (
    <div className="z-20 flex-shrink-0 border-t border-[#dde6f0] bg-white/95 backdrop-blur-sm shadow-[0_-4px_16px_rgba(12,25,41,0.06)]">
      <div className="mx-auto flex container flex-wrap items-center justify-between gap-3 px-6 py-3">
        {/* Auto-save indicator */}
        <div className="flex items-center gap-2">
          {autoSaveStatus === "saving" ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
          ) : (
            <span
              className={`inline-block h-2 w-2 rounded-full ${statusConfig.dotClass}`}
              aria-hidden="true"
            />
          )}
          <span className={`text-xs font-semibold ${statusConfig.textClass}`}>
            {statusConfig.text}
          </span>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[#dde6f0] bg-white px-3.5 py-2 text-xs font-semibold text-[#3a5272] transition hover:bg-[#f7fafd] hover:text-[#0c1929]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onPreview}
            disabled={isPreviewing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#c8d8eb] bg-white px-3.5 py-2 text-xs font-bold text-[#3a5272] transition hover:border-[#1e5fa8] hover:bg-[#f7fafd] hover:text-[#1e5fa8] disabled:opacity-50"
          >
            {isPreviewing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
            {isPreviewing ? "Loading Preview..." : "Preview Report"}
          </button>
          <button
            type="button"
            onClick={onSaveDraft}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#c8d8eb] bg-white px-3.5 py-2 text-xs font-bold text-[#3a5272] transition hover:bg-[#f7fafd] disabled:opacity-50"
          >
            <Bookmark className="h-3.5 w-3.5" />
            Save as Draft
          </button>
          <button
            type="button"
            onClick={onSaveReport}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e5fa8] px-4 py-2 text-xs font-bold text-white shadow-[0_2px_8px_rgba(30,95,168,0.2)] transition hover:bg-[#174d88] disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            {isSaving ? "Saving..." : "Save Report"}
          </button>
        </div>
      </div>
    </div>
  );
}
