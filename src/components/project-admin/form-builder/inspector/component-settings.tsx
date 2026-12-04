import { useRef } from "react";
import type { FormField, TypeSpecificConfig } from "@/lib/form-builder/types";
import { NumberSetting, Selection } from "./settings-controls";
import styles from "./component-settings.module.css";

export function ComponentSettings({
  field,
  update,
  fields,
}: {
  field: FormField;
  update: (change: Partial<FormField>) => void;
  fields: FormField[];
}) {
  const config = field.typeConfig;
  const set = (change: Partial<TypeSpecificConfig>) =>
    update({ typeConfig: { ...config, ...change } });
  const formula = useRef<HTMLTextAreaElement>(null);
  function insert(text: string) {
    const start = formula.current?.selectionStart ?? field.formula.length;
    const end = formula.current?.selectionEnd ?? start;
    update({
      formula: field.formula.slice(0, start) + text + field.formula.slice(end),
    });
    requestAnimationFrame(() => {
      const position = start + text.length - (text === "SUM()" ? 1 : 0);
      formula.current?.focus();
      formula.current?.setSelectionRange(position, position);
    });
  }
  let controls;
  switch (field.type) {
    case "toggle":
      controls = (
        <>
          <label>
            ON label
            <input
              value={field.toggleOnLabel}
              onChange={(e) => update({ toggleOnLabel: e.target.value })}
            />
          </label>
          <label>
            OFF label
            <input
              value={field.toggleOffLabel}
              onChange={(e) => update({ toggleOffLabel: e.target.value })}
            />
          </label>
        </>
      );
      break;
    case "number":
      controls = (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={config.allowDecimals ?? config.decimals !== 0}
            onChange={(e) => set({ allowDecimals: e.target.checked })}
          />
          Allow decimals
        </label>
      );
      break;
    case "image-capture":
      controls = (
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={config.watermark ?? false}
            onChange={(e) => set({ watermark: e.target.checked })}
          />
          GPS and timestamp watermark
        </label>
      );
      break;
    case "time-range":
      controls = (
        <Selection
          label="Time format"
          choices={["12h", "24h"] as const}
          value={config.timeFormat ?? "24h"}
          onChange={(timeFormat) => set({ timeFormat })}
        />
      );
      break;
    case "gps-location":
      controls = (
        <NumberSetting
          label="Target accuracy (metres)"
          value={config.accuracyMeters}
          min={1}
          onChange={(accuracyMeters) => set({ accuracyMeters })}
        />
      );
      break;
    case "geo-fencing":
      controls = (
        <>
          <NumberSetting
            label="Radius (metres)"
            value={config.radiusMeters ?? 100}
            min={1}
            onChange={(radiusMeters) => set({ radiusMeters })}
          />
          <Selection
            label="Coordinate source"
            choices={["store-master", "user-master"] as const}
            value={config.latLongSource ?? "store-master"}
            onChange={(latLongSource) => set({ latLongSource })}
          />
        </>
      );
      break;
    case "phone":
      controls = (
        <label>
          Country code prefix
          <input
            type="tel"
            placeholder="+91"
            value={config.countryCode ?? ""}
            onChange={(e) => set({ countryCode: e.target.value })}
          />
        </label>
      );
      break;
    case "rating":
      controls = (
        <label>
          Maximum stars
          <select
            value={config.maxStars ?? 5}
            onChange={(e) => set({ maxStars: Number(e.target.value) })}
          >
            {[3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      );
      break;
    case "barcode-qr":
      controls = (
        <>
          <Selection
            label="Code type"
            choices={["any", "barcode", "qr"] as const}
            value={config.codeType ?? "any"}
            onChange={(codeType) => set({ codeType })}
          />
          <Selection
            label="Validate against"
            choices={["none", "product-master", "store-master", "user-master"]}
            value={
              config.barcodeMaster ??
              (config.validateAgainstMaster ? "product-master" : "none")
            }
            onChange={(barcodeMaster) =>
              set({
                barcodeMaster,
                validateAgainstMaster: barcodeMaster !== "none",
              })
            }
          />
        </>
      );
      break;
    case "calculation":
      controls = (
        <>
          <h3>Formula builder</h3>
          <div className={styles.pills}>
            {["+", "−", "×", "÷", "SUM()", "(", ")"].map((op) => (
              <button type="button" key={op} onClick={() => insert(op)}>
                {op}
              </button>
            ))}
          </div>
          <div className={styles.pills}>
            {fields
              .filter(
                (f) =>
                  f.id !== field.id &&
                  ["number", "rating", "calculation", "formula"].includes(
                    f.type,
                  ),
              )
              .map((f) => (
                <button
                  type="button"
                  key={f.id}
                  onClick={() => insert(`{${f.label}}`)}
                >
                  {f.label}
                </button>
              ))}
          </div>
          <label>
            Formula
            <textarea
              ref={formula}
              value={field.formula}
              onChange={(e) => update({ formula: e.target.value })}
            />
          </label>
          <Selection
            label="Result format"
            choices={["number", "currency", "percentage"] as const}
            value={field.formulaResultFormat}
            onChange={(formulaResultFormat) => update({ formulaResultFormat })}
          />
        </>
      );
      break;
    case "add-more-block":
      controls = (
        <>
          <label>
            Button label
            <input
              value={field.addMoreLabel}
              onChange={(e) => update({ addMoreLabel: e.target.value })}
            />
          </label>
          <NumberSetting
            label="Minimum entries"
            value={field.addMoreMin}
            onChange={(v) => update({ addMoreMin: v ?? 0 })}
          />
          <NumberSetting
            label="Maximum entries"
            value={field.addMoreMax}
            min={1}
            onChange={(v) => update({ addMoreMax: v ?? 1 })}
          />
        </>
      );
      break;
    case "info-label":
      controls = (
        <label>
          Content
          <textarea
            value={field.content ?? ""}
            onChange={(e) => update({ content: e.target.value })}
          />
        </label>
      );
      break;
    case "conditional-logic":
      controls = (
        <Selection
          label="Action for the next field"
          choices={["show", "hide"] as const}
          value={field.conditionAction}
          onChange={(conditionAction) => update({ conditionAction })}
        />
      );
      break;
    default:
      return null;
  }
  return <div className={styles.group}>{controls}</div>;
}
