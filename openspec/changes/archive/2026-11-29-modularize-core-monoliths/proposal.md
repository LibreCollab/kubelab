# Proposal

## Why

Several core source and test files have grown into multi-thousand-line monoliths—`packages/sim/src/engine.ts` (5,168 lines), `packages/content/src/certification-tasks.ts` (4,072 lines), `packages/content/src/knowledge-questions.ts` (2,515 lines), `packages/sim/src/engine.test.ts` (2,502 lines), `packages/sim/src/kubectl.ts` (1,881 lines), and `e2e/lesson.spec.ts` (1,177 lines). Splitting these into domain-focused modules now makes upcoming simulator, UX, certification-content, and bundle-splitting changes safer to review, faster to navigate, and easier to test in isolation.

## What Changes

- Split `packages/sim/src/engine.ts` into internal domain modules under `packages/sim/src/engine/` (helpers, context, read/get renderers, describe renderers, mutating/operational commands, apply/toolchain handlers, workload/health/scheduling/storage reconcilers, and network-policy helpers), keeping `packages/sim/src/engine.ts` as the `SimEngine` facade.
- Split `packages/sim/src/kubectl.ts` into internal modules under `packages/sim/src/kubectl/` (types, lexer/helpers, read parsers, write parsers, toolchain parsers), keeping `packages/sim/src/kubectl.ts` as the public entry point.
- Split `packages/sim/src/engine.test.ts` into domain-focused Vitest suites preserving every existing assertion.
- Split `packages/content/src/certification-tasks.ts` into per-track modules under `packages/content/src/certification-tasks/` (`kcna`, `kcsa`, `cka`, `ckad`, `cks`, plus shared types), re-exported through `certification-tasks.ts`.
- Split `packages/content/src/knowledge-questions.ts` into per-track modules under `packages/content/src/knowledge-questions/` (`kcna`, `kcsa`, shared types/builder), re-exported through `knowledge-questions.ts`.
- Split `e2e/lesson.spec.ts` into focused Playwright spec files (`roadmap`, `lessons`, `terminal`, `exams`, `accessibility`) with shared helpers in `e2e/helpers.ts`, preserving every existing test case.

### Intended User-Visible Outcome

None—this is a behavior-preserving internal refactor. All public exports, CLI/kubectl semantics, simulator determinism, curriculum content, exam pools, and browser flows remain unchanged.

### Non-Goals

- Changing simulator semantics, kubectl output formatting, or lesson/exam content.
- Changing Vite bundle-splitting or lazy-loading behavior (planned as a separate follow-up change once per-track content modules exist).
- Adding new dependencies or changing public package entry points.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. This change is a pure internal refactor with no spec-level behavior changes (`skip_specs: true` in `.openspec.yaml`).

## Impact

- Affected packages/folders: `packages/sim`, `packages/content`, and `e2e/`.
- Public APIs (`@kubelab/sim` and `@kubelab/content` exports) remain 100% backward-compatible.
- No new dependencies, no schema changes, and no migration required.
