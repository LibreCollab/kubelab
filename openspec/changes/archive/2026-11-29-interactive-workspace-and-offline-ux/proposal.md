# Proposal: Interactive Workspace and Offline UX

## Why

Learners practicing Kubernetes labs and mock exams benefit from tighter coupling between the terminal, YAML editor, and cluster map, plus offline resilience and theme choice:
- Running `kubectl edit <kind>/<name>` should open that resource directly in `ManifestEditor`, and the editor should show line numbers and an inline diff preview against the saved version before applying.
- Learners frequently need a quick reference for common `kubectl` flags and YAML snippets without leaving a lesson or `/sandbox`.
- Clicking a resource in `ClusterMap` should let learners inspect live `describe`, `logs`, or `events` output and copy or run the corresponding `kubectl` command.
- Light-theme tokens already meet WCAG 2.1 AA contrast, but there is no UI toggle in the header to switch between dark and light themes.
- Because the simulator, curriculum, and IndexedDB progress are 100% client-side, adding a Web App Manifest and offline-capable service worker enables offline study.

## What Changes

- Wire `CommandResult.editTarget` from `kubectl edit` to open the staged file directly in `ManifestEditor` on lesson, sandbox, and lab-exam routes.
- Upgrade `ManifestEditor` with synchronized line numbers and an inline diff preview toggling between Edit and Diff views against the last saved file content.
- Add a collapsible `KubectlCheatsheet` quick-reference drawer in lessons and `/sandbox` with categorized `kubectl` commands and one-click copy/insert.
- Make `ClusterMap` resources clickable to inspect live `describe` / `logs` / `events` output in a detail panel and copy the corresponding `kubectl` command.
- Add a persistent dark/light theme toggle button in the site header (`RootLayout`) that updates `document.documentElement.dataset.theme` and persists to `localStorage`.
- Add a Web App Manifest (`manifest.webmanifest`) and a production-only cache-first/stale-while-revalidate service worker (`sw.js`) registered on load so Kubelab works offline after first visit.

## Non-Goals

- Adding heavyweight external editor dependencies (CodeMirror / Monaco) or Tailwind.
- Background push notifications or cloud sync.
- Caching `/api/*` responses in the service worker.
