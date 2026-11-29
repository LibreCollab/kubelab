import { describe, expect, it } from "vitest";
import { buildPrecacheManifest } from "./pwa-precache";

describe("buildPrecacheManifest", () => {
  it("includes static assets and hashed chunks while excluding sourcemaps and sw.js", () => {
    const manifest = buildPrecacheManifest([
      "index.html",
      "favicon.svg",
      "manifest.webmanifest",
      "sw.js",
      "CNAME",
      "assets/index-ABC123.js",
      "assets/index-ABC123.js.map",
      "assets/exam-kcna-DEF456.js",
      "assets/index-GHI789.css",
    ]);

    expect(manifest.cacheName).toMatch(/^kubelab-static-[0-9a-f]{10}$/);
    expect(manifest.urls).toEqual([
      "/",
      "/assets/exam-kcna-DEF456.js",
      "/assets/index-ABC123.js",
      "/assets/index-GHI789.css",
      "/favicon.svg",
      "/index.html",
      "/manifest.webmanifest",
    ]);
  });

  it("produces a deterministic cache name regardless of input order and changes when content changes", () => {
    const first = buildPrecacheManifest([
      { path: "assets/a.js", content: "console.log(1)" },
      { path: "index.html", content: "<html>v1</html>" },
    ]);
    const second = buildPrecacheManifest([
      { path: "index.html", content: "<html>v1</html>" },
      { path: "assets/a.js", content: "console.log(1)" },
    ]);
    const modified = buildPrecacheManifest([
      { path: "index.html", content: "<html>v2</html>" },
      { path: "assets/a.js", content: "console.log(1)" },
    ]);
    expect(first.cacheName).toBe(second.cacheName);
    expect(first.cacheName).not.toBe(modified.cacheName);
    expect(first.urls).toEqual(second.urls);
  });
});
