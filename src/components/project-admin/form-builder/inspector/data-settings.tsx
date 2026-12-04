import type {
  DataSourceConfig,
  EditableColumn,
  FormField,
} from "@/lib/form-builder/types";
import {
  newDataSource,
  sourceColumns,
} from "@/lib/form-builder/component-settings";
import {
  Choices,
  NamesInput,
  NumberSetting,
  Selection,
  TableUpload,
} from "./settings-controls";
import styles from "./component-settings.module.css";

export function OptionSettings({
  field,
  update,
}: {
  field: FormField;
  update: (changes: Partial<FormField>) => void;
}) {
  if (field.optionsSource === "excel") {
    return (
      <div className={styles.group}>
        <TableUpload
          headers={["Value"]}
          loaded={`${field.excelOptionsCount} values loaded`}
          onLoad={({ headers, rows }) => {
            if (headers.length !== 1)
              throw new Error(
                "Use one column of values with a heading in row 1.",
              );
            const excelOptions = rows.map((row) => row[0]);
            update({ excelOptions, excelOptionsCount: excelOptions.length });
          }}
        />
      </div>
    );
  }
  const mapping = field.optionsSource === "from-mapping";
  if (!mapping && field.optionsSource !== "from-master") return null;
  const choices = mapping
    ? ["store-mapping", "pjp", "product-mapping"]
    : ["product-master", "store-master", "user-master"];
  const selected = field.masterEntity || "";
  const columns =
    field.displayColumns ?? (field.masterField ? [field.masterField] : []);
  return (
    <div className={styles.group}>
      <label>
        {mapping ? "Mapping" : "Master"}
        <select
          value={selected}
          onChange={(e) =>
            update({
              masterEntity: e.target.value,
              displayColumns: [],
              masterField: "",
            })
          }
        >
          <option value="">Select a source</option>
          {choices.map((s) => (
            <option key={s} value={s}>
              {s.replaceAll("-", " ")}
            </option>
          ))}
        </select>
      </label>
      {selected && (
        <Choices
          label="Display columns"
          choices={sourceColumns[selected] ?? []}
          value={columns}
          onChange={(displayColumns) =>
            update({ displayColumns, masterField: displayColumns[0] ?? "" })
          }
        />
      )}
      {columns.length > 0 && <p>Preview: {columns.join(" + ")}</p>}
    </div>
  );
}

export function DataSettings({
  field,
  update,
}: {
  field: FormField;
  update: (changes: Partial<FormField>) => void;
}) {
  const table = field.type === "list-view";
  const mode = table ? "table" : "hierarchy";
  const data = field.dataSource ?? newDataSource(mode);
  const set = (changes: Partial<DataSourceConfig>) =>
    update({ dataSource: { ...data, ...changes } });
  const custom = data.source === "custom";
  const columns = custom ? (data.headers ?? []) : sourceColumns[data.source];
  const changeColumn = (i: number, patch: Partial<EditableColumn>) =>
    set({
      editableColumns: data.editableColumns.map((col, index) =>
        i === index ? { ...col, ...patch } : col,
      ),
    });
  return (
    <div className={styles.group}>
      <h3>{table ? "List view" : "Dropdown hierarchy"}</h3>
      <Selection
        label="Configuration"
        choices={[mode, "linked"] as const}
        value={data.mode ?? mode}
        onChange={(next) =>
          update({
            dataSource:
              next === "linked"
                ? { ...newDataSource(mode, "custom"), mode: "linked" }
                : newDataSource(mode),
          })
        }
      />
      {data.mode !== "linked" && (
        <>
          <Selection
            label="Data source"
            choices={["product-master", "store-master", "custom"] as const}
            value={data.source}
            onChange={(next) =>
              update({
                dataSource: {
                  ...newDataSource(mode, next),
                  editableColumns: data.editableColumns,
                },
              })
            }
          />
          {custom && (
            <>
              <label>
                Master name
                <input
                  value={data.customName}
                  onChange={(e) => set({ customName: e.target.value })}
                />
              </label>
              {!data.rows?.length && (
                <NamesInput
                  label="Column headings (comma separated)"
                  values={columns}
                  onChange={(headers) => set({ headers })}
                />
              )}
              <TableUpload
                headers={
                  columns.length
                    ? columns
                    : table
                      ? ["Item"]
                      : ["Region", "State", "City"]
                }
                loaded={
                  data.rows?.length ? `${data.rows.length} rows loaded` : ""
                }
                onLoad={({ headers, rows }) => {
                  const keep = (values: string[]) =>
                    values.filter((v) => headers.includes(v));
                  set({
                    headers,
                    rows,
                    chainLevels: data.chainLevels.length
                      ? keep(data.chainLevels)
                      : headers,
                    filterColumns: keep(data.filterColumns),
                    readOnlyColumns: keep(data.readOnlyColumns),
                  });
                }}
              />
            </>
          )}
          {!table && (
            <>
              <Choices
                label="Chain levels (select in order)"
                choices={columns}
                value={data.chainLevels}
                onChange={(chainLevels) => set({ chainLevels })}
              />
              {data.chainLevels.length > 0 && (
                <p>{data.chainLevels.join(" → ")}</p>
              )}
            </>
          )}
          {table && (
            <>
              <Choices
                label="Filter dropdowns"
                choices={columns}
                value={data.filterColumns}
                onChange={(filterColumns) => set({ filterColumns })}
              />
              <Choices
                label="Read-only columns"
                choices={columns}
                value={data.readOnlyColumns}
                onChange={(readOnlyColumns) => set({ readOnlyColumns })}
              />
              <NamesInput
                label="Editable column names (comma separated)"
                values={data.editableColumns.map((c) => c.name)}
                onChange={(names) =>
                  set({
                    editableColumns: names.map((name, index) => {
                      const exact = data.editableColumns.find(
                        (c) => c.name === name,
                      );
                      const previous = data.editableColumns[index];
                      return (
                        exact ??
                        (previous && !names.includes(previous.name)
                          ? { ...previous, name }
                          : { name, type: "text", required: false })
                      );
                    }),
                  })
                }
              />
              {data.editableColumns.map((col, index) => (
                <fieldset key={col.name} className={styles.row}>
                  <legend>{col.name}</legend>
                  <Selection
                    label="Column type"
                    choices={
                      [
                        "text",
                        "number",
                        "dropdown",
                        "alphanumeric",
                        "date",
                      ] as const
                    }
                    value={col.type}
                    onChange={(type) => changeColumn(index, { type })}
                  />
                  <label className={styles.check}>
                    <input
                      type="checkbox"
                      checked={col.required}
                      onChange={(e) =>
                        changeColumn(index, { required: e.target.checked })
                      }
                    />
                    Required
                  </label>
                  {col.type === "number" && (
                    <>
                      <NumberSetting
                        label="Minimum"
                        min={-Infinity}
                        value={col.min}
                        onChange={(min) => changeColumn(index, { min })}
                      />
                      <NumberSetting
                        label="Maximum"
                        min={-Infinity}
                        value={col.max}
                        onChange={(max) => changeColumn(index, { max })}
                      />
                    </>
                  )}
                  {col.type === "dropdown" && (
                    <NamesInput
                      label="Options (comma separated)"
                      values={col.options ?? []}
                      onChange={(options) => changeColumn(index, { options })}
                    />
                  )}
                </fieldset>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
