# Tasks

## 1. Baseline Capture

- [x] 1.1 Record baseline test counts (`pnpm test` and `pnpm exec playwright test --list`) so zero tests are lost during splits.

## 2. Modularize `packages/sim/src/kubectl.ts`

- [x] 2.1 Extract `types.ts`, `lexer.ts`, `read-parsers.ts`, `write-parsers.ts`, and `toolchain-parsers.ts` under `packages/sim/src/kubectl/`, keeping `packages/sim/src/kubectl.ts` as the public dispatcher and re-export module; verify with `pnpm --filter @kubelab/sim typecheck` and `pnpm exec vitest run packages/sim`.

## 3. Modularize `packages/sim/src/engine.ts` and `engine.test.ts`

- [x] 3.1 Extract pure utilities (`helpers.ts`) and the internal `EngineContext` contract (`context.ts`) under `packages/sim/src/engine/`; verify with `pnpm exec vitest run packages/sim`.
- [x] 3.2 Extract read/inspection handlers (`get.ts`, `describe.ts`) and network-policy helpers (`network-policy.ts`) under `packages/sim/src/engine/`; verify with `pnpm exec vitest run packages/sim`.
- [x] 3.3 Extract mutating, operational, and toolchain command handlers (`commands.ts`, `apply.ts`) under `packages/sim/src/engine/`; verify with `pnpm exec vitest run packages/sim`.
- [x] 3.4 Extract reconcilers (`reconcile-health.ts`, `reconcile-scheduling.ts`, `reconcile-storage.ts`, `reconcile-workloads.ts`) under `packages/sim/src/engine/`, leaving `packages/sim/src/engine.ts` as the `SimEngine` facade; verify with `pnpm exec vitest run packages/sim` and `pnpm exec vitest run apps/web`.
- [x] 3.5 Split `packages/sim/src/engine.test.ts` into domain-focused Vitest suites under `packages/sim/src/` (`engine-workloads.test.ts`, `engine-networking.test.ts`, `engine-storage-security.test.ts`, `engine-health-scheduling.test.ts`, `engine-toolchain.test.ts`) and verify the total simulator test count matches the baseline and all pass via `pnpm exec vitest run packages/sim`.

## 4. Modularize `packages/content` Exam Banks

- [x] 4.1 Split `packages/content/src/certification-tasks.ts` into `packages/content/src/certification-tasks/{types,kcna,kcsa,cka,ckad,cks}.ts` re-exported through `certification-tasks.ts`; verify with `pnpm exec vitest run packages/content apps/web/src/lib/certification-task-solutions.test.ts`.
- [x] 4.2 Split `packages/content/src/knowledge-questions.ts` into `packages/content/src/knowledge-questions/{types,builder,kcna,kcsa}.ts` re-exported through `knowledge-questions.ts`; verify with `pnpm exec vitest run packages/content`.

## 5. Split `e2e/lesson.spec.ts`

- [x] 5.1 Extract shared helpers into `e2e/helpers.ts` and split `e2e/lesson.spec.ts` into domain Playwright suites (`e2e/roadmap.spec.ts`, `e2e/lessons.spec.ts`, `e2e/terminal.spec.ts`, `e2e/exams.spec.ts`, `e2e/accessibility.spec.ts`); verify `pnpm exec playwright test --list` matches the baseline count and `pnpm test:e2e` passes.

## 6. Integration Verification

- [x] 6.1 Run `pnpm check`, `pnpm build`, and `pnpm test:e2e` to confirm linting, typechecking, unit tests, Go tests, OpenSpec validation, production build, and Playwright E2E all pass with zero regressions.

## Workflow follow-up

- Archive `modularize-core-monoliths` after all tasks and verification pass.
- Proceed to the next OpenSpec change (#2 Learner UX).
