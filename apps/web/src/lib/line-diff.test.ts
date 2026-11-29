import { describe, expect, it } from "vitest";

import { diffLines } from "./line-diff";

describe("diffLines", () => {
  it("marks unchanged content as context lines", () => {
    const lines = diffLines("kind: Pod\nname: web", "kind: Pod\nname: web");
    expect(lines).toEqual([
      { kind: "context", text: "kind: Pod", oldLine: 1, newLine: 1 },
      { kind: "context", text: "name: web", oldLine: 2, newLine: 2 },
    ]);
  });

  it("identifies added and removed lines", () => {
    const lines = diffLines("replicas: 1\nimage: nginx", "replicas: 3\nimage: nginx\nport: 80");
    expect(lines.filter((line) => line.kind === "removed").map((line) => line.text)).toEqual([
      "replicas: 1",
    ]);
    expect(lines.filter((line) => line.kind === "added").map((line) => line.text)).toEqual([
      "replicas: 3",
      "port: 80",
    ]);
  });
});
