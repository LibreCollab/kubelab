# learner-progress Delta Specification

## ADDED Requirements

### Requirement: Progress backup export and import
The application SHALL allow learners to export all local progress data (lessons, metadata, knowledge exam attempts, lab exam attempts, review cards, and readiness snapshots) as a versioned JSON file and to import a valid backup file to restore that state locally.

#### Scenario: Export produces a complete versioned backup
- **WHEN** a learner triggers progress export after completing lessons or exams
- **THEN** the exported JSON contains a schema version, export timestamp, and every local progress table

#### Scenario: Valid import restores local state
- **WHEN** a learner imports a valid Kubelab progress backup JSON file
- **THEN** IndexedDB tables are replaced atomically, the UI refreshes to show the restored XP, streak, and completed lessons, and a confirmation message appears

#### Scenario: Invalid import is rejected safely
- **WHEN** a learner selects malformed JSON or a file with an unsupported schema/shape
- **THEN** the import is rejected with an inline error message and existing local progress remains unchanged
