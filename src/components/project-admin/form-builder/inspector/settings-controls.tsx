import { useEffect, useRef, useState } from "react";
import {
  downloadSettingsTemplate,
  readSettingsTable,
} from "@/lib/form-builder/settings-upload";
import styles from "./component-settings.module.css";

export function Choices({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: readonly string[];
  value: string[];
  onChange: (values: string[]) => void;
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className={styles.pills}>
        {choices.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value.includes(option)}
            onClick={() =>
              onChange(
                value.includes(option)
                  ? value.filter((v) => v !== option)
                  : [...value, option],
              )
            }
          >
            {option}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Selection<T extends string>({
  label,
  choices,
  value,
  onChange,
}: {
  label: string;
  choices: readonly T[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {choices.map((choice) => (
          <option key={choice} value={choice}>
            {choice.replaceAll("-", " ")}
          </option>
        ))}
      </select>
    </label>
  );
}

export function NumberSetting({
  label,
  value,
  onChange,
  min = 0,
}: {
  label: string;
  value?: number;
  min?: number;
  onChange: (value?: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        type="number"
        min={Number.isFinite(min) ? min : undefined}
        value={value ?? ""}
        onChange={(e) =>
          onChange(e.target.value === "" ? undefined : e.target.valueAsNumber)
        }
      />
    </label>
  );
}

// Keep the trailing comma while the user is still typing a list.
export function NamesInput({
  label,
  values,
  onChange,
}: {
  label: string;
  values: string[];
  onChange: (values: string[]) => void;
}) {
  const joined = values.join(", ");
  const [draft, setDraft] = useState(joined);
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setDraft(joined);
  }, [joined]);
  return (
    <label>
      {label}
      <input
        value={draft}
        onFocus={() => {
          editing.current = true;
        }}
        onBlur={() => {
          editing.current = false;
          setDraft(joined);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange([
            ...new Set(
              e.target.value
                .split(",")
                .map((v) => v.trim())
                .filter(Boolean),
            ),
          ]);
        }}
      />
    </label>
  );
}

export function TableUpload({
  headers,
  loaded,
  onLoad,
}: {
  headers: string[];
  loaded: string;
  onLoad: (data: Awaited<ReturnType<typeof readSettingsTable>>) => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={() =>
          downloadSettingsTemplate(headers).catch(() =>
            setError("Could not download the template."),
          )
        }
      >
        Download Excel template
      </button>
      <label>
        Upload Excel or CSV
        <input
          type="file"
          disabled={busy}
          accept=".xlsx,.csv"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            setBusy(true);
            setError("");
            try {
              const data = await readSettingsTable(file);
              if (active.current) onLoad(data);
            } catch (err) {
              if (active.current)
                setError(
                  err instanceof Error
                    ? err.message
                    : "Could not read this file.",
                );
            } finally {
              if (active.current) setBusy(false);
            }
          }}
        />
      </label>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
      <span role="status">{busy ? "Reading file…" : loaded}</span>
    </>
  );
}
