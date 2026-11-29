# Tasks

## 1. Simulator Virtual File API

- [x] 1.1 Add `listFiles()`, `readFile(path)`, and `writeFile(path, content)` on `SimEngine` in `packages/sim/src/engine.ts`, cloning `scenario.files` on `seed()`; add Vitest coverage in `packages/sim/src/engine-toolchain.test.ts` and verify with `pnpm exec vitest run packages/sim`.

## 2. Terminal Tab Completion

- [x] 2.1 Implement deterministic completion logic in `apps/web/src/lib/tab-complete.ts` (verbs, resource types, live store object names, `-f` virtual filenames) with unit tests in `apps/web/src/lib/tab-complete.test.ts`; verify with `pnpm exec vitest run apps/web/src/lib/tab-complete.test.ts`.
- [x] 2.2 Wire `Tab` key handling into `apps/web/src/components/Terminal.tsx` (inline completion + candidate listing) and connect `completeInput` in interactive lessons, lab exams, and sandbox; verify with `pnpm --filter @kubelab/web typecheck`.

## 3. Inline YAML Manifest Editor

- [x] 3.1 Create `apps/web/src/components/ManifestEditor.tsx` and `manifest-editor.module.scss` for viewing, editing, creating, and applying YAML files against `SimEngine`; integrate into `lesson.$lessonId.tsx` and `lab-exam.$trackId.tsx`; verify with `pnpm --filter @kubelab/web typecheck`.

## 4. Progress Backup Export & Import

- [x] 4.1 Implement versioned Zod-validated JSON export and atomic Dexie import in `apps/web/src/lib/progress-backup.ts` with unit tests in `apps/web/src/lib/progress-backup.test.ts` (covering round-trip restore and invalid JSON rejection); verify with `pnpm exec vitest run apps/web/src/lib/progress-backup.test.ts`.
- [x] 4.2 Expose `refresh` on `ProgressContext` and add accessible Export / Import backup controls with inline status feedback on `apps/web/src/routes/index.tsx`; verify with `pnpm --filter @kubelab/web typecheck`.

## 5. Open Cluster Sandbox (`/sandbox`)

- [x] 5.1 Add sandbox presets in `apps/web/src/lib/sandbox-presets.ts`, create `apps/web/src/routes/sandbox.tsx` + `sandbox.module.scss` with preset switching, reset, clock controls, `Terminal`, `ManifestEditor`, and `ClusterMap`, register `/sandbox` in `router.tsx`, and add the Sandbox nav link in `__root.tsx`; verify with `pnpm --filter @kubelab/web typecheck`.

## 6. E2E, Docs, and Full Verification

- [x] 6.1 Add Playwright E2E coverage for `/sandbox` (preset switching, unguided execution, mobile 390px + Axe), terminal `Tab` completion, manifest editor apply, and progress JSON export/import round-trip + invalid-file rejection; verify with `pnpm test:e2e`.
- [x] 6.2 Update `README.md` to document the `/sandbox` playground, terminal `Tab` completion, inline YAML manifest editor, and local progress JSON export/import, then run `pnpm check`, `pnpm build`, and `pnpm test:e2e`.

## Workflow follow-up

- Archive `enhance-learner-ux` after all tasks and verification pass.
- Proceed to #3 (Certification coverage gaps) and #4 (Per-track bundle splitting).
