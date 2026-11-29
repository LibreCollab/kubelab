# Design: Interactive Workspace and Offline UX

## Cross-Package Data Flow

- **`kubectl edit` -> `ManifestEditor`**:
  - `ManifestEditor` accepts optional `requestedFile?: { filename: string; seq: number }`. When `engine.execute(cmd)` returns `result.editTarget`, the parent route (`lesson.$lessonId.tsx`, `sandbox.tsx`, `lab-exam.$trackId.tsx`) bumps `requestedFile` so `ManifestEditor` expands, selects `editTarget.filename`, and loads its YAML.
- **`ManifestEditor` line numbers & diff preview**:
  - Uses a lightweight synchronized gutter column (rendered from `draft.split("\n").length`) and a pure line-by-line LCS diff helper (`apps/web/src/lib/line-diff.ts`) comparing `engine.readFile(activeFile) ?? ""` against `draft` — zero new dependencies.
- **`KubectlCheatsheet` drawer**:
  - Pure React + CSS Modules drawer (`apps/web/src/components/KubectlCheatsheet.tsx`) organized by task category (Inspect, Create/Dry-Run, Rollouts, Debugging, Networking, RBAC) with a filter input and copy-to-clipboard button.
- **Interactive `ClusterMap` inspector**:
  - Clicking a Node, Pod, Deployment, or Service pill in `ClusterMap` selects that resource and runs read-only `engine.execute("kubectl describe ...")` (plus `kubectl logs ...` for Pods) to render live simulator output in an inspector pane without mutating command history or lesson checks, plus a "Copy command" button.
  - Preserves existing modal focus management and live-update focus stability.
- **Theme toggle (`data-theme`)**:
  - `apps/web/src/lib/theme.ts` reads `localStorage.getItem("kubelab-theme")` (falling back to `"dark"` to preserve the default dark blueprint aesthetic), applies `document.documentElement.dataset.theme`, and updates `<meta name="theme-color">`.
  - Exposed as an accessible toggle button in `RootLayout` (`apps/web/src/routes/__root.tsx`).
- **PWA manifest & service worker**:
  - Static `apps/web/public/manifest.webmanifest` linked from `apps/web/index.html`.
  - Lightweight `apps/web/public/sw.js` registered only in production (`import.meta.env.PROD && "serviceWorker" in navigator`) so dev/Playwright HMR is never interfered with; caches static assets (`/assets/*`, `/`, `/favicon.svg`, `/manifest.webmanifest`) using stale-while-revalidate and bypasses `/api/*`.

## Compatibility & Risks

- Ensure all new interactive elements (theme toggle, cheatsheet drawer, ClusterMap inspector, ManifestEditor diff toggle) pass axe accessibility checks and fit 390px mobile viewports without horizontal overflow.
- Keep `ClusterMap` read-only inspections isolated from `engine.history` so clicking a pod in the map never satisfies a lesson `command` check or triggers `ClusterScene`.
- No new npm dependencies required.
