# certification Delta Specification

## ADDED Requirements

### Requirement: Balanced hands-on domain coverage
Every hands-on certification domain across CKA, CKAD, and CKS SHALL map at least five solvable hands-on tasks belonging to that track's task pool.

#### Scenario: Every hands-on domain meets the minimum task floor
- **WHEN** the certification roadmaps and task pools are validated
- **THEN** every domain in CKA, CKAD, and CKS references at least five unique tasks from its own track

#### Scenario: New domain tasks are solvable in the simulator
- **WHEN** the automated certification task solution suite runs
- **THEN** every new CKA, CKAD, and CKS task completes all of its checks against `SimEngine`
