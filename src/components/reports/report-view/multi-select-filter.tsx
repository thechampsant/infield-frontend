"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import { designationService } from "@/lib/api/designation-service";
import { roleService } from "@/lib/api/role-service";
import { storeService } from "@/lib/api/store-service";
import {
  normalizeSelectedFilterValues,
  parseMultiValueText,
} from "@/lib/reports/report-filter-helpers";

interface MultiSelectFilterProps {
  label: string;
  fieldKey: string;
  projectId?: string;
  value: unknown;
  rowOptions?: string[];
  onChange: (value: unknown) => void;
}

async function loadMasterOptionsForField(
  fieldKey: string,
  projectId: string,
): Promise<string[]> {
  if (!projectId) return [];
  const leaf = (fieldKey.split(".").at(-1) || fieldKey).toLowerCase();

  if (leaf === "designation" || leaf === "designationname") {
    const designations = await designationService.listByProject(projectId);
    return Array.from(new Set(designations.map((d) => d.name.trim()).filter(Boolean))).sort();
  }

  if (leaf === "role" || leaf === "rolename") {
    const roles = await roleService.listByProject(projectId);
    return Array.from(
      new Set(roles.map((r) => r.roleName.trim()).filter(Boolean)),
    ).sort();
  }

  if (leaf === "storename" || leaf === "store") {
    const res = await storeService.listByProject(projectId, 1, 100);
    return Array.from(new Set(res.data.map((s) => s.storeName.trim()).filter(Boolean))).sort();
  }

  if (leaf === "storecode") {
    const res = await storeService.listByProject(projectId, 1, 100);
    return Array.from(new Set(res.data.map((s) => s.storeCode.trim()).filter(Boolean))).sort();
  }

  return [];
}

