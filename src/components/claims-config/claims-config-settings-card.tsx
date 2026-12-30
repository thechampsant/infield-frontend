"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, CreditCard, X } from "lucide-react";
import type { Designation } from "@/lib/api";

export interface ClaimsConfigSettingsCardProps {
  mode: "template" | "direct";
  configurationName: string;
  onConfigurationNameChange: (value: string) => void;
  designations: Designation[];
  selectedDesignationIds: string[];
  onSelectedDesignationIdsChange: (nextIds: string[]) => void;
  /** designationId -> names of other configurations that also include it */
  overlappingConfigsByDesignationId: Map<string, string[]>;
  defaultOpen?: boolean;
}

export function ClaimsConfigSettingsCard({
  mode,
  configurationName,
  onConfigurationNameChange,
  designations,
  selectedDesignationIds,
  onSelectedDesignationIdsChange,
  overlappingConfigsByDesignationId,
  defaultOpen = true,
}: ClaimsConfigSettingsCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const designationNameById = new Map(
    designations.map((designation) => [designation.id, designation.name] as const),
  );

  useEffect(() => {
    if (!dropdownOpen) return;
    function handleMouseDown(event: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setDropdownOpen(false);
    }
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [dropdownOpen]);

  function toggleDesignation(id: string) {
    const isSelected = selectedDesignationIds.includes(id);
    if (mode === "direct") {
      onSelectedDesignationIdsChange(isSelected ? [] : [id]);
      setDropdownOpen(false);
      return;
    }
    onSelectedDesignationIdsChange(
      isSelected
        ? selectedDesignationIds.filter((item) => item !== id)
        : [...selectedDesignationIds, id],
    );
  }

  function removeDesignation(id: string) {
    onSelectedDesignationIdsChange(selectedDesignationIds.filter((item) => item !== id));
  }

  const activeWarnings = selectedDesignationIds
    .map((id) => {
      const others = overlappingConfigsByDesignationId.get(id);
      if (!others || others.length === 0) return null;
      return {
        id,
        name: designationNameById.get(id) ?? id,
        others,
      };
    })
    .filter((item): item is { id: string; name: string; others: string[] } => item !== null);

  return (
    <section className={`claims-settingsCard${open ? " open" : ""}`}>
      <button
        type="button"
        className="claims-settingsCard__head"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="claims-config-settings-body"
      >
        <span className="claims-settingsCard__headLeft">
          <span className="claims-settingsCard__icon" aria-hidden="true">
            <CreditCard size={20} strokeWidth={1.9} />
          </span>
          <span className="claims-settingsCard__heading">
            <span className="claims-settingsCard__title">Configuration Settings</span>
            <span className="claims-settingsCard__desc">Config name &amp; designations</span>
          </span>
        </span>
        <ChevronDown size={18} className="claims-settingsCard__chevron" aria-hidden="true" />
      </button>

      {open ? (
        <div className="claims-settingsCard__body" id="claims-config-settings-body">
          <div className="claims-settingsCard__field">
            <label className="claims-settingsCard__label" htmlFor="claims-config-name-input">
              Configuration Name
            </label>
            <input
              id="claims-config-name-input"
              className="form-input claims-settingsCard__input"
              value={configurationName}
              readOnly={mode === "direct"}
              aria-readonly={mode === "direct" ? true : undefined}
              onChange={(event) => {
                if (mode === "template") {
                  onConfigurationNameChange(event.target.value);
                }
              }}
              placeholder={
                mode === "direct"
                  ? "Auto-named from selected designation"
                  : "Executive Claims Config"
              }
            />
          </div>

          <div className="claims-settingsCard__field">
            <span className="claims-settingsCard__label" id="claims-designations-label">
              Applicable Designations
            </span>
            <div className="claims-ms" ref={wrapRef}>
              <div
                className={`claims-ms-wrap${dropdownOpen ? " open" : ""}`}
                role="button"
                tabIndex={0}
                aria-haspopup="listbox"
                aria-expanded={dropdownOpen}
                aria-labelledby="claims-designations-label"
                onClick={() => setDropdownOpen((prev) => !prev)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setDropdownOpen((prev) => !prev);
                  }
                }}
              >
                {selectedDesignationIds.length === 0 ? (
                  <span className="claims-ms-placeholder">
                    {mode === "direct" ? "Select designation..." : "Select designations..."}
                  </span>
                ) : (
                  selectedDesignationIds.map((id) => {
                    const label = designationNameById.get(id) ?? id;
                    const others = overlappingConfigsByDesignationId.get(id) ?? [];
                    const hasOverlap = others.length > 0;
                    return (
                      <span
                        key={id}
                        className={`claims-ms-chip${hasOverlap ? " claims-ms-chip--warning" : ""}`}
                      >
                        {hasOverlap ? <AlertTriangle size={11} aria-hidden="true" /> : null}
                        <span>{label}{hasOverlap && ` · also in ${others.join(", ")}`}</span>
                        <button
                          type="button"
                          className="claims-ms-chip-x"
                          aria-label={`Remove ${label}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            removeDesignation(id);
                          }}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  })
                )}
                <ChevronDown size={15} className="claims-ms-caret" aria-hidden="true" />
              </div>

              {dropdownOpen ? (
                <div
                  className="claims-ms-dd"
                  role="listbox"
                  aria-multiselectable={mode === "template"}
                  aria-labelledby="claims-designations-label"
                >
                  {designations.length === 0 ? (
                    <div className="claims-ms-empty">No designations found for this project.</div>
                  ) : (
                    designations.map((designation) => {
                      const isSelected = selectedDesignationIds.includes(designation.id);
                      const others = overlappingConfigsByDesignationId.get(designation.id) ?? [];
                      return (
                        <button
                          key={designation.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          className={`claims-ms-opt${isSelected ? " selected" : ""}`}
                          onClick={() => toggleDesignation(designation.id)}
                        >
                          <span className="claims-ms-check" aria-hidden="true">
                            {isSelected ? <Check size={11} strokeWidth={3} /> : null}
                          </span>
                          <span className="claims-ms-opt-label">{designation.name}</span>
                          {others.length > 0 ? (
                            <span className="claims-ms-owner">
                              in {others.join(", ")}
                            </span>
                          ) : null}
                        </button>
                      );
                    })
                  )}
                </div>
              ) : null}
            </div>

            {activeWarnings.length > 0 ? (
              <div className="claims-settingsCard__warning" role="status">
                <AlertTriangle size={14} aria-hidden="true" />
                <div>
                  {activeWarnings.map((warning) => (
                    <p key={warning.id}>
                      <strong>{warning.name}</strong> is also in{" "}
                      {warning.others.join(", ")}. An employee with it could get either configuration. Remove it from one of them.
                    </p>
                  ))}
                </div>
              </div>
            ) : null}

            <p className="claims-settingsCard__hint">
              An employee should get one claims configuration, so keep each designation in one
              configuration. A designation that is also in another configuration shows a warning;
              it doesn&apos;t stop you saving.
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
