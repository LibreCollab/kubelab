import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { buildPrecacheManifest } from "./src/lib/pwa-precache";

const apiTarget = process.env.KUBELAB_API_PROXY ?? "http://localhost:8080";
const webPort = Number(process.env.KUBELAB_WEB_PORT ?? "5173");

function cspMeta(): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");

  return {
    name: "kubelab-csp-meta",
    apply: "build",
    transformIndexHtml(html) {
      return {
        html,
        tags: [
          {
            tag: "meta",
            attrs: { "http-equiv": "Content-Security-Policy", content: policy },
            injectTo: "head-prepend",
          },
        ],
      };
    },
  };
}

function collectFiles(rootDir: string, currentDir = rootDir): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = join(currentDir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(rootDir, fullPath));
    } else if (entry.isFile()) {
      results.push(relative(rootDir, fullPath));
    }
  }
  return results;
}

function pwaPrecache(): Plugin {
  let outDir = "dist";
  return {
    name: "kubelab-pwa-precache",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = join(outDir, "sw.js");
      let source: string;
      try {
        source = readFileSync(swPath, "utf8");
      } catch {
        return;
      }
      const cachePlaceholder = 'const CACHE_NAME = "kubelab-static-dev";';
      const assetsPlaceholder =
        'const CORE_ASSETS = ["/", "/index.html", "/favicon.svg", "/manifest.webmanifest"];';
      if (!source.includes(cachePlaceholder) || !source.includes(assetsPlaceholder)) {
        throw new Error(
          "pwaPrecache: expected CACHE_NAME and CORE_ASSETS placeholders in public/sw.js",
        );
      }
      const manifest = buildPrecacheManifest(
        collectFiles(outDir).map((relPath) => ({
          path: relPath,
          content: readFileSync(join(outDir, relPath)),
        })),
      );
      const updated = source
        .replace(cachePlaceholder, `const CACHE_NAME = ${JSON.stringify(manifest.cacheName)};`)
        .replace(assetsPlaceholder, `const CORE_ASSETS = ${JSON.stringify(manifest.urls)};`);
      writeFileSync(swPath, updated, "utf8");
    },
  };
}

export default defineConfig({
  plugins: [react(), cspMeta(), pwaPrecache()],
  resolve: {
    dedupe: ["react", "react-dom"],
  },
  server: {
    host: "127.0.0.1",
    port: webPort,
    strictPort: true,
    proxy: {
      "/api": apiTarget,
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("knowledge-questions/kcna")) {
            return "exam-kcna";
          }
          if (id.includes("knowledge-questions/kcsa")) {
            return "exam-kcsa";
          }
          if (id.includes("certification-tasks/cka.")) {
            return "tasks-cka";
          }
          if (id.includes("certification-tasks/ckad.")) {
            return "tasks-ckad";
          }
          if (id.includes("certification-tasks/cks.")) {
            return "tasks-cks";
          }
          if (
            id.includes("/react/") ||
            id.includes("/react-dom/") ||
            id.includes("@tanstack/react-router")
          ) {
            return "react";
          }
          if (id.includes("@xterm")) {
            return "xterm";
          }
          if (id.includes("/motion/")) {
            return "motion";
          }
          if (id.includes("/dexie/")) {
            return "db";
          }
          return undefined;
        },
      },
    },
  },
});
