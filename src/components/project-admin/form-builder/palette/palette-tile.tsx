"use client";

import type { ComponentDefinition } from "@/lib/form-builder/types";
import { useFormBuilder } from "@/lib/form-builder/form-builder-context";
import { DRAG_MIME } from "@/lib/form-builder/drag-drop";
import { startDrag } from "../canvas/drop-zone";
import {
  Type,
  AlignLeft,
  Hash,
  Calculator,
  ChevronDown,
  ListChecks,
  Circle,
  CheckSquare,
  ToggleLeft,
  Camera,
  Calendar,
  Clock,
  MapPin,
  Target,
  PenTool,
  Star,
  Mail,
  Phone,
  QrCode,
  Sigma,
  GitBranch,
  Table,
  Upload,
  GitMerge,
  Layers,
  PlusCircle,
  Minus,
  Info,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

// ─── Icon mapping ─────────────────────────────────────────────────────────

const ICON_MAP: Record<string, LucideIcon> = {
  Type,
  AlignLeft,
  Hash,
  Calculator,
  ChevronDown,
  ListChecks,
  Circle,
  CheckSquare,
  ToggleLeft,
  Camera,
  Calendar,
  Clock,
  MapPin,
  Target,
  PenTool,
  Star,
  Mail,
  Phone,
  QrCode,
  Sigma,
  GitBranch,
  Table,
  Upload,
  GitMerge,
  Layers,
  PlusCircle,
  Minus,
  Info,
};

// ─── Color mapping for accent backgrounds ─────────────────────────────────

const ACCENT_COLORS: Record<string, { bg: string; icon: string }> = {
  blue: { bg: "#dbeafe", icon: "#3b82f6" },
  teal: { bg: "#d1fae5", icon: "#059669" },
  pink: { bg: "#fce7f3", icon: "#db2777" },
  purple: { bg: "#ede9fe", icon: "#7c3aed" },
  amber: { bg: "#fef3c7", icon: "#f59e0b" },
  green: { bg: "#dcfce7", icon: "#22c55e" },
  gray: { bg: "#f1f5f9", icon: "#64748b" },
};

// ─── PaletteTile Component ────────────────────────────────────────────────

export interface PaletteTileProps {
  component: ComponentDefinition;
  onClick?: () => void;
}

export function PaletteTile({ component, onClick }: PaletteTileProps) {
  const IconComponent = ICON_MAP[component.icon];
  const colors = ACCENT_COLORS[component.accent] ?? ACCENT_COLORS.gray;
  const { dispatch } = useFormBuilder();

  return (
    // div, not <button>: Firefox won't start a native drag from a button
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick?.();
        }
      }}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "copy";
        e.dataTransfer.setData(DRAG_MIME, component.type);
        startDrag(dispatch, {
          type: "palette",
          componentType: component.type,
          overDropZoneId: null,
        });
      }}
      onDragEnd={() => dispatch({ type: "SET_DRAG_STATE", dragState: null })}
      title={`${component.description} — click or drag to add`}
      aria-label={`Add ${component.name} component`}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-start",
        gap: 6,
        width: "100%",
        minWidth: 0,
        minHeight: 56,
        padding: 8,
        borderRadius: 8,
        border: "1px solid #e2e8f0",
        background: "#ffffff",
        cursor: "grab",
        userSelect: "none",
        textAlign: "left",
        transition: "border-color .15s, box-shadow .15s",
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = colors.icon;
        e.currentTarget.style.boxShadow = `0 1px 4px ${colors.icon}18`;
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = "#e2e8f0";
        e.currentTarget.style.boxShadow = "none";
      }}
    >
      {/* Colored icon box */}
      <div
        style={{
          width: 24,
          height: 24,
          minWidth: 24,
          borderRadius: 6,
          background: colors.bg,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {IconComponent && (
          <IconComponent size={13} color={colors.icon} strokeWidth={2.2} />
        )}
      </div>

      {/* Label — wraps to 2 lines instead of forcing the column wider */}
      <span
        style={{
          fontSize: 11,
          fontWeight: 600,
          lineHeight: 1.3,
          color: "#0f172a",
          maxWidth: "100%",
          overflowWrap: "anywhere",
        }}
      >
        {component.name}
      </span>
    </div>
  );
}
