"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";

export type AddClaimTypeCapType = "fixed" | "conditional" | "no-cap";

export interface AddClaimTypeConditionDraft {
  id: string;
  conditionValue: string;
  capAmount: string;
}

export interface AddClaimTypePayload {
  name: string;
  active: boolean;
  capType: AddClaimTypeCapType;
  fixedCap: string;
  conditionalDefaultCap: string;
  conditionalField: string;
  conditions: Array<{
    conditionField: string;
    operator: "eq";
    conditionValue: string;
    capAmount: string;
    order: string;
  }>;
}

export interface AddClaimTypeModalProps {
  open: boolean;
  existingNames: string[];
  onClose: () => void;
  onAdd: (payload: AddClaimTypePayload) => void;
}

function makeConditionId(): string {
  return `cond_${Math.random().toString(36).slice(2, 10)}`;
}

const CAP_OPTIONS: Array<{ value: AddClaimTypeCapType; label: string }> = [
  { value: "fixed", label: "Fixed" },
  { value: "conditional", label: "Conditional" },
  { value: "no-cap", label: "No cap" },
];

export function AddClaimTypeModal({ open, ...props }: AddClaimTypeModalProps) {
  return open ? <AddClaimTypeModalBody {...props} /> : null;
}

function AddClaimTypeModalBody({
  existingNames,
  onClose,
  onAdd,
}: Omit<AddClaimTypeModalProps, "open">) {
  const [name, setName] = useState("");
  const [active, setActive] = useState(true);
  const [capType, setCapType] = useState<AddClaimTypeCapType>("fixed");
  const [fixedCap, setFixedCap] = useState("1000");
  const [conditionalField, setConditionalField] = useState("");
  const [conditionalDefaultCap, setConditionalDefaultCap] = useState("1000");
  const [conditions, setConditions] = useState<AddClaimTypeConditionDraft[]>([
    { id: makeConditionId(), conditionValue: "", capAmount: "" },
  ]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function handleSubmit() {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Claim type name is required.");
      return;
    }

    const normalized = trimmedName.toLowerCase();
    if (existingNames.some((item) => item.trim().toLowerCase() === normalized)) {
      setError(`Claim type "${trimmedName}" already exists.`);
      return;
    }

    if (capType === "fixed") {
      const parsedCap = Number(fixedCap);
      if (!Number.isFinite(parsedCap) || parsedCap <= 0) {
        setError("Per entry cap amount must be a positive number.");
        return;
      }
    }

    if (capType === "conditional") {
      if (!conditionalField.trim()) {
        setError("Condition sub-field name is required.");
        return;
      }
      const parsedDefault = Number(conditionalDefaultCap);
      if (!Number.isFinite(parsedDefault) || parsedDefault <= 0) {
        setError("Default cap must be a positive number.");
        return;
      }
      if (conditions.length === 0) {
        setError("Add at least one condition row.");
        return;
      }
      for (let i = 0; i < conditions.length; i += 1) {
        const condition = conditions[i];
        if (!condition.conditionValue.trim()) {
          setError(`Condition ${i + 1} needs a value.`);
          return;
        }
        const parsedAmount = Number(condition.capAmount);
        if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
          setError(`Condition ${i + 1} needs a positive cap amount.`);
          return;
        }
      }
    }

    onAdd({
      name: trimmedName,
      active,
      capType,
      fixedCap: fixedCap.trim() || "1000",
      conditionalDefaultCap: conditionalDefaultCap.trim() || "1000",
      conditionalField: conditionalField.trim(),
      conditions:
        capType === "conditional"
          ? conditions.map((condition, index) => ({
              conditionField: conditionalField.trim(),
              operator: "eq",
              conditionValue: condition.conditionValue.trim(),
              capAmount: condition.capAmount.trim(),
              order: String(index + 1),
            }))
          : [],
    });
  }

  return (
    <div
      className="claims-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="claims-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-claim-type-modal-title"
      >
        <div className="claims-modal-header">
          <h2 id="add-claim-type-modal-title">Add Claim Type</h2>
          <button
            type="button"
            className="claims-modal-close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        <form
          className="claims-modal-form"
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
        >
          <div className="claims-modal-body">
            <div className="claims-modal-field">
              <label className="claims-modal-label" htmlFor="add-claim-type-name">
                Claim Type Name <span className="claims-modal-req">*</span>
              </label>
              <input
                id="add-claim-type-name"
                autoFocus
                type="text"
                className="claims-modal-input"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setError(null);
                }}
                placeholder="e.g. Fuel, Internet, Courier"
              />
            </div>

            <div className="claims-modal-field">
              <span className="claims-modal-label">Active Status</span>
              <div className="claims-modal-toggleRow">
                <label className="claims-modal-toggle">
                  <input
                    type="checkbox"
                    checked={active}
                    aria-label="Active Status"
                    onChange={(event) => setActive(event.target.checked)}
                  />
                  <span className="claims-modal-toggleTrack" />
                  <span className="claims-modal-toggleThumb" />
                </label>
                <span className={`claims-modal-toggleState${active ? " active" : ""}`}>
                  {active ? "Active" : "Inactive"}
                </span>
              </div>
            </div>

            <div className="claims-modal-field">
              <span className="claims-modal-label" id="add-claim-type-cap-label">
                Per Entry Cap Type
              </span>
              <div
                className="claims-modal-pills"
                role="radiogroup"
                aria-labelledby="add-claim-type-cap-label"
              >
                {CAP_OPTIONS.map((option) => {
                  const selected = capType === option.value;
                  return (
                    <label
                      key={option.value}
                      className={`claims-modal-pill${selected ? " selected" : ""}`}
                    >
                      <input
                        type="radio"
                        name="add-claim-type-cap-type"
                        value={option.value}
                        checked={selected}
                        onChange={() => {
                          setCapType(option.value);
                          setError(null);
                        }}
                      />
                      {option.label}
                    </label>
                  );
                })}
              </div>
            </div>

            {capType === "no-cap" && (
              <p className="claims-alert claims-alert--warning">No per-entry cap. Any amount can be submitted for review.</p>
            )}
            {capType === "fixed" ? (
              <div className="claims-modal-field">
                <label className="claims-modal-label" htmlFor="add-claim-type-fixed-cap">
                  Per Entry Cap Amount (&#8377;)
                </label>
                <input
                  id="add-claim-type-fixed-cap"
                  type="number"
                  min={0.01}
                  step="0.01"
                  className="claims-modal-input"
                  value={fixedCap}
                  onChange={(event) => {
                    setFixedCap(event.target.value);
                    setError(null);
                  }}
                />
              </div>
            ) : null}

            {capType === "conditional" ? (
              <div className="claims-modal-conditional">
                <div className="claims-modal-conditionalGrid">
                  <div className="claims-modal-field">
                    <label className="claims-modal-label" htmlFor="add-claim-type-cond-field">
                      Condition Sub-field Name
                    </label>
                    <input
                      id="add-claim-type-cond-field"
                      type="text"
                      className="claims-modal-input"
                      value={conditionalField}
                      onChange={(event) => {
                        setConditionalField(event.target.value);
                        setError(null);
                      }}
                      placeholder="Mode, City, Type"
                    />
                  </div>
                  <div className="claims-modal-field">
                    <label className="claims-modal-label" htmlFor="add-claim-type-cond-default">
                      Default Cap (&#8377;)
                    </label>
                    <input
                      id="add-claim-type-cond-default"
                      type="number"
                      min={0.01}
                      step="0.01"
                      className="claims-modal-input"
                      value={conditionalDefaultCap}
                      onChange={(event) => {
                        setConditionalDefaultCap(event.target.value);
                        setError(null);
                      }}
                    />
                  </div>
                </div>

                <div className="claims-modal-condList">
                  <div className="claims-modal-condHead">
                    <span>{conditionalField.trim() || "Value"}</span>
                    <span>Cap (&#8377;)</span>
                    <span />
                  </div>
                  {conditions.map((condition, index) => (
                    <div key={condition.id} className="claims-modal-condRow">
                      <input
                        type="text"
                        className="claims-modal-input"
                        placeholder="e.g. Bus"
                        aria-label={`Condition ${index + 1} value`}
                        value={condition.conditionValue}
                        onChange={(event) => {
                          setConditions((prev) =>
                            prev.map((item) =>
                              item.id === condition.id
                                ? { ...item, conditionValue: event.target.value }
                                : item,
                            ),
                          );
                          setError(null);
                        }}
                      />
                      <input
                        type="number"
                        min={0.01}
                        step="0.01"
                        className="claims-modal-input"
                        placeholder="500"
                        aria-label={`Condition ${index + 1} cap`}
                        value={condition.capAmount}
                        onChange={(event) => {
                          setConditions((prev) =>
                            prev.map((item) =>
                              item.id === condition.id
                                ? { ...item, capAmount: event.target.value }
                                : item,
                            ),
                          );
                          setError(null);
                        }}
                      />
                      <button
                        type="button"
                        className="claims-modal-condRemove"
                        aria-label={`Remove condition ${index + 1}`}
                        onClick={() =>
                          setConditions((prev) => prev.filter((item) => item.id !== condition.id))
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="claims-modal-addCondBtn"
                    onClick={() =>
                      setConditions((prev) => [
                        ...prev,
                        { id: makeConditionId(), conditionValue: "", capAmount: "" },
                      ])
                    }
                  >
                    <Plus size={13} /> Add {conditionalField.trim() || "Condition"}
                  </button>
                </div>
              </div>
            ) : null}

            <p className="claims-modal-hint">
              Raised from the claim form. It gets its own claim form and follows this
              configuration&apos;s approval levels.
            </p>

            {error ? (
              <div className="claims-modal-error" role="alert">
                {error}
              </div>
            ) : null}
          </div>

          <div className="claims-modal-footer">
            <button type="button" className="claims-modal-btnSecondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="claims-modal-btnPrimary">
              Add Type
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
