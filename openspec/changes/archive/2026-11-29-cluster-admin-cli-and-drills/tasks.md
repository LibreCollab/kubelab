# Tasks: Cluster-Admin CLI Parity and CKA/CKS Drills

## 1. Multi-resource `kubectl get`, `jsonpath`, and `custom-columns`
- [x] Extend `GetCommand` and `parseGet` in `packages/sim/src/kubectl/types.ts` and `read-parsers.ts` for comma-separated resources, `all`, `-o jsonpath=...`, and `-o custom-columns=...`.
- [x] Implement multi-resource `get`, `all`, safe deterministic `jsonpath` evaluator, and `custom-columns` formatter in `packages/sim/src/engine/get.ts`.
- [x] Add Vitest coverage for comma-separated `get`, `get all`, `-o jsonpath`, `-o custom-columns`, and malformed output errors.

## 2. Node Maintenance Verbs (`cordon`, `uncordon`, `drain`, `taint`)
- [x] Add `unschedulable` and `version` fields to `KubeNode.spec` in `packages/sim/src/types.ts`, honor `unschedulable` in `packages/sim/src/engine/reconcile-scheduling.ts`, and render `Ready,SchedulingDisabled` + `VERSION` in `getNodes`.
- [x] Add parsers for `cordon`, `uncordon`, `drain`, and `taint` in `packages/sim/src/kubectl/write-parsers.ts` and wire in `packages/sim/src/kubectl.ts`.
- [x] Implement `executeCordon`, `executeDrain` (respecting `--ignore-daemonsets` and `PodDisruptionBudget`), and `executeTaint` in `packages/sim/src/engine/commands.ts` and wire in `engine.ts`.
- [x] Add Vitest coverage for cordon/uncordon scheduling, drain eviction + PDB blocking, and taint add/remove.

## 3. Cluster-Admin Tools (`etcdctl`, `kubeadm`, `crictl`)
- [x] Add `etcdctl`, `kubeadm`, and `crictl` command types and parsers in `packages/sim/src/kubectl/types.ts`, `toolchain-parsers.ts`, and `kubectl.ts`.
- [x] Implement deterministic `executeEtcdctl`, `executeKubeadm`, and `executeCrictl` in `packages/sim/src/engine/toolchain.ts` and wire in `engine.ts` + `kubectl help`.
- [x] Add Vitest coverage for `etcdctl snapshot save/status/restore`, `kubeadm upgrade plan/apply/node`, and `crictl ps/logs/inspect` including error paths.

## 4. Certification Tasks, Checks, Cheatsheet & Tab Completion
- [x] Extend `packages/content/src/schema.ts` and `apps/web/src/lib/checks.ts` to support checking the new verbs and flags.
- [x] Add 5 hands-on CKA/CKS tasks (`cka-etcd-backup-restore`, `cka-kubeadm-upgrade`, `cka-node-drain-maintenance`, `cka-jsonpath-query`, `cks-crictl-runtime-inspect`) in `packages/content/src/certification-tasks/cka.ts` and `cks.ts`, and verify them in `certification-task-solutions.test.ts`.
- [x] Update `apps/web/src/lib/tab-complete.ts`, `apps/web/src/components/KubectlCheatsheet.tsx`, and `apps/web/src/lib/sandbox-presets.ts` (`multi-tier` preset using `kubectl get deploy,svc,ing,pods`).
- [x] Update `docs/architecture.md` / `CONTRIBUTING.md` if needed, run `pnpm check`, `pnpm build`, and `pnpm test:e2e`.
