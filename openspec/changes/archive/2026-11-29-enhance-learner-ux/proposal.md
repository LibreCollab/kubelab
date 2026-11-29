# Proposal

## Why

Learners currently have no way to freely experiment with the simulator outside guided lessons, no way to back up or transfer their browser-only IndexedDB progress, no `Tab` completion in the simulated terminal, and no in-page YAML manifest editor for `kubectl apply -f` workflows. Adding these four cohesive learner-UX capabilities makes Kubelab feel closer to a real Kubernetes workstation while staying 100% static and local-first.

## What Changes

- **Open Cluster Sandbox (`/sandbox`)**: Add a `/sandbox` route linked from the top navigation with selectable preset cluster templates (empty cluster, multi-tier web app, broken Service/DNS, crashlooping Pod), full simulated terminal, live `ClusterMap`, clock play/pause/step controls, and one-click reset—without lesson guards or XP mutations.
- **Local Progress JSON Export & Import**: Add versioned JSON backup export and validated import controls on the roadmap page so learners can back up and restore all local Dexie tables (`lessons`, `meta`, `examAttempts`, `labExamAttempts`, `reviewCards`, `readinessSnapshots`).
- **Terminal `Tab` Autocompletion**: Add deterministic `Tab` completion in `Terminal` for `kubectl` subcommands, resource types, and live resource names/files from the active `SimEngine`.
- **In-Page YAML Manifest Editor**: Add a collapsible YAML manifest drawer shared by interactive lessons, lab exams, and the sandbox that lets learners inspect or edit scenario YAML files (or create `manifest.yaml`), write them into `SimEngine` virtual files, and apply them directly via `kubectl apply -f <file>`.

### Intended User-Visible Outcome

Learners can open `/sandbox` to experiment freely, press `Tab` in any terminal to complete commands and object names, edit and apply YAML manifests inline, and export/import their local progress as JSON.

### Non-Goals

- Cloud accounts, backend sync, or Postgres persistence.
- Full shell scripting (pipes, redirects, bash subshells) or a full Monaco/CodeMirror IDE dependency.
- Modifying existing lesson unlock rules or certification scoring formulas.

## Capabilities

### New Capabilities

- `cluster-sandbox`: Free-form simulated cluster playground route with preset scenarios, terminal, manifest editor, clock controls, and live cluster map.

### Modified Capabilities

- `learner-progress`: Add versioned JSON export and validated import for all local IndexedDB progress tables.
- `lesson-player`: Add terminal `Tab` completion and an inline YAML manifest editor wired to `SimEngine` virtual files.

## Impact

- `packages/sim`: Add small file-access helpers (`listFiles()`, `readFile()`, `writeFile()`) on `SimEngine` for the manifest editor and tab completion.
- `apps/web`: Add `/sandbox` route, `ManifestEditor` component, `tab-complete.ts`, `progress-backup.ts`, export/import UI on the roadmap, and unit + Playwright E2E coverage.
- Zero new runtime dependencies.
