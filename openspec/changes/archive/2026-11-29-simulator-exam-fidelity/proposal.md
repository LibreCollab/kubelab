# Proposal: Simulator Exam Fidelity

## Why

Real CKA, CKAD, and CKS exams rely heavily on imperative manifest generation (`--dry-run=client -o yaml`), quick in-place resource inspection/editing (`kubectl edit`), triggering one-off Jobs from CronJobs (`kubectl create job --from=cronjob/...`), patching resources with JSON or strategic-merge payloads, checking impersonated RBAC permissions (`kubectl auth can-i --as=...`), and debugging DNS egress under default-deny `NetworkPolicy` rules (UDP/TCP port 53). Adding these core workflows to `@kubelab/sim` makes hands-on drills and mock exams match real exam muscle memory.

## What Changes

- Add `--dry-run=client` and `-o yaml` support to `kubectl run` and `kubectl create` (deployment, configmap, secret, service, job) so learners can preview generated YAML without mutating cluster state.
- Add `kubectl edit <kind>/<name>` (or `kubectl edit <kind> <name>`) to the simulator parser and engine, returning a canonical YAML representation and metadata (`editTarget`) so UI layers can open the resource directly in `ManifestEditor`.
- Add `kubectl create job <name> --from=cronjob/<cronjob>` to spawn a Job from an existing CronJob's `jobTemplate`.
- Expand `kubectl patch` to support `--type=json` (JSON Patch RFC 6902 `add`/`replace`/`remove` operations) alongside deep merge (`strategic`/`merge`) patches.
- Harden `kubectl auth can-i --as=<user>` with explicit namespace, resource/subresource, and `--as-group` evaluation against RoleBindings and ClusterRoleBindings.
- Enforce `NetworkPolicy` egress rules on DNS lookups (`exec nslookup` / `dig` / Service DNS resolution inside `exec curl`), requiring port 53 egress when an Egress policy selects the source Pod.

## Non-Goals

- Full interactive terminal `vi`/`nano` PTY editing inside xterm.js (UI opening in `ManifestEditor` is handled by `interactive-workspace-and-offline-ux`).
- Real kube-apiserver admission webhooks or server-side dry-run (`--dry-run=server`).
- Arbitrary JSONPath or full OpenAPI strategic-merge list-key merging beyond standard Kubernetes container/volume/spec fields.
