# Tasks: Simulator Exam Fidelity

- [x] 1. Extend `ParsedCommand` and flag parsers in `packages/sim/src/kubectl/` for `--dry-run=client`, `-o yaml` on `run`/`create`, `kubectl edit`, `create job --from=cronjob/...`, `patch --type=json|merge|strategic`, and `auth can-i --as-group=...`.
- [x] 2. Implement `--dry-run=client -o yaml` in `executeRun` and `executeCreate` without mutating `ClusterStore` or emitting events.
- [x] 3. Implement `executeEdit` staging virtual YAML files and returning `CommandResult.editTarget`, and wire `edit` in `SimEngine.execute`.
- [x] 4. Implement `kubectl create job <name> --from=cronjob/<cj>` in `executeCreate`.
- [x] 5. Implement RFC 6902 JSON Patch (`add`, `replace`, `remove`) in `executePatch` alongside deep merge.
- [x] 6. Extend `executeAuthCanI` to evaluate `--as-group` bindings in `RoleBinding` and `ClusterRoleBinding`.
- [x] 7. Add `egressDnsAllowed` in `packages/sim/src/engine/network-policy.ts` and enforce it on DNS lookups in `executeExec` (`nslookup`, `dig`, and `curl` Service DNS resolution).
- [x] 8. Add Vitest unit tests covering all new CLI flags, dry-run, `edit`, `create job --from=cronjob`, JSON patch, `--as-group`, and DNS egress policies, and run `pnpm check` to confirm all 59 lessons and 105 certification solutions pass.
