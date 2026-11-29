# cluster-simulator Specification Delta

## ADDED Requirements

### Requirement: Client-side dry-run manifest generation
The simulator SHALL support `--dry-run=client` with `-o yaml` on `kubectl run` and `kubectl create` commands, returning valid YAML output without mutating cluster store state or emitting cluster events.

#### Scenario: Dry-run Pod generation outputs YAML without creating the Pod
- **WHEN** a learner runs `kubectl run web --image=nginx --dry-run=client -o yaml`
- **THEN** the command succeeds with YAML containing `kind: Pod`, `name: web`, and `image: nginx`, and no Pod named `web` exists in the cluster store

#### Scenario: Dry-run Deployment generation outputs YAML without creating the Deployment
- **WHEN** a learner runs `kubectl create deployment api --image=nginx --replicas=3 --dry-run=client -o yaml`
- **THEN** the command succeeds with YAML containing `kind: Deployment`, `name: api`, and `replicas: 3`, and no Deployment named `api` exists in the cluster store

#### Scenario: Unsupported server dry-run is rejected clearly
- **WHEN** a learner runs `kubectl run web --image=nginx --dry-run=server -o yaml`
- **THEN** the command fails with an error explaining that only `--dry-run=client` is simulated

### Requirement: Resource staging via kubectl edit
The simulator SHALL support `kubectl edit <resource>/<name>` and `kubectl edit <resource> <name>` by serializing the live object to a virtual manifest file and returning structured edit target metadata.

#### Scenario: Editing an existing Deployment stages its YAML
- **WHEN** a learner runs `kubectl edit deployment/web` for an existing Deployment
- **THEN** the simulator writes `deployment-web.yaml` to its virtual file map and returns `ok: true` with `editTarget` pointing to that file

#### Scenario: Editing a missing resource returns NotFound
- **WHEN** a learner runs `kubectl edit pod/missing`
- **THEN** the command fails with a standard `NotFound` error

### Requirement: Manual Job creation from a CronJob
The simulator SHALL support `kubectl create job <name> --from=cronjob/<cronjob>` to create a one-off Job from an existing CronJob's `jobTemplate`.

#### Scenario: Creating a Job from an existing CronJob
- **WHEN** a learner runs `kubectl create job manual-run --from=cronjob/nightly`
- **THEN** the simulator creates a `Job` named `manual-run` inheriting the CronJob's container template, and advancing ticks runs its Pod to completion

#### Scenario: Missing source CronJob returns NotFound
- **WHEN** a learner runs `kubectl create job manual-run --from=cronjob/does-not-exist`
- **THEN** the command fails with a `NotFound` error for the CronJob

### Requirement: JSON Patch and strategic merge support in kubectl patch
The simulator SHALL support `--type=json` (RFC 6902 `add`, `replace`, `remove` operations) in addition to `--type=strategic` and `--type=merge` on `kubectl patch`.

#### Scenario: JSON patch updates nested container image
- **WHEN** a learner runs `kubectl patch deployment web --type=json -p '[{"op":"replace","path":"/spec/template/containers/0/image","value":"nginx:1.27"}]'`
- **THEN** the Deployment's first container image updates to `nginx:1.27`

#### Scenario: Invalid JSON patch path or payload fails cleanly
- **WHEN** a learner runs `kubectl patch deployment web --type=json -p 'not-json'`
- **THEN** the command fails with a descriptive error and leaves the Deployment unchanged

### Requirement: NetworkPolicy DNS egress enforcement
When an Egress `NetworkPolicy` selects a source Pod, the simulator SHALL enforce port 53 egress permission before allowing DNS lookup commands (`nslookup`, `dig`, `getent`), modeling cluster DNS as a synthetic `kube-system` endpoint (`10.96.0.10`, label `k8s-app=kube-dns`).

#### Scenario: Default-deny Egress blocks DNS lookup
- **WHEN** a default-deny Egress `NetworkPolicy` selects Pod `client` and a learner runs `kubectl exec client -- nslookup web`
- **THEN** the DNS lookup fails due to NetworkPolicy egress denial

#### Scenario: Egress policy allowing port 53 permits DNS lookup
- **WHEN** an Egress `NetworkPolicy` selecting Pod `client` allows egress on port `53`
- **THEN** `kubectl exec client -- nslookup web` resolves the Service IP successfully

### Requirement: Impersonated RBAC group evaluation
The simulator SHALL support `--as-group=<group>` alongside `--as=<subject>` in `kubectl auth can-i`, evaluating both `RoleBinding` and `ClusterRoleBinding` subjects for users, service accounts, and groups.

#### Scenario: Group binding grants permission under --as-group
- **WHEN** a `RoleBinding` binds group `devs` to a Role allowing `get` on `pods` and a learner runs `kubectl auth can-i get pods --as=alice --as-group=devs`
- **THEN** the command returns `yes`
