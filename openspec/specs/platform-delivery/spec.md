# platform-delivery Specification

## Purpose

Deliver the learning experience as a static, testable web build with a minimal API surface and reproducible deployment checks.

## Requirements

### Requirement: Static single-page app
The web experience SHALL build to static assets and route directly to lessons, exams, labs, and practice without server-side rendering.

#### Scenario: Deep link loads the app
- **WHEN** a learner opens a lesson or exam URL directly
- **THEN** the host serves the app shell and the client renders the requested route

#### Scenario: Unknown route is handled
- **WHEN** the host receives an unknown client route
- **THEN** the static fallback serves the app shell for client-side handling

### Requirement: Minimal Go API
The API SHALL expose a health endpoint and serve the embedded web build without requiring a database or authentication service.

#### Scenario: Health check responds
- **WHEN** the API receives a health request
- **THEN** it returns a successful health response

#### Scenario: API serves the web app
- **WHEN** the API receives a non-health route
- **THEN** it serves the embedded static app

### Requirement: Reproducible checks
The repository SHALL provide commands for linting, type checking, unit tests, API tests, browser tests, production build, and OpenSpec validation.

#### Scenario: Full check passes
- **WHEN** a maintainer runs the full check command
- **THEN** lint, typecheck, unit tests, Go tests, and spec validation all run

#### Scenario: Browser behavior is covered
- **WHEN** routes, terminal behavior, lessons, exams, or responsive layouts change
- **THEN** the change includes Playwright coverage and the E2E command passes

#### Scenario: Specs are validated in CI
- **WHEN** a pull request runs CI
- **THEN** OpenSpec changes and specs are validated

### Requirement: Preview deployment
The project SHALL deploy the static build to GitHub Pages from the main branch and preserve the custom preview domain.

#### Scenario: Main branch deploys
- **WHEN** a commit lands on main
- **THEN** CI builds the web app and publishes the static artifact to GitHub Pages

#### Scenario: Custom domain is retained
- **WHEN** the site is published
- **THEN** the custom CNAME remains part of the deployment artifact

### Requirement: Local-first scope
The preview SHALL NOT require or imply accounts, cross-device sync, cloud progress, or a production database.

#### Scenario: Preview uses local progress
- **WHEN** a learner uses the public preview
- **THEN** progress remains in that browser and is not presented as synced

### Requirement: Real-cluster bridge
The repository SHALL document how learners move from the simulator to kind or k3d for real kubectl practice.

#### Scenario: Learner leaves the simulator
- **WHEN** a learner needs real-cluster practice
- **THEN** documented setup, drills, verification, and cleanup steps are available

### Requirement: Accessible exam states
Knowledge and lab exam states SHALL meet serious axe checks and avoid horizontal overflow at mobile widths.

#### Scenario: Review after submission
- **WHEN** a learner reviews a failed knowledge or lab exam
- **THEN** the page passes serious accessibility checks and fits a 390px viewport

### Requirement: Populated learning states
Practice queues and certification readiness pages SHALL remain accessible and mobile-safe after exam evidence exists.

#### Scenario: Populated practice and roadmap
- **WHEN** a failed exam creates review cards and readiness evidence
- **THEN** the practice and roadmap pages pass serious axe checks and fit a 390px viewport

### Requirement: Dialog focus management
The cluster-state modal SHALL move focus inside on open, trap Tab, and restore focus on close.

#### Scenario: Keyboard open and close
- **WHEN** a learner opens the cluster state from the keyboard and presses Escape
- **THEN** focus returns to the cluster status button

### Requirement: Stable dialog focus
Cluster dialog focus SHALL remain on the learner's chosen control while live cluster state updates.

#### Scenario: Dialog open during a tick
- **WHEN** the engine advances while the cluster dialog is open
- **THEN** focus does not jump back to the dialog close button

### Requirement: API root handling
The exact `/api` path SHALL return a JSON 404 rather than the SPA.

