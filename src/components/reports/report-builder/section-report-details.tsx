"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";
import type { Designation } from "@/lib/api";

interface SectionReportDetailsProps {
  reportName: string;
  description: string;
  accessRoles: string[];
  designations: Designation[];
  onReportNameChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onAccessRolesChange: (value: string[]) => void;
  errors?: Record<string, string>;
}

export function SectionReportDetails({
  reportName,
  description,
  accessRoles,
  designations,
  onReportNameChange,
  onDescriptionChange,
  onAccessRolesChange,
  errors = {},
}: SectionReportDetailsProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [roleQuery, setRoleQuery] = useState("");
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [dropdownOpen]);

  const toggleRole = useCallback(
    (designationId: string) => {
      if (accessRoles.includes(designationId)) {
        onAccessRolesChange(accessRoles.filter((r) => r !== designationId));
      } else {
        onAccessRolesChange([...accessRoles, designationId]);
      }
    },
    [accessRoles, onAccessRolesChange],
  );

  const removeRole = useCallback(
    (designationId: string) => {
      onAccessRolesChange(accessRoles.filter((r) => r !== designationId));
    },
    [accessRoles, onAccessRolesChange],
  );

  const getDesignationLabel = (id: string) => {
    const d = designations.find((des) => des.id === id);
    return d?.name || id;
  };

  const filteredDesignations = useMemo(() => {
    const q = roleQuery.trim().toLowerCase();
    if (!q) return designations;
    return designations.filter((d) => d.name.toLowerCase().includes(q));
  }, [designations, roleQuery]);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-12 md:items-start">
      {/* Report Name */}
      <div className="md:col-span-4">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
            Report Name <span className="text-[#e8382d]">*</span>
          </label>
          <span className="text-[10px] font-medium text-[#7a95b5]">
            {reportName.length}/100
          </span>
        </div>
        <input
          type="text"
          value={reportName}
          onChange={(e) => onReportNameChange(e.target.value)}
          maxLength={100}
          placeholder="e.g., Attendance Report"
          className={`h-10 w-full rounded-lg border px-3 text-sm text-[#0c1929] placeholder:text-[#94a8c0] transition focus:outline-none focus:ring-2 focus:ring-[#ddeeff] ${
            errors.reportName
              ? "border-[#e8382d] bg-[#fff9f9]"
              : "border-[#c8d8eb] bg-white focus:border-[#1e5fa8]"
          }`}
        />
        {errors.reportName && (
          <p className="mt-1 text-xs font-medium text-[#e8382d]">{errors.reportName}</p>
        )}
      </div>

      {/* Description */}
      <div className="md:col-span-4">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
            Description{" "}
            <span className="font-medium normal-case tracking-normal text-[#7a95b5]">
              (optional)
            </span>
          </label>
          <span className="text-[10px] font-medium text-[#7a95b5]">
            {description.length}/500
          </span>
        </div>
        <input
          type="text"
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          maxLength={500}
          placeholder="Brief summary of report purpose"
          className="h-10 w-full rounded-lg border border-[#c8d8eb] bg-white px-3 text-sm text-[#0c1929] placeholder:text-[#94a8c0] transition focus:border-[#1e5fa8] focus:outline-none focus:ring-2 focus:ring-[#ddeeff]"
        />
      </div>

      {/* Role/Designation Access */}
      <div className="md:col-span-4">
        <label className="mb-1.5 block text-[11px] font-bold uppercase tracking-[0.06em] text-[#3a5272]">
          Role / Designation Access <span className="text-[#e8382d]">*</span>
        </label>

        {designations.length === 0 ? (
          <div className="flex h-10 items-center rounded-lg border border-[#dde6f0] bg-[#f7fafd] px-3 text-xs text-[#7a95b5]">
            No roles or designations available.
          </div>
        ) : (
          <div className="relative" ref={dropdownRef}>
            {/* Selected chips */}
            <div
              role="button"
              tabIndex={0}
              onClick={() => setDropdownOpen((open) => !open)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setDropdownOpen((open) => !open);
                }
              }}
              className={`flex min-h-[40px] cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 transition ${
                errors.accessRoles
                  ? "border-[#e8382d] bg-[#fff9f9]"
                  : dropdownOpen
                    ? "border-[#1e5fa8] bg-white ring-2 ring-[#ddeeff]"
                    : "border-[#c8d8eb] bg-white hover:border-[#9fb7d3]"
              }`}
            >
              <div className="flex flex-1 flex-wrap items-center gap-1.5">
                {accessRoles.map((roleId) => (
                  <span
                    key={roleId}
                    className="inline-flex items-center gap-1 rounded-md border border-[#cfe0f5] bg-[#eef5ff] px-2 py-0.5 text-xs font-semibold text-[#1e5fa8]"
                  >
                    {getDesignationLabel(roleId)}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeRole(roleId);
                      }}
                      className="rounded p-0.5 text-[#1e5fa8]/70 transition hover:bg-[#dbeafe] hover:text-[#1e5fa8]"
                      aria-label={`Remove ${getDesignationLabel(roleId)}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                <span className="px-1 text-xs text-[#7a95b5]">
                  {accessRoles.length === 0 ? "Select roles..." : "Add role..."}
                </span>
              </div>
              <ChevronDown
                className={`h-4 w-4 flex-shrink-0 text-[#7a95b5] transition-transform ${
                  dropdownOpen ? "rotate-180" : ""
                }`}
              />
            </div>

            {/* Dropdown */}
            {dropdownOpen && (
              <div className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-lg border border-[#dde6f0] bg-white shadow-[0_12px_32px_rgba(12,25,41,0.16)]">
                {designations.length > 5 && (
                  <div className="border-b border-[#eef3f9] p-2">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#7a95b5]" />
                      <input
                        type="text"
                        value={roleQuery}
                        onChange={(e) => setRoleQuery(e.target.value)}
                        placeholder="Filter roles..."
                        className="w-full rounded-md border border-[#dde6f0] bg-[#f7fafd] py-1.5 pl-8 pr-2.5 text-xs text-[#0c1929] focus:border-[#1e5fa8] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                )}
                <div className="max-h-52 overflow-y-auto py-1">
                  {filteredDesignations.length === 0 ? (
                    <p className="px-3 py-3 text-center text-xs text-[#7a95b5]">
                      No matching roles
                    </p>
                  ) : (
                    filteredDesignations.map((designation) => (
                      <label
                        key={designation.id}
                        className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-xs transition hover:bg-[#f7fafd]"
                      >
                        <input
                          type="checkbox"
                          checked={accessRoles.includes(designation.id)}
                          onChange={() => toggleRole(designation.id)}
                          className="h-4 w-4 rounded border-[#c8d8eb] accent-[#1e5fa8] focus:ring-[#1e5fa8]"
                        />
                        <span className="font-medium text-[#0c1929]">
                          {designation.name}
                        </span>
                      </label>
                    ))
                  )}
                </div>
                <div className="flex items-center justify-between border-t border-[#eef3f9] bg-[#f8fafd] px-3 py-2">
                  <button
                    type="button"
                    onClick={() =>
                      onAccessRolesChange(
                        accessRoles.length === designations.length
                          ? []
                          : designations.map((d) => d.id),
                      )
                    }
                    className="text-xs font-semibold text-[#3a5272] hover:text-[#1e5fa8]"
                  >
                    {accessRoles.length === designations.length
                      ? "Clear all"
                      : "Select all"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDropdownOpen(false)}
                    className="text-xs font-bold text-[#1e5fa8] hover:text-[#174d88]"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {errors.accessRoles && (
          <p className="mt-1 text-xs font-medium text-[#e8382d]">{errors.accessRoles}</p>
        )}
      </div>
    </div>
  );
}
