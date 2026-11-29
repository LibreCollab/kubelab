# certification Delta Specification

## ADDED Requirements

### Requirement: Gateway API, expanded domain pools, and broken-manifest debugging tasks
The CKA, CKAD, and CKS hands-on pools SHALL include Gateway API tasks, at least 7 tasks in every previously 5-task domain (`CKA Storage`, `CKAD Services & networking`, `CKS Cluster setup`, `CKS Supply chain security`), and broken-manifest debugging tasks where no pre-solved `fix.yaml` is provided.

#### Scenario: Broken-manifest debugging tasks require fixing the defect
- **WHEN** a broken-manifest debugging task starts
- **THEN** applying the initial `broken.yaml` untouched does not satisfy the task's checks, and repairing the defect via `ManifestEditor`, `kubectl edit`, or `kubectl patch` satisfies all checks

#### Scenario: Every domain meets updated task depth and passes automated solution tests
- **WHEN** the certification task solution suite runs
- **THEN** all CKA, CKAD, and CKS tasks start with zero passing checks and reach 100% passing checks using valid learner commands
