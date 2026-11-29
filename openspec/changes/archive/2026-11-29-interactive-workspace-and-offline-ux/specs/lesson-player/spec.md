# lesson-player Specification Delta

## ADDED Requirements

### Requirement: Manifest editor line numbers, diff preview, and kubectl edit integration
The inline `ManifestEditor` SHALL display line numbers, offer a diff preview comparing unsaved draft edits against the last saved virtual file, and automatically open the staged file when `kubectl edit` succeeds in the terminal.

#### Scenario: Running kubectl edit opens the resource in ManifestEditor
- **WHEN** a learner runs `kubectl edit deployment/web` in the lesson terminal
- **THEN** the `ManifestEditor` opens automatically with `deployment-web.yaml` loaded for editing

#### Scenario: Diff preview shows pending YAML changes
- **WHEN** a learner modifies text in `ManifestEditor` and switches to Diff view
- **THEN** added and removed lines relative to the saved file are highlighted before applying

### Requirement: Quick-reference kubectl cheatsheet drawer
The lesson player SHALL provide a collapsible `kubectl` cheatsheet drawer with searchable exam commands and one-click copy support.

#### Scenario: Filtering and copying a cheatsheet command
- **WHEN** a learner opens the cheatsheet drawer and filters by `rollout`
- **THEN** matching rollout commands remain visible and can be copied without leaving the lesson

### Requirement: Interactive ClusterMap resource inspection
Selecting a Node, Pod, Deployment, or Service inside `ClusterMap` SHALL display its live `kubectl describe` output (and `logs` tab for Pods) directly from the shared simulator state without recording a learner command or mutating cluster state.

#### Scenario: Clicking a Pod in ClusterMap displays describe and logs
- **WHEN** a learner clicks a running Pod inside `ClusterMap`
- **THEN** an inspector pane shows that Pod's live `describe` output, allows switching to its `logs`, and offers a button to copy the corresponding `kubectl` command
