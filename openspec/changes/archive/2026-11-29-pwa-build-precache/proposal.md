# Proposal: Build-Time PWA Precaching

## Why

Kubelab ships a service worker (`apps/web/public/sw.js`) with a static 4-entry `CORE_ASSETS` list and stale-while-revalidate runtime caching. Because Vite emits content-hashed JS/CSS chunks (including lazy per-track exam and lab bundles), routes and exam tracks that a learner has not visited yet are unavailable offline even after loading the app once. In addition, `CACHE_NAME` is a hardcoded `"kubelab-static-v1"`, so deploys do not automatically rotate caches when hashed assets change.

## What Changes

1. **Build-time precache manifest Vite plugin (`apps/web/vite.config.ts`)**:
   - During `vite build`, collect all emitted static assets (HTML, JS, CSS, SVG, webmanifest; excluding `.map` sourcemaps), compute a deterministic build cache version hash from the emitted filenames, and inject both the versioned `CACHE_NAME` and `PRECACHE_URLS` into `dist/sw.js`.
2. **Service worker install & cleanup (`apps/web/public/sw.js`)**:
   - Keep `apps/web/public/sw.js` valid in dev mode with default placeholders (`__KUBELAB_CACHE_NAME__`, `/*__KUBELAB_PRECACHE_URLS__*/`), replaced at build time with the real versioned cache name and full asset list.
   - Precache all listed assets on `install` and prune stale `kubelab-*` caches on `activate`.
3. **Build verification**:
   - Add a test verifying the production build emits `dist/sw.js` with a versioned cache name and precached hashed JS/CSS chunks (and excludes `.map` files).

## Non-Goals

- Adding Workbox or external PWA build dependencies (a small, self-contained Vite `generateBundle`/`closeBundle` plugin is sufficient and zero-dependency).
- Background sync or push notifications.
- Offline caching of `/api/*` endpoints.

## Impact

- `apps/web/vite.config.ts`
- `apps/web/public/sw.js`
- `apps/web/src/lib/` or build verification test + docs.
