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

  it("produces a deterministic cache name regardless of input order", () => {
    const first = buildPrecacheManifest(["assets/a.js", "assets/b.css", "index.html"]);
    const second = buildPrecacheManifest(["index.html", "assets/b.css", "assets/a.js"]);
    expect(first.cacheName).toBe(second.cacheName);
    expect(first.urls).toEqual(second.urls);
  });
});
