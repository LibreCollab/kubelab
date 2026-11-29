# Design

## Context

See `proposal.md` for motivation and scope. Kubelab runs fully client-side with `SimEngine` in memory and Dexie (`kubelab-progress` v4) in IndexedDB. `Terminal.tsx` wraps xterm.js with `LineEditor` and `CommandHistory`, and `ClusterMap.tsx` renders snapshots derived from `SimEngine.store`.

## Goals / Non-Goals

**Goals:**
- Keep all four UX improvements dependency-free, strictly typed, accessible, and styled with the existing dark blueprint CSS Modules/Sass tokens.
- Keep `SimEngine` deterministic: file read/write helpers (`listFiles()`, `readFile()`, `writeFile()`) mutate only the scenario's in-memory virtual file map and never introduce timers or randomness.
- Ensure terminal `Tab` completion, the manifest editor, and `/sandbox` read and mutate the exact same `SimEngine` instance as terminal commands and `ClusterMap`.

**Non-Goals:**
- Adding a heavy code-editor dependency (Monaco/CodeMirror). A monospace `<textarea>` with keyboard-friendly indentation and dark blueprint styling keeps bundle size tiny and CSP clean.
- Adding backend sync or modifying IndexedDB schema version (v4 tables already hold all required data).

## Decisions

### 1. `SimEngine` virtual file API
- **Decision:** Add `listFiles(): string[]`, `readFile(path: string): string | undefined`, and `writeFile(path: string, content: string): void` to `SimEngine` (initializing `#files` to a shallow copy `{ ...(scenario.files ?? {}) }` in `seed()` so edits never mutate static scenario definitions).
- **Rationale:** Keeps `packages/content` scenario objects immutable across resets while letting `ManifestEditor` and `Tab` completion (`-f <file>`) inspect and update files cleanly.

### 2. Deterministic `Tab` completion engine (`apps/web/src/lib/tab-complete.ts`)
- **Decision:** Implement a pure function `completeInput(input: string, cursor: number, engine: SimEngine): CompletionResult` returning `{ value, cursor, candidates }`. It completes:
  - Binary (`kubectl`, `helm`, `argocd`)
  - Subcommands (`get`, `describe`, `delete`, `run`, `create`, `apply`, `expose`, `scale`, `set`, `rollout`, `logs`, `exec`, `top`, `auth`, `kustomize`, `help`)
  - Resource types (`pods`, `deployments`, `services`, `ingresses`, `configmaps`, `secrets`, `nodes`, `namespaces`, `pv`, `pvc`, `storageclasses`, `networkpolicies`, `hpa`, `events`, `daemonsets`, `statefulsets`, `jobs`, `cronjobs`, `pdb`, `resourcequotas`, `limitranges`, `roles`, `rolebindings`, `serviceaccounts`, `widgets`)
  - Live object names from `engine.store` (respecting `-n <ns>` when present) and virtual filenames from `engine.listFiles()` after `-f` / `--filename`
- **Rationale:** Pure function makes completion trivially unit-testable in Vitest and cleanly plugs into `Terminal.tsx` via an optional `complete?: (value: string, cursor: number) => CompletionResult` prop.

### 3. Shared `ManifestEditor` component (`apps/web/src/components/ManifestEditor.tsx`)
- **Decision:** Build a collapsible drawer component (`ManifestEditor`) taking `engine: SimEngine`, `onApply: (command: string) => void`, and optional `defaultOpen?: boolean`. Users can switch between seeded files, create a new `.yaml` file (defaulting to `manifest.yaml`), edit YAML in a monospace textarea, and click **Apply (`kubectl apply -f <file>`)** which writes the file to `engine.writeFile()` and invokes `onApply("kubectl apply -f " + activeFile)` so lessons, lab exams, and sandbox all update terminal/checks/cluster map identically.

### 4. Versioned JSON Progress Backup (`apps/web/src/lib/progress-backup.ts`)
- **Decision:** Define a Zod-validated `ProgressBackup` schema (`version: 1`, `exportedAt`, and arrays for all 6 Dexie tables). `exportProgressBackup()` reads all tables in a read transaction; `importProgressBackup(json)` validates before opening a single `rw` Dexie transaction to clear and `bulkPut` all tables, then triggers `ProgressContext.refresh()`.
- **Rationale:** Validating before touching IndexedDB guarantees failed imports never corrupt or wipe existing progress. Expose Export and Import buttons next to the existing Reset control on the roadmap (`apps/web/src/routes/index.tsx`).

### 5. `/sandbox` Route (`apps/web/src/routes/sandbox.tsx`)
- **Decision:** Add a lazy-loaded `/sandbox` route in `router.tsx` and a "Sandbox" link in `__root.tsx`, reusing `Terminal`, `ManifestEditor`, and `ClusterMap` with 4 self-contained presets (`empty`, `multi-tier`, `broken-dns`, `crashloop`).

## Risks / Trade-offs

- **Scenario file mutation across resets** → Copying `{ ...(scenario.files ?? {}) }` inside `SimEngine.seed()` ensures resetting a lesson, lab task, or sandbox preset always restores pristine files.
- **Large or malformed JSON files pasted/uploaded into Import** → Validate structure strictly with Zod before opening a write transaction and surface clear, accessible error status text.
- **Mobile layout overflow with new controls** → Keep header nav wrapping cleanly, manifest drawer collapsible (closed by default on mobile/lessons), and add Playwright mobile (390px) + Axe tests for `/sandbox`.
