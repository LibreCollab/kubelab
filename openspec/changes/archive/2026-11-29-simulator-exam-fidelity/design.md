# Design: Simulator Exam Fidelity

## Cross-Package Data Flow

- `packages/sim/src/kubectl/types.ts` extends `ParsedCommand` with:
  - `dryRun?: "client"` and `output?: "yaml"` on `run` and `create` variants.
  - `fromCronJob?: string` on `create` (`resource: "job"`).
  - `patchType?: "strategic" | "merge" | "json"` on `patch`.
  - `asGroup?: string[]` on `authCanI`.
  - New `{ verb: "edit"; resource: string; name: string; namespace: string }` variant.
- `packages/sim/src/types.ts` adds optional `editTarget?: { kind: string; name: string; namespace: string; filename: string; yaml: string }` to `CommandResult` so UI consumers (`LessonPlayer`, `Sandbox`, `LabExam`) can react to `kubectl edit` without parsing terminal text.

## Simulator Semantics & Simplifications

1. **`--dry-run=client -o yaml`**:
   - Constructs the exact object that `executeRun` / `executeCreate` would upsert, strips simulator-only zeroed runtime metadata (`uid`, `resourceVersion`, `creationTick`), serializes via `yaml.stringify`, and returns `{ ok: true, output }` without touching `ctx.store` or emitting events.
   - Simplification: `--dry-run=server` is rejected with a clear hint to use `--dry-run=client`.
2. **`kubectl edit`**:
   - Resolves the target resource from `ctx.store`, serializes it to clean YAML, writes it to a virtual file `<kind>-<name>.yaml` in `ctx.files` so `kubectl apply -f <kind>-<name>.yaml` works immediately, and returns `editTarget` in `CommandResult`.
   - Simplification: In headless CLI tests, `kubectl edit` stages the virtual file and prints the staged filename + YAML hint; in the web UI, `ManifestEditor` opens that file automatically.
3. **`kubectl create job <name> --from=cronjob/<cj>`**:
   - Looks up `CronJob` in `command.namespace`, clones `cronJob.spec.jobTemplate` (`completions ?? 1`, `parallelism ?? 1`, `template`), creates the `Job` with `cronjob` label, and leaves Pod creation to the deterministic `reconcileJobs` tick.
4. **`kubectl patch`**:
   - Default (`strategic`/`merge`) continues using deep `mergeManifest` with `null` deletion semantics.
   - `--type=json` parses an array of `{ op: "add" | "replace" | "remove", path: "/a/b/0", value?: unknown }` operations and applies them immutably to a clone of the stored object before upserting.
5. **`kubectl auth can-i --as=...` & `--as-group=...`**:
   - Evaluates matching `RoleBinding` (in target namespace) and `ClusterRoleBinding` subjects against `User`, `ServiceAccount` (`system:serviceaccount:<ns>:<name>`), and `Group` (from `--as-group` and `system:authenticated`).
6. **`NetworkPolicy` egress & DNS port 53**:
   - Adds `egressDnsAllowed(ctx, sourcePod)` in `packages/sim/src/engine/network-policy.ts`: if any `Egress` NetworkPolicy selects `sourcePod`, DNS resolution (`nslookup`, `dig`, or `curl` hostname lookup to a Service) succeeds only if at least one egress rule permits port `53` (UDP/TCP or wildcard ports) to either any destination (`to === undefined`) or a peer matching `kube-system` / `k8s-app=kube-dns` / `0.0.0.0/0`.
   - Simplification: Simulated cluster treats `kube-system` DNS as a synthetic target pod with `namespace: "kube-system"`, `labels: { "k8s-app": "kube-dns" }`, `podIP: "10.96.0.10"`.

## Compatibility & Risks

- Existing lessons and certification tasks that seed `NetworkPolicy` with `policyTypes: ["Egress"]` must continue passing `lesson-completability.test.ts` and `certification-task-solutions.test.ts`; verify all 59 lessons and 105 task solutions after adding DNS egress enforcement.
- No new dependencies required (`yaml` is already in `packages/sim`).
