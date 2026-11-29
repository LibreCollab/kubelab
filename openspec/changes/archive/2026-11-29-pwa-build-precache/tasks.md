# Tasks: Build-Time PWA Precaching

- [x] Extract a small pure helper `buildPrecacheManifest(files: string[])` (e.g. in `apps/web/src/lib/pwa-precache.ts` or `apps/web/vite.config.ts`) that filters out `.map`/`sw.js`, sorts root-relative URLs, and computes the deterministic `kubelab-static-<hash>` cache name.
- [x] Add the `pwaPrecache()` build plugin to `apps/web/vite.config.ts` to inject the generated `CACHE_NAME` and `CORE_ASSETS` list into `dist/sw.js` during `pnpm build`.
- [x] Update `apps/web/public/sw.js` so its dev defaults match the build-time replacement markers cleanly and remain valid in dev mode.
- [x] Add unit tests covering precache URL filtering, `.map`/`sw.js` exclusion, and deterministic cache-name hashing.
- [x] Run `pnpm check`, `pnpm build` (verifying `apps/web/dist/sw.js` contains hashed chunks and no `.map` entries), and `pnpm test:e2e`.
