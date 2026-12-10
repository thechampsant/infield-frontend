import type { FormField } from "./types";

// Keep display names separate from the keys used to store row answers.
export function listViewColumns(field: FormField) {
  const data = field.dataSource!;
  const names = [
    ...data.readOnlyColumns,
    ...data.editableColumns.map((c) => c.name),
  ];
  if (!names.length)
    throw new Error(`${field.label}: select at least one table column.`);
  if (new Set(names).size !== names.length)
    throw new Error(
      `${field.label}: each table column needs a different name.`,
    );
  return names.map((name, order) => {
    const column = data.editableColumns.find((c) => c.name === name);
    const type = column?.type ?? "text";
    if (
      type === "number" &&
      column?.min != null &&
      column.max != null &&
      column.min > column.max
    ) {
      throw new Error(`${field.label} / ${name}: minimum exceeds maximum.`);
    }
    const udfTypes = {
      text: "STRING",
      number: "NUMBER",
      alphanumeric: "STRING",
      date: "DATE",
      dropdown: "DROPDOWN",
    };
    return {
      fieldKey: `column_${encodeURIComponent(name).replaceAll(".", "%2E")}`,
      label: name,
      order,
      type: udfTypes[type],
      required: column?.required ?? false,
      status: true,
      config: {
        isReadOnly: !column,
        ...(type === "text" && { componentType: "SHORT_TEXT" }),
        ...(type === "dropdown" && { options: column?.options ?? [] }),
        ...(type === "number" && {
          validation: { minValue: column?.min, maxValue: column?.max },
        }),
        ...(type === "alphanumeric" && {
          componentType: "ALPHANUMERIC",
          validation: { pattern: "^[A-Za-z0-9]+$" },
        }),
      },
    };
  });
}
