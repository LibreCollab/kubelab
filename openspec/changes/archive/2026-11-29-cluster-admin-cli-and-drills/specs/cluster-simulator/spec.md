# cluster-simulator Delta Specification

## ADDED Requirements

### Requirement: Multi-resource get and structured output formatting
The simulator SHALL support comma-separated resource types and the `all` alias on `kubectl get`, as well as `-o jsonpath=<expr>` and `-o custom-columns=<spec>` output formats.

#### Scenario: Comma-separated get lists each resource type
- **WHEN** a learner runs `kubectl get deploy,svc,pods`
- **THEN** the simulator renders tables for each requested resource type present in the namespace, or reports `No resources found` if none exist

#### Scenario: Get all lists common workload and service resources
- **WHEN** a learner runs `kubectl get all`
- **THEN** the simulator lists pods, services, deployments, replicasets, daemonsets, statefulsets, jobs, and cronjobs in the active namespace

#### Scenario: JSONPath extracts fields from single or list responses
- **WHEN** a learner runs `kubectl get pods -o jsonpath='{.items[*].metadata.name}'` or `kubectl get pod web -o jsonpath='{.status.podIP}'`
- **THEN** the simulator evaluates the path expression deterministically against the matching cluster objects and prints the extracted values

#### Scenario: Custom columns renders requested table headers and values
- **WHEN** a learner runs `kubectl get pods -o custom-columns=NAME:.metadata.name,NODE:.spec.nodeName`
- **THEN** the simulator outputs an aligned table with the requested headers and resolved field values (or `<none>` when missing)

#### Scenario: Invalid output expression fails clearly
- **WHEN** a learner passes an empty or malformed `-o jsonpath=` or `-o custom-columns=` specification
- **THEN** the simulator returns a non-zero parse error without mutating cluster state

### Requirement: Node maintenance commands
The simulator SHALL support `kubectl cordon`, `kubectl uncordon`, `kubectl drain`, and `kubectl taint` against cluster Nodes.

#### Scenario: Cordoning a node blocks new Pod placement
- **WHEN** a learner runs `kubectl cordon node-1`
- **THEN** `node-1` is marked unschedulable, displays `Ready,SchedulingDisabled` in `kubectl get nodes`, and the scheduler does not place new Pods onto `node-1`

#### Scenario: Uncordoning restores scheduling
- **WHEN** a learner runs `kubectl uncordon node-1`
- **THEN** `node-1` becomes schedulable again and displays `Ready` in `kubectl get nodes`

#### Scenario: Draining evicts non-DaemonSet pods and respects PDBs
- **WHEN** a learner runs `kubectl drain node-1 --ignore-daemonsets`
- **THEN** `node-1` is cordoned, eligible non-DaemonSet Pods are evicted (emitting `pod.deleted` events) while DaemonSet Pods remain; if DaemonSet Pods exist without `--ignore-daemonsets` or a `PodDisruptionBudget` would be violated, the drain reports the blocking error

#### Scenario: Tainting adds and removes node taints
- **WHEN** a learner runs `kubectl taint nodes node-1 env=prod:NoSchedule` and later `kubectl taint nodes node-1 env=prod:NoSchedule-`
- **THEN** the taint is added and then removed from `node-1.spec.taints`, affecting Pod scheduling accordingly

### Requirement: Cluster-admin CLI drills (etcdctl, kubeadm, crictl)
The simulator SHALL provide deterministic in-browser simulations for `etcdctl`, `kubeadm`, and `crictl` exam workflows, clearly labeled as simplified teaching simulations.

#### Scenario: etcdctl snapshot save, status, and restore
- **WHEN** a learner runs `etcdctl snapshot save /tmp/etcd.db`, `etcdctl snapshot status /tmp/etcd.db`, and `etcdctl snapshot restore /tmp/etcd.db --data-dir=/var/lib/etcd-restored`
- **THEN** the simulator stores deterministic snapshot metadata in virtual files, prints revision/key/hash status, and records the restored data directory without accessing a real etcd server

#### Scenario: Missing snapshot fails status or restore
- **WHEN** a learner runs `etcdctl snapshot status missing.db` or `etcdctl snapshot restore missing.db --data-dir=/tmp/out`
- **THEN** the simulator returns an error indicating the snapshot file does not exist

#### Scenario: kubeadm version and upgrade workflow
- **WHEN** a learner runs `kubeadm upgrade plan`, `kubeadm upgrade apply v1.31.2`, and `kubeadm upgrade node`
- **THEN** the simulator reports available target versions, updates the control-plane and worker node kubelet versions in cluster state, and reflects the upgraded versions in `kubectl get nodes`

#### Scenario: crictl inspects containers running in the cluster
- **WHEN** a learner runs `crictl ps`, `crictl logs <id>`, or `crictl inspect <id>`
- **THEN** the simulator derives deterministic container IDs from cluster Pods and returns running container status, Pod logs, or container metadata JSON
