# lesson-player Delta Specification

## ADDED Requirements

### Requirement: Terminal tab completion
The simulated terminal SHALL support `Tab` completion for `kubectl` verbs, resource types, and live resource names or virtual manifest filenames from the active simulator state.

#### Scenario: Unique match completes inline
- **WHEN** a learner types an unambiguous prefix (such as `kubectl get dep` or a unique Pod name) and presses `Tab`
- **THEN** the terminal completes the token inline and keeps the cursor at the end of the completed word

#### Scenario: Multiple matches complete common prefix and list candidates
- **WHEN** a learner presses `Tab` on a prefix that matches multiple commands, resources, or object names
- **THEN** the terminal extends to the longest common prefix and displays the matching candidates without mutating cluster state

#### Scenario: No match leaves input unchanged
- **WHEN** a learner presses `Tab` on a token with no matching completions
- **THEN** the input buffer remains unchanged

### Requirement: Inline YAML manifest editor
Interactive lessons, lab exams, and the sandbox SHALL expose a collapsible YAML manifest drawer that lists the active simulator's virtual files, allows editing or creating a manifest file, saves changes into `SimEngine`, and lets the learner apply the active file directly.

#### Scenario: Editing and applying a manifest updates the cluster
- **WHEN** a learner edits a YAML file in the manifest drawer and triggers Apply
- **THEN** the updated file is written to `SimEngine` and applied via `kubectl apply -f <filename>`, updating terminal output, checks, and cluster map

#### Scenario: Creating a new manifest in an empty scenario
- **WHEN** a scenario has no pre-seeded files and the learner opens the manifest drawer
- **THEN** a default `manifest.yaml` buffer is available to edit and apply

> Intentional simplification: The manifest editor operates on the simulator's in-memory virtual file map rather than a real container filesystem, and `Tab` completion covers the simulated `kubectl` subset rather than dynamic server-side OpenAPI discovery.
