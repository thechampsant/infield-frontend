import type { ConditionRule, FormField } from "@/lib/form-builder/types";
import { ruleOptions } from "@/lib/form-builder/component-settings";
import { Choices } from "./settings-controls";
import styles from "./component-settings.module.css";

const operators = {
  equals: "equals",
  not_equals: "does not equal",
  contains: "contains",
  is_empty: "is empty",
  is_not_empty: "is not empty",
};

export function RuleSettings({
  label,
  candidates,
  rules,
  onChange,
}: {
  label: string;
  candidates: FormField[];
  rules: ConditionRule[];
  onChange: (rules: ConditionRule[]) => void;
}) {
  function edit(index: number, changes: Partial<ConditionRule>) {
    onChange(rules.map((r, i) => (i === index ? { ...r, ...changes } : r)));
  }
  return (
    <div className={styles.group}>
      <h3>{label}</h3>
      {rules.map((rule, index) => {
        const values = ruleOptions(
          candidates.find((f) => f.id === rule.sourceFieldId),
        );
        return (
          <div className={styles.row} key={rule.id}>
            <label>
              Previous field
              <select
                value={rule.sourceFieldId}
                onChange={(e) =>
                  edit(index, { sourceFieldId: e.target.value, value: "" })
                }
              >
                <option value="">Select a field</option>
                {candidates.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Operator
              <select
                value={rule.operator}
                onChange={(e) =>
                  edit(index, {
                    operator: e.target.value as ConditionRule["operator"],
                  })
                }
              >
                {Object.entries(operators).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </label>
            {!["is_empty", "is_not_empty"].includes(rule.operator) &&
              (values.length ? (
                <Choices
                  label="Values"
                  choices={values}
                  value={rule.value.split(",").filter(Boolean)}
                  onChange={(v) => edit(index, { value: v.join(",") })}
                />
              ) : (
                <label>
                  Value
                  <input
                    value={rule.value}
                    onChange={(e) => edit(index, { value: e.target.value })}
                  />
                </label>
              ))}
            <button
              type="button"
              onClick={() => onChange(rules.filter((_, i) => i !== index))}
            >
              Remove rule
            </button>
          </div>
        );
      })}
      {candidates.length ? (
        <button
          type="button"
          onClick={() =>
            onChange([
              ...rules,
              {
                id: crypto.randomUUID(),
                sourceFieldId: candidates[0].id,
                operator: "equals",
                value: "",
              },
            ])
          }
        >
          Add rule
        </button>
      ) : (
        <p>Add a data field above this component to reference it.</p>
      )}
    </div>
  );
}
