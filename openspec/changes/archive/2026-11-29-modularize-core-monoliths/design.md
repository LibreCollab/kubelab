# Design

## Context

See `proposal.md` for motivation and scope. All target files currently sit behind stable barrel entry points (`packages/sim/src/index.ts`, `packages/content/src/index.ts`) or standalone test runners (Vitest, Playwright). `SimEngine` relies on private class fields (`#store`, `#clock`, `#nextUid`, etc.) and deterministic `VirtualClock` ticks, while `@kubelab/content` imports `certification-tasks.ts` and `knowledge-questions.ts` directly.

## Goals / Non-Goals

**Goals:**
- Break multi-thousand-line modules into cohesive, domain-bounded files (target ~200–700 lines each) with acyclic internal imports.
- Preserve every public export signature in `@kubelab/sim` and `@kubelab/content` so `apps/web` requires zero consumer changes.
- Preserve strict simulator determinism (`VirtualClock`, UID sequencing, NodePort allocation order, event emission order, and stdout formatting).
- Keep all existing unit and Playwright E2E assertions intact while making targeted test runs faster and easier to maintain.

**Non-Goals:**
- Altering simulator reconciliation semantics, kubectl grammar, or lesson/exam content.
- Changing Vite manual chunking or adding dynamic imports (deferred to the bundle-splitting change that will build on these per-track content modules).
- Introducing new runtime or dev dependencies.

## Decisions

### 1. `SimEngine` internal decomposition via `EngineContext`
- **Decision:** Keep `SimEngine` in `packages/sim/src/engine.ts` as a thin stateful facade owning `store`, `clock`, `events`, `files`, `commandResults`, and deterministic counters (`nextUid`, `nextNodePort`). Extract pure helpers and domain handlers into `packages/sim/src/engine/`:
  - `helpers.ts` — pure formatting, base64, CIDR/label/CPU/memory parsers, manifest normalization/merging, and `HELP` text.
  - `context.ts` — internal `EngineContext` interface passed to extracted command and reconciler modules.
  - `get.ts` — `get`, `get -o yaml`, and `top` handlers.
  - `describe.ts` — `describe` handlers for pods, nodes, deployments, services, ingresses, and generic resources.
  - `commands.ts` — `run`, `create*`, `expose`, `scale`, `set*`, `rollout`, `delete`, `exec`, `logs`, and `auth`.
  - `apply.ts` — `apply`, `kustomize`, `helm`, and `argocd`.
  - `network-policy.ts` — NetworkPolicy ingress/egress/peer/port evaluation and Service pod resolution.
  - `reconcile-health.ts` — pod probes, container statuses, restarts, and CrashLoopBackOff.
  - `reconcile-scheduling.ts` — scheduling, affinity/taints/topology spread, LimitRange, PodSecurity, ResourceQuota, and HPA.
  - `reconcile-storage.ts` — PV/PVC binding, WaitForFirstConsumer, and reclaim policies.
  - `reconcile-workloads.ts` — Deployments, ReplicaSets, DaemonSets, StatefulSets, Jobs, CronJobs, Widgets, Applications, and PDBs.
- **Rationale:** Passing an explicit `EngineContext` avoids class-mixin hacks, keeps strict TypeScript checking clean, eliminates circular dependencies, and makes individual reconcilers easy to read and test.
- **Alternatives considered:** Splitting `SimEngine` via TypeScript declaration merging / prototype augmentation (harder to typecheck cleanly and obscures state dependencies) or creating sub-controller classes with their own mutable state (risks diverging from single-store determinism).

### 2. `kubectl` parser decomposition under `packages/sim/src/kubectl/`
- **Decision:** Keep `packages/sim/src/kubectl.ts` as the public entry point exporting `OutputFormat`, `ParsedCommand`, `ParseError`, `MAX_REPLICAS`, `parseCommand`, and `parseKubectl`, delegating to:
  - `types.ts` — shared AST and error types.
  - `lexer.ts` — tokenization, resource normalization, label/literal/integer/output parsers, and target splitting.
  - `read-parsers.ts` — `get`, `top`, `exec`, `logs`, `auth`, `describe`/`delete`.
  - `write-parsers.ts` — `run`, `apply`, `create*`, `expose`, `scale`, `set`, `rollout`.
  - `toolchain-parsers.ts` — `helm`, `argocd`, `kustomize`.
- **Rationale:** Keeps the command grammar organized by concern with zero changes to the parsed AST or error messages.

### 3. Per-track content modules under `packages/content/src/`
- **Decision:** Split `certification-tasks.ts` into `packages/content/src/certification-tasks/{types,kcna,kcsa,cka,ckad,cks}.ts` and `knowledge-questions.ts` into `packages/content/src/knowledge-questions/{types,builder,kcna,kcsa}.ts`, keeping `certification-tasks.ts` and `knowledge-questions.ts` as re-export aggregators.
- **Rationale:** Directly prepares for per-track dynamic chunk splitting in the later performance change while keeping existing imports in `packages/content/src/index.ts` and tests unchanged.

### 4. Domain-focused Vitest and Playwright suites
- **Decision:** Split `packages/sim/src/engine.test.ts` into domain test files (`engine-workloads.test.ts`, `engine-networking.test.ts`, `engine-storage-security.test.ts`, `engine-health-scheduling.test.ts`, `engine-toolchain.test.ts`) and split `e2e/lesson.spec.ts` into `e2e/{helpers.ts,roadmap.spec.ts,lessons.spec.ts,terminal.spec.ts,exams.spec.ts,accessibility.spec.ts}`.
- **Rationale:** Both Vitest and Playwright auto-discover files in their configured directories (`packages/sim/src/*.test.ts` and `e2e/*.spec.ts`), so splitting improves parallel execution and maintainability without changing test runner commands.

## Risks / Trade-offs

- **Deterministic ordering drift during `engine.ts` extraction** → Keep `#reconcile()` step invocation order, UID/NodePort counter allocation, and event emission order identical; verify with the full Vitest suite (`packages/sim` + `apps/web` lesson completability and certification task solution tests).
- **Circular imports between `engine/` modules** → Enforce a strict layering rule: `helpers.ts` and `context.ts` have no imports from sibling handlers; `network-policy.ts` and `reconcile-*.ts` only import `types.ts`, `selectors.ts`, `dns.ts`, `helpers.ts`, and `context.ts`; `engine.ts` wires them together.
- **Accidental omission of test cases when splitting `engine.test.ts` or `e2e/lesson.spec.ts`** → Verify exact test counts before and after splitting (`vitest run` and `playwright test --list`).
