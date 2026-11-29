# Proposal: Cluster-Admin CLI Parity and CKA/CKS Drills

## Why

Kubelab's browser simulator covers core workload, networking, storage, and security workflows, but several high-frequency CKA and CKS exam tasks are still missing from the interactive CLI:

- Multi-resource queries (`kubectl get deploy,svc,pods`, `kubectl get all`) and structured queries (`-o jsonpath=...`, `-o custom-columns=...`).
- Node maintenance workflows (`kubectl cordon`, `kubectl uncordon`, `kubectl drain`, and `kubectl taint`).
- Cluster-admin tool drills (`etcdctl snapshot save|status|restore`, `kubeadm version|upgrade plan|upgrade apply|upgrade node`, and `crictl ps|logs|inspect`).

Adding deterministic browser simulations for these commands—paired with new hands-on CKA/CKS lab tasks, cheatsheet entries, and Tab completion—closes the remaining non-backend CLI gap between Kubelab and real CNCF performance exams.

## What Changes

1. **Multi-resource and structured `kubectl get` output (`@kubelab/sim`)**:
   - Support comma-separated resource lists (e.g., `kubectl get deploy,svc,pods`) and the `all` alias (`pods`, `services`, `deployments`, `replicasets`, `daemonsets`, `statefulsets`, `jobs`, `cronjobs`).
   - Support `-o jsonpath=<expr>` (covering common exam expressions such as `{.items[*].metadata.name}`, `{.spec.containers[*].image}`, `{.status.podIP}`, range/newline literals) and `-o custom-columns=<HEADER:PATH,...>`.
2. **Node maintenance verbs (`@kubelab/sim`)**:
   - Add `kubectl cordon <node>`, `kubectl uncordon <node>`, `kubectl drain <node>` (with `--ignore-daemonsets`, `--delete-emptydir-data`, `--force`, respecting `PodDisruptionBudget` limits and skipping DaemonSet pods), and `kubectl taint nodes <node> key=value:Effect` / `key:Effect-`.
   - Update scheduler placement to honor `node.spec.unschedulable` and dynamically mutated `taints`, and render `Ready,SchedulingDisabled` in `kubectl get nodes`.
3. **Deterministic cluster-admin CLI tools (`@kubelab/sim`)**:
   - `etcdctl snapshot save <file>`, `etcdctl snapshot status <file>`, and `etcdctl snapshot restore <file> --data-dir=<dir>` (accepting standard endpoint/TLS flags and persisting deterministic snapshot metadata in virtual files/state).
   - `kubeadm version`, `kubeadm upgrade plan`, `kubeadm upgrade apply <version>`, and `kubeadm upgrade node` (updating node Kubernetes versions in cluster state).
   - `crictl ps [-a]`, `crictl logs <id>`, and `crictl inspect <id>` (reflecting containers running on cluster nodes).
4. **Certification lab tasks, cheatsheet, and Tab completion (`@kubelab/content`, `apps/web`)**:
   - Add 5 new hands-on CKA/CKS tasks exercising `etcdctl` backup/restore, `kubeadm` upgrade, `cordon`/`drain` maintenance, `-o jsonpath` queries, and `crictl` runtime inspection.
   - Extend `KubectlCheatsheet`, `tab-complete`, and the `multi-tier` sandbox preset to expose the new commands.

## Non-Goals

- Executing real etcd binaries, real container runtimes, or real `kubeadm` static-pod upgrades.
- Full Go `text/template` or arbitrary JSONPath filter scripting beyond Kubernetes exam query patterns.
- Backend accounts, Postgres persistence, or real cluster proxying.

## Impact

- `packages/sim`: parser, types, engine commands, `get` formatters, scheduler, and Vitest unit tests.
- `packages/content`: new CKA/CKS task seeds and schema/command-check support.
- `apps/web`: `checks.ts`, `tab-complete.ts`, `KubectlCheatsheet.tsx`, `sandbox-presets.ts`, and solution/E2E tests.
