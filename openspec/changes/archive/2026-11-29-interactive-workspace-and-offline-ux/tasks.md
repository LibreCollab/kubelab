# Tasks: Interactive Workspace and Offline UX

- [x] 1. Implement pure line-diff utility (`apps/web/src/lib/line-diff.ts`) with Vitest unit tests.
- [x] 2. Upgrade `ManifestEditor` with line numbers, Edit/Diff view toggle, and `requestedFile` prop for `kubectl edit` auto-open; wire `editTarget` in `lesson.$lessonId.tsx`, `sandbox.tsx`, and `lab-exam.$trackId.tsx`.
- [x] 3. Create collapsible `KubectlCheatsheet` drawer component (`apps/web/src/components/KubectlCheatsheet.tsx`) and mount it in lessons and `/sandbox`.
- [x] 4. Add click-to-inspect resource detail pane (`describe` / `logs` + copy command) inside `ClusterMap` without mutating `engine.history` or breaking modal focus stability.
- [x] 5. Implement `theme.ts` persistence helper and accessible dark/light theme toggle button in `RootLayout`.
- [x] 6. Add `apps/web/public/manifest.webmanifest`, `apps/web/public/sw.js`, link the manifest in `apps/web/index.html`, and register `sw.js` in production in `apps/web/src/main.tsx`.
- [x] 7. Add Vitest unit tests and Playwright E2E coverage (theme toggle, cheatsheet drawer, `kubectl edit` -> `ManifestEditor` diff/apply, `ClusterMap` click-to-inspect, accessibility & 390px mobile checks) and verify `pnpm check`, `pnpm build`, and `pnpm test:e2e`.