#### Scenario: API root request
- **WHEN** a client requests `/api`
- **THEN** the API returns JSON with status 404

### Requirement: Accessible cluster scene
The cluster change scene SHALL pass serious accessibility checks and fit a mobile viewport.

#### Scenario: Scene after apply
- **WHEN** a learner applies a manifest and the scene opens
- **THEN** the scene passes axe and does not overflow at 390px

### Requirement: Per-track exam bundle splitting
Certification knowledge banks (`kcna`, `kcsa`) and hands-on task pools (`cka`, `ckad`, `cks`) SHALL be split into separate per-track async chunks loaded on demand by exam and practice routes rather than bundled into the initial roadmap entry chunk.

#### Scenario: Production build emits separate track chunks
- **WHEN** `pnpm build` completes
- **THEN** the build emits distinct per-track chunks for knowledge banks and hands-on task pools, and the initial entry chunk does not embed the hands-on task pools

#### Scenario: Opening an exam route loads its track on demand
- **WHEN** a learner navigates to `/exam/$trackId`, `/lab-exam/$trackId`, or `/practice`
- **THEN** the route loads the required track bank asynchronously and renders the exam or review queue identically to synchronous loading

### Requirement: Accessible dark and light theme toggle
The primary header SHALL provide a keyboard-accessible theme toggle switching between dark and light themes via `data-theme`, persisting the learner's preference in `localStorage`, and updating the document `theme-color` metadata and terminal color theme in sync.

#### Scenario: Toggling to light theme persists across reload
- **WHEN** a learner activates the theme toggle button in the header
- **THEN** `document.documentElement.dataset.theme` switches to `"light"`, `<meta name="theme-color">` updates to the light background color, the terminal theme switches to light, the page meets WCAG 2.1 AA contrast, and the theme persists after page reload

#### Scenario: Toggling back to dark theme restores dark surfaces
- **WHEN** a learner in light theme activates the theme toggle button again
- **THEN** `document.documentElement.dataset.theme` switches to `"dark"`, `<meta name="theme-color">` updates to the dark background color, and dark surfaces and terminal colors are restored

### Requirement: Editorial visual design system
The web interface SHALL use an editorial neutral dark and light visual system aligned with LibreCollab's `ddia.librecollab.org` design language: warm charcoal dark surfaces, warm paper light surfaces, serif display headings paired with sans body prose and monospace technical metadata, monochrome ink primary actions, and semantic status colors meeting WCAG 2.1 AA contrast.

#### Scenario: Dark theme uses warm editorial surfaces and accessible contrast
- **WHEN** a learner loads the roadmap, lesson player, sandbox, practice queue, or exam views in the default dark theme
- **THEN** surfaces render with the warm neutral dark palette, primary actions use high-contrast monochrome ink styling, semantic accents are reserved for interactive states and status indicators, and pages pass serious axe accessibility checks without horizontal overflow at 390px

#### Scenario: Light theme uses warm paper surfaces and accessible contrast
- **WHEN** a learner switches to the light theme via the header theme toggle
- **THEN** surfaces render with the warm paper palette, terminal and interactive chrome update to matching light colors, and rendered views pass serious axe accessibility checks

#### Scenario: Offline study degrades typography cleanly
- **WHEN** external font stylesheets are unavailable offline
- **THEN** headings, prose, and terminal text fall back cleanly to Georgia, system sans, and system monospace without blocking rendering or causing layout overflow

### Requirement: Offline-capable PWA manifest and service worker
The production static build SHALL include a Web App Manifest (`manifest.webmanifest`) linked from `index.html` and register a production service worker that caches static app shell assets for offline study while bypassing `/api/*` requests.

#### Scenario: Production build ships manifest and service worker
- **WHEN** `pnpm build` completes
- **THEN** `dist/manifest.webmanifest` and `dist/sw.js` are emitted and `dist/index.html` links the manifest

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
