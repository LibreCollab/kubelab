import { beforeEach, describe, expect, it, vi } from "vitest";

import { applyTheme, readStoredTheme } from "./theme";

describe("theme", () => {
  const storage = new Map<string, string>();

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value);
        },
      },
    });
  });

  it("defaults to dark mode when no preference is stored", () => {
    expect(readStoredTheme()).toBe("dark");
  });

  it("returns stored light or dark preference and ignores invalid values", () => {
    storage.set("kubelab-theme", "light");
    expect(readStoredTheme()).toBe("light");

    storage.set("kubelab-theme", "dark");
    expect(readStoredTheme()).toBe("dark");

    storage.set("kubelab-theme", "sepia");
    expect(readStoredTheme()).toBe("dark");
  });

  it("applies dataset theme, theme-color meta, and persists preference", () => {
    const meta = { content: "" };
    const doc = {
      documentElement: { dataset: {} as Record<string, string> },
      querySelector: () => meta,
    };
    vi.stubGlobal("document", doc);

    applyTheme("light");
    expect(doc.documentElement.dataset.theme).toBe("light");
    expect(meta.content).toBe("#faf9f6");
    expect(storage.get("kubelab-theme")).toBe("light");

    applyTheme("dark");
    expect(doc.documentElement.dataset.theme).toBe("dark");
    expect(meta.content).toBe("#111113");
    expect(storage.get("kubelab-theme")).toBe("dark");
  });
});
