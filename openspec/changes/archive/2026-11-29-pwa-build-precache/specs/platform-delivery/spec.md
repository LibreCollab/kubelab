# platform-delivery Delta Specification

## ADDED Requirements

### Requirement: Build-time PWA asset precaching
The production web build SHALL generate a versioned service worker precache list covering all emitted static application assets (excluding sourcemaps) so that every route and lazy exam/lab bundle is available offline after initial load.

#### Scenario: Production build injects versioned precache manifest
- **WHEN** `pnpm build` completes for `@kubelab/web`
- **THEN** `apps/web/dist/sw.js` contains a content-hashed `CACHE_NAME` and a `PRECACHE_URLS` array listing `/`, `/index.html`, `/manifest.webmanifest`, `/favicon.svg`, and all emitted hashed `.js` and `.css` assets under `/assets/`

#### Scenario: Sourcemaps are excluded from precaching
- **WHEN** `pnpm build` generates `.map` sourcemap files alongside JS bundles
- **THEN** `apps/web/dist/sw.js` does not include any `.map` URLs in `PRECACHE_URLS`

#### Scenario: Activate prunes superseded cache versions
- **WHEN** a new build deploys with a different `CACHE_NAME` and the updated service worker activates
- **THEN** the `activate` handler deletes older `kubelab-*` caches while retaining the active cache
