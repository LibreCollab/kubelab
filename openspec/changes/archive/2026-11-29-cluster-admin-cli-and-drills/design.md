# Design: Cluster-Admin CLI Parity and CKA/CKS Drills

## Architecture & Data Flow

### 1. Multi-resource `kubectl get`, `jsonpath`, and `custom-columns`
- **Parser (`packages/sim/src/kubectl/types.ts`, `read-parsers.ts`)**:
  - Extend `GetCommand` with optional `resources?: string[]` (when comma-separated or `all`), and extend `OutputFormat` to support `{ type: "jsonpath"; expression: string }` and `{ type: "custom-columns"; columns: Array<{ header: string; path: string }> }` (or string fields `jsonPath` / `customColumns` on `GetCommand` alongside `output: "wide" | "yaml" | "jsonpath" | "custom-columns"` so existing command checks remain backward compatible).
  - Keeping `output?: "wide" | "yaml" | "jsonpath" | "custom-columns"` with optional `jsonPath?: string` and `customColumns?: string` keeps `ParsedCommand` flat and serializable.
- **Evaluator (`packages/sim/src/engine/get.ts`)**:
  - `kubectl get deploy,svc,pods`: iterate normalized resources, render each section prefixed with `NAME` table (matching `kubectl` behavior where resource kind prefix is included, e.g. `pod/web`, `deployment.apps/api`, `service/web`) or return `No resources found` if all empty. Reject immediately if any requested resource type is unknown.
  - `kubectl get all`: expand to `["pods", "services", "deployments", "replicasets", "daemonsets", "statefulsets", "jobs", "cronjobs"]`.
  - JSONPath evaluator: deterministic lightweight parser supporting `.items[*]`, `.field.sub[0]`, `[?(@.key=='val')]` equality filters, `range ... end`, and literal `\n`/`\t`/space separators inside `{...}`. No `eval`/`new Function`.
  - Custom columns evaluator: split `<HEADER>:<PATH>` pairs, evaluate each `<PATH>` per matching object, and render via `formatTable`.

### 2. Node Maintenance (`cordon`, `uncordon`, `drain`, `taint`)
- **Types (`packages/sim/src/types.ts`)**:
  - Ensure `KubeNode.spec` includes optional `unschedulable?: boolean` and `version?: string` (defaulting to `"v1.30.4"`).
  - In `packages/sim/src/engine/reconcile-scheduling.ts`: `schedulePod` skips nodes where `node.spec?.unschedulable === true`.
  - In `packages/sim/src/engine/get.ts`: `getNodes` renders `Ready,SchedulingDisabled` when `node.spec?.unschedulable === true`, and displays `node.spec?.version ?? "v1.30.4"` in the `VERSION` column.
- **Commands (`packages/sim/src/kubectl/write-parsers.ts`, `packages/sim/src/engine/commands.ts`)**:
  - `cordon` / `uncordon`: sets `node.spec.unschedulable = true | false`.
  - `drain`: parses `--ignore-daemonsets`, `--delete-emptydir-data`, `--force`, `--grace-period=<n>`. Cordons node first; checks DaemonSet pods (fails unless `--ignore-daemonsets`); checks `PodDisruptionBudget` (`disruptionsAllowed <= 0` blocks eviction); deletes remaining pods on the node and emits `pod.deleted`.
  - `taint`: parses `kubectl taint nodes <node> key[=val]:Effect[-]` and adds/updates/removes taints on `node.spec.taints`.

### 3. Cluster-Admin Tools (`etcdctl`, `kubeadm`, `crictl`)
- **Parser (`packages/sim/src/kubectl/toolchain-parsers.ts`, `kubectl.ts`)**:
  - Dispatch `tokens[0] === "etcdctl"`, `"kubeadm"`, `"crictl"` in `parseCommand`.
  - `etcdctl`: accept `ETCDCTL_API=3` prefix or bare `etcdctl`, ignore standard TLS/endpoint flags (`--endpoints`, `--cacert`, `--cert`, `--key`), parse `snapshot save <file>`, `snapshot status <file>`, `snapshot restore <file> --data-dir=<dir>`.
  - `kubeadm`: parse `version`, `upgrade plan`, `upgrade apply <version>` (accepting `-y`/`--yes`), `upgrade node`.
  - `crictl`: parse `ps` (`-a`/`--all`, `--name`), `logs <id>`, `inspect <id>`.
- **Engine (`packages/sim/src/engine/toolchain.ts`)**:
  - `etcdctl`: `snapshot save` writes a deterministic JSON summary into `ctx.files[file]` (capturing `tick`, object count, deterministic hash via `hashString`); `snapshot status` reads and formats it as a table; `snapshot restore` validates the snapshot exists and writes a marker into `ctx.files[dataDir + "/member/snap/db"]`.
  - `kubeadm`: reads/updates `node.spec.version` on control-plane (`control-plane` role/label or first node) on `upgrade apply <version>` and worker nodes on `upgrade node`.
  - `crictl`: deterministically derives 12-char hex container IDs via `hashString(`${pod.metadata.uid}:${container.name}`)` for all scheduled Pods so `crictl ps`, `crictl logs <id>`, and `crictl inspect <id>` stay 100% consistent with `ClusterStore` and `VirtualClock`.

### 4. Certification Tasks, Checks & UI
- Add `etcdctl`, `kubeadm`, `crictl`, `cordon`, `uncordon`, `drain`, `taint` to `CommandCheck` in `packages/content/src/schema.ts` and `apps/web/src/lib/checks.ts`.
- Add 5 new tasks in `packages/content/src/certification-tasks/cka.ts` (4 tasks) and `cks.ts` (1 task), and update `certification-task-solutions.test.ts` to derive solution commands for the new verbs.
- Update `apps/web/src/lib/tab-complete.ts`, `apps/web/src/components/KubectlCheatsheet.tsx`, and `apps/web/src/lib/sandbox-presets.ts` (`multi-tier` preset).

## Risks & Simplifications
- All three cluster-admin tools (`etcdctl`, `kubeadm`, `crictl`) are explicitly deterministic browser simulations—no real etcd database, containerd socket, or static-pod manifests are modified. This matches Kubelab's `Fidelity limits are explicit` requirement.
- No new runtime dependencies are required.