export function MultiSelectFilter({
  label,
  fieldKey,
  projectId = "",
  value,
  rowOptions = [],
  onChange,
}: MultiSelectFilterProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [fetchedOptions, setFetchedOptions] = useState<string[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [fetchedForKey, setFetchedForKey] = useState<string>("");
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedValues = useMemo(
    () => normalizeSelectedFilterValues(value),
    [value],
  );

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  const cacheKey = `${projectId}:${fieldKey}`;

  const handleToggleOpen = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen && projectId && fetchedForKey !== cacheKey) {
      setFetchedForKey(cacheKey);
      setLoadingOptions(true);
      void loadMasterOptionsForField(fieldKey, projectId)
        .then((opts) => {
          setFetchedOptions(opts);
        })
        .catch(() => {
          setFetchedOptions([]);
        })
        .finally(() => {
          setLoadingOptions(false);
        });
    }
  };

  const allOptions = useMemo(() => {
    const combined = new Set<string>([
      ...fetchedOptions,
      ...rowOptions,
      ...selectedValues,
    ]);
    return Array.from(combined).sort((a, b) => a.localeCompare(b));
  }, [fetchedOptions, rowOptions, selectedValues]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allOptions;
    return allOptions.filter((opt) => opt.toLowerCase().includes(q));
  }, [allOptions, query]);

  const toggleOption = (option: string) => {
    const exists = selectedValues.includes(option);
    const next = exists
      ? selectedValues.filter((item) => item !== option)
      : [...selectedValues, option];
    onChange(next.length ? next : undefined);
  };

  const handleSelectAll = () => {
    onChange(undefined);
  };

  const handleAddCustom = () => {
    const entries = parseMultiValueText(query);
    if (!entries.length) return;
    const next = Array.from(new Set([...selectedValues, ...entries]));
    onChange(next);
    setQuery("");
  };

  const summaryText =
    selectedValues.length === 0
      ? "All"
      : selectedValues.length === 1
        ? selectedValues[0]
        : `${selectedValues[0]} (+${selectedValues.length - 1})`;

  const canAddCustom =
    query.trim().length > 0 &&
    !allOptions.some((opt) => opt.toLowerCase() === query.trim().toLowerCase());

  return (
    <div ref={containerRef} className="relative">
      <label className="mb-1 block text-xs font-semibold text-[#3a5272]">
        {label}
      </label>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={handleToggleOpen}
        className={`flex h-9 w-full items-center justify-between gap-2 rounded-md border bg-white px-2.5 text-left text-sm transition focus:outline-none focus:ring-2 focus:ring-[#ddeeff] ${
          open ? "border-[#1e5fa8]" : "border-[#c8d8eb] hover:border-[#9fb7d3]"
        }`}
      >
        <span
          className={`truncate ${
            selectedValues.length === 0
              ? "font-medium text-[#3a5272]"
              : "font-semibold text-[#0c1929]"
          }`}
        >
          {summaryText}
        </span>
        <span className="flex flex-shrink-0 items-center gap-1">
          {selectedValues.length > 0 && (
            <span
              role="button"
              tabIndex={-1}
              aria-label={`Clear ${label}`}
              onClick={(e) => {
                e.stopPropagation();
                handleSelectAll();
              }}
              className="rounded p-0.5 text-[#7a95b5] hover:bg-[#f0f6ff] hover:text-[#1e5fa8]"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
          <ChevronDown
            className={`h-4 w-4 text-[#7a95b5] transition-transform ${
              open ? "rotate-180" : ""
            }`}
          />
        </span>
      </button>

      {open && (
        <div className="absolute left-0 z-30 mt-1 w-full min-w-[240px] overflow-hidden rounded-lg border border-[#dde6f0] bg-white shadow-[0_12px_32px_rgba(12,25,41,0.16)]">
          <div className="border-b border-[#eef3f9] p-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#7a95b5]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && canAddCustom) {
                    e.preventDefault();
                    handleAddCustom();
                  }
                }}
                placeholder="Search or type values..."
                className="w-full rounded-md border border-[#dde6f0] bg-[#f7fafd] py-1.5 pl-8 pr-2.5 text-xs text-[#0c1929] focus:border-[#1e5fa8] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-52 overflow-y-auto py-1" role="listbox" aria-multiselectable="true">
            <button
              type="button"
              onClick={handleSelectAll}
              className="flex w-full items-center gap-2.5 px-3 py-1.5 text-left text-xs font-semibold text-[#1e5fa8] hover:bg-[#f7fafd]"
            >
              <span
                className={`flex h-4 w-4 items-center justify-center rounded border ${
                  selectedValues.length === 0
                    ? "border-[#1e5fa8] bg-[#1e5fa8] text-white"
                    : "border-[#c8d8eb] bg-white"
                }`}
              >
                {selectedValues.length === 0 && <Check className="h-3 w-3" />}
              </span>
              <span>All</span>
            </button>

            {loadingOptions && (
              <p className="px-3 py-2 text-xs text-[#7a95b5]">Loading options...</p>
            )}

            {filteredOptions.map((option) => {
              const checked = selectedValues.includes(option);
              return (
                <label
                  key={option}
                  className="flex cursor-pointer items-center gap-2.5 px-3 py-1.5 text-xs text-[#0c1929] hover:bg-[#f7fafd]"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOption(option)}
                    className="h-3.5 w-3.5 rounded border-[#c8d8eb] accent-[#1e5fa8]"
                  />
                  <span className="truncate">{option}</span>
                </label>
              );
            })}

            {!loadingOptions && filteredOptions.length === 0 && !canAddCustom && (
              <p className="px-3 py-2 text-xs text-[#7a95b5]">
                Type a value above and press Enter to filter.
              </p>
            )}

            {canAddCustom && (
              <button
                type="button"
                onClick={handleAddCustom}
                className="flex w-full items-center gap-2 border-t border-[#eef3f9] px-3 py-2 text-left text-xs font-semibold text-[#1e5fa8] hover:bg-[#f0f6ff]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add &ldquo;{query.trim()}&rdquo;</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
