# certification Delta Specification

## ADDED Requirements

### Requirement: Cluster-admin hands-on certification tasks
The CKA and CKS hands-on task pools SHALL include solvable tasks covering `etcdctl` backup/restore, `kubeadm` cluster upgrade, `cordon`/`drain` node maintenance, `-o jsonpath` structured queries, and `crictl` container runtime inspection.

#### Scenario: New cluster-admin tasks pass automated solution verification
- **WHEN** the certification task solution test suite runs against every CKA and CKS task
- **THEN** all new cluster-admin tasks start with zero passing checks and reach 100% passing checks after applying their expected commands

#### Scenario: Cheatsheet and Tab completion surface new CLI commands
- **WHEN** a learner opens the kubectl cheatsheet or presses Tab in a lesson, lab, or sandbox terminal
- **THEN** `cordon`, `uncordon`, `drain`, `taint`, `etcdctl`, `kubeadm`, and `crictl` commands are discoverable and completable
