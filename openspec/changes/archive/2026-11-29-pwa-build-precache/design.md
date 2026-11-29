# Design: Build-Time PWA Precaching

## Approach

Add a lightweight, zero-dependency Vite plugin `pwaPrecache()` in `apps/web/vite.config.ts` (`apply: "build"`):

1. In `closeBundle()` (after Vite writes `dist/` including copied `public/` files and emitted `assets/*` chunks):
   - Recursively collect emitted files under `dist/` (filtering to `.html`, `.js`, `.css`, `.svg`, `.webmanifest`, `.png`, `.woff2`; explicitly excluding `.map` files and `sw.js` itself).
   - Normalize to sorted root-relative URLs (`/` plus `/${relativePath}`).
   - Compute a short deterministic SHA-256 hash (`node:crypto` `createHash("sha256")`, first 10 hex chars) over the sorted URL list to produce `CACHE_NAME = "kubelab-static-<hash>"`.
   - Read `dist/sw.js`, replace the placeholder constants (`const CACHE_NAME = "kubelab-static-dev";` and `const CORE_ASSETS = ["/", "/index.html", "/favicon.svg", "/manifest.webmanifest"];`) with the generated `CACHE_NAME` and full `CORE_ASSETS` JSON array, and write `dist/sw.js`.
2. In `apps/web/public/sw.js`:
   - Keep `sw.js` valid JavaScript in dev mode with `CACHE_NAME = "kubelab-static-dev"` and the 4 core URLs.
   - Keep `install` precaching `CORE_ASSETS` and `activate` deleting any cache key `!== CACHE_NAME`.

## Why No External Dependency

Workbox (`vite-plugin-pwa`) adds ~15 transitive packages and complex config for a static SPA whose entire build output is ~30 deterministic files. A 35-line `closeBundle` plugin using Node's built-in `node:fs` and `node:crypto` is deterministic, fast, auditable, and zero-dependency.

## Verification

- Unit/build test reading `apps/web/dist/sw.js` (or testing the manifest builder helper) verifying:
  - `CACHE_NAME` is versioned (`kubelab-static-<10-hex>`).
  - All hashed JS/CSS chunks (including lazy exam/task chunks) are listed.
  - Zero `.map` files are included.
  - `sw.js` itself is not self-precached.
