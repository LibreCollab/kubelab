import { createHash } from "node:crypto";

const PRECACHE_EXTENSIONS = new Set([
  ".html",
  ".js",
  ".css",
  ".svg",
  ".webmanifest",
  ".png",
  ".woff2",
]);

export type PrecacheFileInput = string | { path: string; content: Buffer | string };

export interface PrecacheManifest {
  cacheName: string;
  urls: string[];
}

export function buildPrecacheManifest(files: PrecacheFileInput[]): PrecacheManifest {
  const entries = new Map<string, Buffer | string | undefined>();

  for (const item of files) {
    const rawPath = typeof item === "string" ? item : item.path;
    const normalized = rawPath.replaceAll("\\", "/").replace(/^\/+/, "");
    if (normalized.length === 0 || normalized === "sw.js" || normalized.endsWith(".map")) {
      continue;
    }
    const dot = normalized.lastIndexOf(".");
    if (dot === -1 || !PRECACHE_EXTENSIONS.has(normalized.slice(dot).toLowerCase())) {
      continue;
    }
    entries.set(`/${normalized}`, typeof item === "string" ? undefined : item.content);
  }

  const urls = Array.from(new Set(["/", ...entries.keys()])).sort((a, b) => a.localeCompare(b));
  const hasher = createHash("sha256");
  for (const url of urls) {
    hasher.update(url);
    hasher.update("\0");
    const content = entries.get(url);
    if (content !== undefined) {
      hasher.update(content);
    }
    hasher.update("\n");
  }

  return {
    cacheName: `kubelab-static-${hasher.digest("hex").slice(0, 10)}`,
    urls,
  };
}
