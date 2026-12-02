import type { FormField } from "./types";

type FormulaToken =
  | { type: "field"; fieldKey: string }
  | { type: "constant"; value: number }
  | { type: "paren"; paren: "OPEN" | "CLOSE" }
  | { type: "operator"; operator: string };

const operators: Record<string, string> = {
  "+": "ADD",
  "-": "SUBTRACT",
  "−": "SUBTRACT",
  "*": "MULTIPLY",
  "×": "MULTIPLY",
  "/": "DIVIDE",
  "÷": "DIVIDE",
};

// Convert the editor notation to the UDF evaluator's tokens. SUM(a,b) becomes (a+b).
export function calculationTokens(
  field: FormField,
  fields: FormField[],
): FormulaToken[] {
  const input = field.formula.trim();
  const lexer =
    /\s+|\{[^{}]+\}|SUM\s*\(|(?:\d+(?:\.\d*)?|\.\d+)|[+−×÷*/(),-]/giy;
  const tokens: FormulaToken[] = [];
  const groups: boolean[] = [];
  const invalid = (message: string): never => {
    throw new Error(`${field.label}: ${message}`);
  };
  let expectsValue = true;
  let pos = 0;
  while (pos < input.length) {
    lexer.lastIndex = pos;
    const match = lexer.exec(input);
    if (!match) return invalid("Unrecognized formula token.");
    pos = lexer.lastIndex;
    const part = match[0].trim();
    if (!part) continue;
    if (part === "(" || /^SUM/i.test(part)) {
      if (!expectsValue)
        return invalid("Expected an operator before the parenthesis.");
      groups.push(part !== "(");
      tokens.push({ type: "paren", paren: "OPEN" });
    } else if (part === ")") {
      if (expectsValue || !groups.length)
        return invalid("Unexpected closing parenthesis.");
      groups.pop();
      tokens.push({ type: "paren", paren: "CLOSE" });
    } else if (operators[part] || part === ",") {
      if (expectsValue || (part === "," && !groups.at(-1)))
        return invalid("Expected a value or a valid SUM argument.");
      tokens.push({
        type: "operator",
        operator: part === "," ? "ADD" : operators[part],
      });
      expectsValue = true;
    } else {
      if (!expectsValue) return invalid("Expected an operator between values.");
      if (part.startsWith("{")) {
        const label = part.slice(1, -1);
        const candidates = fields.filter(
          (f) =>
            f.id !== field.id &&
            ["number", "rating", "calculation", "formula"].includes(f.type) &&
            (f.label === label || f.id === label),
        );
        if (candidates.length !== 1)
          return invalid(`Choose a unique numeric field for {${label}}.`);
        tokens.push({ type: "field", fieldKey: candidates[0].id });
      } else tokens.push({ type: "constant", value: Number(part) });
      expectsValue = false;
    }
  }
  if (expectsValue || groups.length)
    return invalid("Complete the formula before publishing.");
  return tokens;
}
