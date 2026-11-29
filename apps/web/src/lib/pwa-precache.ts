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

export interface PrecacheManifest {
  cacheName: string;
  urls: string[];
}

export function buildPrecacheManifest(relativeFiles: string[]): PrecacheManifest {
  const assetUrls = relativeFiles
    .map((file) => file.replaceAll("\\", "/").replace(/^\/+/, ""))
    .filter((file) => {
      if (file.length === 0 || file === "sw.js" || file.endsWith(".map")) {
        return false;
      }
      const dot = file.lastIndexOf(".");
      if (dot === -1) {
        return false;
      }
      return PRECACHE_EXTENSIONS.has(file.slice(dot).toLowerCase());
    })
    .map((file) => `/${file}`);

  const urls = Array.from(new Set(["/", ...assetUrls])).sort((a, b) => a.localeCompare(b));
  const hash = createHash("sha256").update(urls.join("\n")).digest("hex").slice(0, 10);

  return {
    cacheName: `kubelab-static-${hash}`,
    urls,
  };
}
