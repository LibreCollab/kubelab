export interface DiffLine {
  kind: "context" | "added" | "removed";
  text: string;
  oldLine?: number;
  newLine?: number;
}

/**
 * Pure deterministic line-by-line LCS diff for YAML manifest previews.
 */
export function diffLines(before: string, after: string): DiffLine[] {
  const oldLines = before.length === 0 ? [] : before.split("\n");
  const newLines = after.length === 0 ? [] : after.split("\n");
  const rows = oldLines.length;
  const cols = newLines.length;

  const dp: number[][] = Array.from({ length: rows + 1 }, () =>
    Array.from({ length: cols + 1 }, () => 0),
  );

  for (let i = rows - 1; i >= 0; i -= 1) {
    const row = dp[i];
    const nextRow = dp[i + 1];
    if (row === undefined || nextRow === undefined) {
      continue;
    }
    for (let j = cols - 1; j >= 0; j -= 1) {
      if (oldLines[i] === newLines[j]) {
        row[j] = (nextRow[j + 1] ?? 0) + 1;
      } else {
        row[j] = Math.max(nextRow[j] ?? 0, row[j + 1] ?? 0);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    const oldLine = oldLines[i] ?? "";
    const newLine = newLines[j] ?? "";
    if (oldLine === newLine) {
      result.push({ kind: "context", text: oldLine, oldLine: i + 1, newLine: j + 1 });
      i += 1;
      j += 1;
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      result.push({ kind: "removed", text: oldLine, oldLine: i + 1 });
      i += 1;
    } else {
      result.push({ kind: "added", text: newLine, newLine: j + 1 });
      j += 1;
    }
  }
  while (i < rows) {
    result.push({ kind: "removed", text: oldLines[i] ?? "", oldLine: i + 1 });
    i += 1;
  }
  while (j < cols) {
    result.push({ kind: "added", text: newLines[j] ?? "", newLine: j + 1 });
    j += 1;
  }
  return result;
}
