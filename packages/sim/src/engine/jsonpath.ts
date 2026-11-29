/**
 * Deterministic Kubernetes-style JSONPath and custom-columns evaluator.
 * Supports common CKA/CKAD/CKS exam expressions without eval:
 * - Path traversal: .metadata.name, .spec.containers[0].image, .items[*].status.podIP
 * - Quoted/bracket keys: .metadata.labels['app.kubernetes.io/name']
 * - Simple equality filters: .items[?(@.status.phase=='Running')].metadata.name
 * - Range loops: {range .items[*]}{.metadata.name}{"\t"}{.status.podIP}{"\n"}{end}
 * - String literals: {"\n"}, {"\t"}, {" "}
 */

type PathStep =
  | { kind: "field"; key: string }
  | { kind: "index"; index: number }
  | { kind: "wildcard" }
  | { kind: "filter"; path: string; expected: string };

function findMatchingBracket(path: string, openIndex: number): number {
  let depth = 0;
  let quote: "'" | '"' | undefined;
  for (let index = openIndex; index < path.length; index += 1) {
    const ch = path[index];
    if (quote !== undefined) {
      if (ch === "\\" && index + 1 < path.length) {
        index += 1;
        continue;
      }
      if (ch === quote) {
        quote = undefined;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === "[") {
      depth += 1;
    } else if (ch === "]") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

function parsePathSteps(rawPath: string): PathStep[] {
  const path = rawPath.trim().replace(/^\$/, "");
  const steps: PathStep[] = [];
  let cursor = 0;

  while (cursor < path.length) {
    const char = path[cursor];
    if (char === ".") {
      cursor += 1;
      continue;
    }
    if (char === "[") {
      const close = findMatchingBracket(path, cursor);
      if (close === -1) {
        break;
      }
      const inside = path.slice(cursor + 1, close).trim();
      cursor = close + 1;
      if (inside === "*") {
        steps.push({ kind: "wildcard" });
      } else if (inside.startsWith("?(") && inside.endsWith(")")) {
        const expr = inside.slice(2, -1).trim();
        const eqIndex = expr.indexOf("==");
        if (eqIndex !== -1) {
          const left = expr.slice(0, eqIndex).trim().replace(/^@/, "");
          const right = expr
            .slice(eqIndex + 2)
            .trim()
            .replace(/^['"]|['"]$/g, "");
          steps.push({ kind: "filter", path: left, expected: right });
        }
      } else if (
        (inside.startsWith("'") && inside.endsWith("'")) ||
        (inside.startsWith('"') && inside.endsWith('"'))
      ) {
        steps.push({ kind: "field", key: inside.slice(1, -1) });
      } else if (/^\d+$/.test(inside)) {
        steps.push({ kind: "index", index: Number(inside) });
      } else {
        steps.push({ kind: "field", key: inside });
      }
      continue;
    }
    let end = cursor;
    while (end < path.length && path[end] !== "." && path[end] !== "[") {
      end += 1;
    }
    const key = path.slice(cursor, end);
    if (key.length > 0) {
      steps.push({ kind: "field", key });
    }
    cursor = end;
  }

  return steps;
}

export function resolveJsonPath(root: unknown, rawPath: string): unknown[] {
  const steps = parsePathSteps(rawPath);
  let current: unknown[] = [root];

  for (const step of steps) {
    const next: unknown[] = [];
    for (const value of current) {
      if (value === null || value === undefined) {
        continue;
      }
      if (step.kind === "wildcard") {
        if (Array.isArray(value)) {
          next.push(...value);
        } else if (typeof value === "object") {
          next.push(...Object.values(value as Record<string, unknown>));
        }
      } else if (step.kind === "index") {
        if (Array.isArray(value) && step.index >= 0 && step.index < value.length) {
          next.push(value[step.index]);
        }
      } else if (step.kind === "filter") {
        if (Array.isArray(value)) {
          for (const item of value) {
            const matched = resolveJsonPath(item, step.path).some(
              (candidate) => String(candidate) === step.expected,
            );
            if (matched) {
              next.push(item);
            }
          }
        }
      } else if (typeof value === "object" && !Array.isArray(value)) {
        const record = value as Record<string, unknown>;
        if (Object.hasOwn(record, step.key)) {
          next.push(record[step.key]);
        }
      }
    }
    current = next;
  }

  return current;
}

function formatJsonPathValue(value: unknown): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return String(value);
}

function unescapeLiteral(raw: string): string {
  return raw
    .replaceAll("\\n", "\n")
    .replaceAll("\\t", "\t")
    .replaceAll("\\r", "\r")
    .replaceAll('\\"', '"')
    .replaceAll("\\'", "'");
}

function findClosingBrace(template: string, openIndex: number): number {
  let quote: "'" | '"' | undefined;
  for (let index = openIndex + 1; index < template.length; index += 1) {
    const ch = template[index];
    if (quote !== undefined) {
      if (ch === "\\" && index + 1 < template.length) {
        index += 1;
        continue;
      }
      if (ch === quote) {
        quote = undefined;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === "}") {
      return index;
    }
  }
  return -1;
}

function findMatchingEnd(template: string, startIndex: number): number {
  let depth = 1;
  let cursor = startIndex;
  while (cursor < template.length) {
    const open = template.indexOf("{", cursor);
    if (open === -1) {
      return -1;
    }
    const close = findClosingBrace(template, open);
    if (close === -1) {
      return -1;
    }
    const expr = template.slice(open + 1, close).trim();
    if (expr.startsWith("range ")) {
      depth += 1;
    } else if (expr === "end") {
      depth -= 1;
      if (depth === 0) {
        return open;
      }
    }
    cursor = close + 1;
  }
  return -1;
}

function evalTemplate(data: unknown, template: string): string {
  let output = "";
  let cursor = 0;

  while (cursor < template.length) {
    const open = template.indexOf("{", cursor);
    if (open === -1) {
      output += template.slice(cursor);
      break;
    }
    output += template.slice(cursor, open);
    const close = findClosingBrace(template, open);
    if (close === -1) {
      output += template.slice(open);
      break;
    }
    const expr = template.slice(open + 1, close).trim();
    cursor = close + 1;

    if (expr.startsWith("range ")) {
      const endIndex = findMatchingEnd(template, cursor);
      if (endIndex === -1) {
        return output;
      }
      const endClose = findClosingBrace(template, endIndex);
      const rangePath = expr.slice("range ".length).trim();
      const body = template.slice(cursor, endIndex);
      cursor = endClose === -1 ? template.length : endClose + 1;
      const items = resolveJsonPath(data, rangePath).flatMap((entry) =>
        Array.isArray(entry) ? entry : [entry],
      );
      for (const item of items) {
        output += evalTemplate(item, body);
      }
      continue;
    }

    if (
      (expr.startsWith('"') && expr.endsWith('"')) ||
      (expr.startsWith("'") && expr.endsWith("'"))
    ) {
      output += unescapeLiteral(expr.slice(1, -1));
      continue;
    }

    const values = resolveJsonPath(data, expr)
      .map(formatJsonPathValue)
      .filter((entry) => entry.length > 0);
    output += values.join(" ");
  }

  return output;
}

export function evaluateJsonPath(data: unknown, expression: string): string {
  const trimmed = expression.trim();
  if (!trimmed.includes("{")) {
    return resolveJsonPath(data, trimmed)
      .map(formatJsonPathValue)
      .filter((entry) => entry.length > 0)
      .join(" ");
  }
  return evalTemplate(data, trimmed);
}

export function evaluateCustomColumns(
  objects: unknown[],
  spec: string,
): { headers: string[]; rows: string[][] } {
  const columns = spec.split(",").map((pair) => {
    const colon = pair.indexOf(":");
    const rawPath = pair.slice(colon + 1).trim();
    const path =
      rawPath.startsWith("{") && rawPath.endsWith("}") ? rawPath.slice(1, -1).trim() : rawPath;
    return {
      header: pair.slice(0, colon).trim(),
      path,
    };
  });

  const headers = columns.map((column) => column.header);
  const rows = objects.map((object) =>
    columns.map((column) => {
      const values = resolveJsonPath(object, column.path)
        .map(formatJsonPathValue)
        .filter((entry) => entry.length > 0);
      return values.length > 0 ? values.join(",") : "<none>";
    }),
  );

  return { headers, rows };
}
