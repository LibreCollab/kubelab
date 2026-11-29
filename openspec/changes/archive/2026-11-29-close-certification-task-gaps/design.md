# Design

## Context

See `proposal.md` for motivation and exact domain gaps. `packages/content/src/certification-tasks/` now holds per-track task modules (`cka.ts`, `ckad.ts`, `cks.ts`), `packages/content/src/certification-roadmaps.ts` maps domain IDs to task IDs via `additionalDomainTasks`, and `apps/web/src/lib/certification-task-solutions.test.ts` automatically executes every task's manifest files and command checks against `SimEngine` to guarantee every task is 100% solvable.

## Goals / Non-Goals

**Goals:**
- Author 12 realistic, simulator-verifiable hands-on tasks closing the remaining thin domains (`cks-cluster-setup`, `cka-troubleshooting`, `cka-storage`, `ckad-observability`).
- Ensure every hands-on domain across CKA, CKAD, and CKS maps at least 5 unique track tasks, enforced by an automated Vitest guard.
- Keep `docs/certification-objectives.md` synchronized with the actual counts in `certification-roadmaps.ts`.

**Non-Goals:**
- Expanding `SimEngine` resource types or adding new check types.

## Decisions

### 1. Manifest-backed solvable tasks
- **Decision:** Every new task ships with realistic broken/initial cluster objects and a solution manifest in `scenario.files` (such as `fix.yaml`) plus verification checks (`pod`, `deployment`, `service`, `networkpolicy`, `ingress`, `pvc`, `command`), matching the existing pattern verified by `certification-task-solutions.test.ts`.
- **Rationale:** Guarantees automated CI verification that every task can be completed cleanly in `SimEngine` without brittle special-case test code.

### 2. Automated domain floor test
- **Decision:** Add a Vitest assertion in `packages/content/src/schema.test.ts` checking that every domain where `track.format === "hands-on"` has `domain.taskIds.length >= 5` and all referenced `taskIds` exist in that track's `certificationTaskSeeds`.
- **Rationale:** Prevents future regressions in certification domain balance.

## Risks / Trade-offs

- **New task checks failing automated solution runner** → Run `pnpm exec vitest run apps/web/src/lib/certification-task-solutions.test.ts` after each track update to verify every single task passes end-to-end.
