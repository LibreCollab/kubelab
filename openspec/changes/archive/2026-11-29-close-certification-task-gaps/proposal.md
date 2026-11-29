# Proposal

## Why

Several hands-on certification domains documented in `docs/certification-objectives.md` are thin relative to their official CNCF exam weights: **CKS Cluster setup** (10% weight) has only 1 hands-on task, **CKA Troubleshooting** (30% weight—the largest CKA domain) has only 5 tasks, **CKA Storage** (10%) has 4 tasks, and **CKAD Application observability and maintenance** (15%) has only 4 tasks. Expanding these pools and enforcing a per-domain minimum task floor ensures balanced, realistic exam preparation across every hands-on domain.

## What Changes

- Add 4 hands-on **CKS Cluster setup** tasks (`cks-setup-netpol-isolate`, `cks-setup-tls-ingress`, `cks-setup-psa-namespace`, `cks-setup-audit-node`) in `packages/content/src/certification-tasks/cks.ts` (bringing `cks-cluster-setup` from 1 → 5 tasks).
- Add 4 multi-resource **CKA Troubleshooting** tasks (`cka-troubleshoot-crashloop`, `cka-troubleshoot-netpol-block`, `cka-troubleshoot-quota-pending`, `cka-troubleshoot-taint-unschedulable`) and 1 **CKA Storage** task (`cka-storage-reclaim`) in `packages/content/src/certification-tasks/cka.ts` (bringing `cka-troubleshooting` from 5 → 9 tasks and `cka-storage` from 4 → 5 tasks).
- Add 3 **CKAD Observability and maintenance** tasks (`ckad-obs-startup-probe`, `ckad-obs-liveness-fix`, `ckad-obs-logs-container`) in `packages/content/src/certification-tasks/ckad.ts` (bringing `ckad-observability` from 4 → 7 tasks).
- Map all 12 new tasks in `packages/content/src/certification-roadmaps.ts` and update the domain coverage table and review rules in `docs/certification-objectives.md`.
- Add a Vitest audit check enforcing that every hands-on certification domain maps at least 5 hands-on tasks, and verify every new task is solvable end-to-end in `apps/web/src/lib/certification-task-solutions.test.ts`.

### Intended User-Visible Outcome

CKA, CKAD, and CKS hands-on exam pools and readiness roadmaps include broader, domain-balanced troubleshooting, cluster setup, storage, and observability labs—with at least 5 hands-on tasks per domain.

### Non-Goals

- Changing KCNA/KCSA 100-question knowledge banks or exam durations/passing scores.
- Adding new simulator resource kinds (all 12 new tasks use existing deterministic `SimEngine` capabilities).
- Changing UI layout or bundle chunking (planned separately in Change #4).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `certification`: Require every hands-on certification domain (CKA, CKAD, CKS) to map at least 5 solvable hands-on tasks in its certification roadmap and task pool.

## Impact

- `packages/content`: Updates `certification-tasks/{cka,ckad,cks}.ts`, `certification-roadmaps.ts`, and `schema.test.ts` (or `certification-tasks.test.ts`).
- `apps/web`: Automatically verifies all new task solutions via `apps/web/src/lib/certification-task-solutions.test.ts`.
- `docs/certification-objectives.md`: Updated task counts and review rule.
