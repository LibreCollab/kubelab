# Tasks

## 1. Expand CKS Cluster Setup Tasks

- [x] 1.1 Add 4 hands-on Cluster setup tasks (`cks-setup-netpol-isolate`, `cks-setup-tls-ingress`, `cks-setup-psa-namespace`, `cks-setup-audit-node`) to `packages/content/src/certification-tasks/cks.ts`, map them to `cks-cluster-setup` in `packages/content/src/certification-roadmaps.ts`, and verify with `pnpm exec vitest run apps/web/src/lib/certification-task-solutions.test.ts`.

## 2. Expand CKA Troubleshooting and Storage Tasks

- [x] 2.1 Add 4 Troubleshooting tasks (`cka-troubleshoot-crashloop`, `cka-troubleshoot-netpol-block`, `cka-troubleshoot-quota-pending`, `cka-troubleshoot-taint-unschedulable`) and 1 Storage task (`cka-storage-reclaim`) to `packages/content/src/certification-tasks/cka.ts`, map them in `packages/content/src/certification-roadmaps.ts`, and verify with `pnpm exec vitest run apps/web/src/lib/certification-task-solutions.test.ts`.

## 3. Expand CKAD Observability Tasks

- [x] 3.1 Add 3 Observability and maintenance tasks (`ckad-obs-startup-probe`, `ckad-obs-liveness-fix`, `ckad-obs-logs-container`) to `packages/content/src/certification-tasks/ckad.ts`, map them to `ckad-observability` in `packages/content/src/certification-roadmaps.ts`, and verify with `pnpm exec vitest run apps/web/src/lib/certification-task-solutions.test.ts`.

## 4. Audit Guard, Docs, and Full Verification

- [x] 4.1 Add a Vitest check in `packages/content/src/schema.test.ts` enforcing `>= 5` unique hands-on tasks per domain for CKA, CKAD, and CKS, update `docs/certification-objectives.md` with the new task counts and review rule, and verify with `pnpm check` and `pnpm build`.

## Workflow follow-up

- Archive `close-certification-task-gaps` (syncing `specs/certification/spec.md`) after all tasks pass.
- Proceed to #4 (Per-track bundle splitting).
