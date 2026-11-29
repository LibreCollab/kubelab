# Tasks

## 1. Extract Shared Exam Selection and Subpath Entry Points in `@kubelab/content`

- [x] 1.1 Extract lesson/unit/track loading into `packages/content/src/lessons-index.ts`, extract shared exam-building and question-rotation helpers into `packages/content/src/exam-selection.ts`, add async per-track loaders in `packages/content/src/exam-loaders.ts`, register `./curriculum` and `./exams` subpath exports in `packages/content/package.json`, and add parity unit tests in `packages/content/src/exam-loaders.test.ts`; verify with `pnpm --filter @kubelab/content typecheck` and `pnpm exec vitest run packages/content`.

## 2. Migrate `apps/web` Routes and Vite Chunking

- [x] 2.1 Update `apps/web/src/routes/{index,lesson.$lessonId,certification.$trackId}.tsx` and `apps/web/src/lib/{progress,certification-roadmap}.ts` to import from `@kubelab/content/curriculum`, and update `apps/web/src/routes/{exam.$trackId,lab-exam.$trackId,practice}.tsx` to use async per-track loaders from `@kubelab/content/exams`; verify with `pnpm --filter @kubelab/web typecheck`.
- [x] 2.2 Update `apps/web/vite.config.ts` `manualChunks` for per-track exam/task chunks (`exam-kcna`, `exam-kcsa`, `tasks-cka`, `tasks-ckad`, `tasks-cks`), run `pnpm build`, and confirm the per-track chunks are emitted and `index-*.js` is significantly smaller than the 490 kB baseline.

## 3. Full Verification

- [x] 3.1 Run `pnpm check`, `pnpm build`, and `pnpm test:e2e` to confirm zero regressions across all unit tests, Go tests, OpenSpec validation, and all 51 Playwright E2E tests.

## Workflow follow-up

- Archive `split-per-track-bundles` (syncing `specs/platform-delivery/spec.md`) after all tasks and verification pass.
