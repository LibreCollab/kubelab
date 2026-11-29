# platform-delivery Specification Delta

## ADDED Requirements

### Requirement: Accessible dark and light theme toggle
The primary header SHALL provide a keyboard-accessible theme toggle switching between dark and light themes via `data-theme`, persisting the learner's preference in `localStorage`.

#### Scenario: Toggling to light theme persists across reload
- **WHEN** a learner activates the theme toggle button in the header
- **THEN** `document.documentElement.dataset.theme` switches to `"light"`, meets WCAG 2.1 AA contrast, and persists after page reload

### Requirement: Offline-capable PWA manifest and service worker
The production static build SHALL include a Web App Manifest (`manifest.webmanifest`) linked from `index.html` and register a production service worker that caches static app shell assets for offline study while bypassing `/api/*` requests.

#### Scenario: Production build ships manifest and service worker
- **WHEN** `pnpm build` completes
- **THEN** `dist/manifest.webmanifest` and `dist/sw.js` are emitted and `dist/index.html` links the manifest
