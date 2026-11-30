# lesson-player Specification

## Purpose

Let learners read short theory, practice Kubernetes commands in context, see checkpoints react, and inspect the simulated cluster state behind each change.

## Requirements

### Requirement: Lesson content and objectives
A lesson page SHALL show the lesson title, unit, XP value, objectives, and authored theory while preserving navigation back to the roadmap.

#### Scenario: Learner opens a lesson
- **WHEN** a learner navigates to an unlocked lesson
- **THEN** the page shows its theory, objectives, XP, and current checkpoint state

### Requirement: Interactive and theory lesson modes
Lessons with non-quiz checks SHALL provide the simulated terminal; quiz-only lessons SHALL present knowledge checks without a terminal.

#### Scenario: Interactive lesson shows terminal
- **WHEN** a lesson contains a pod, command, deployment, service, configuration, DNS, ingress, or environment check
- **THEN** the lesson exposes the terminal and cluster controls

#### Scenario: Theory lesson stays quiz-only
- **WHEN** every check in a lesson is a quiz
- **THEN** the terminal is hidden and the quiz cards are available

### Requirement: Live checkpoints
The lesson SHALL re-evaluate checks after commands and simulator ticks, show passed and pending checks, and list the next unmet checkpoint.

#### Scenario: Checkpoint passes
- **WHEN** the learner creates the expected resource or runs the required command
- **THEN** the corresponding checkpoint becomes passed without a page reload

#### Scenario: Checkpoint remains pending
- **WHEN** the cluster state or command history does not satisfy a check
- **THEN** the checkpoint stays pending and the next-check indicator names it

### Requirement: Guided command validation
Guided lessons SHALL reject a mismatched `kubectl run` before it mutates the cluster when the pod name, namespace, labels, or image differ from the lesson requirement.

#### Scenario: Wrong pod image is rejected
- **WHEN** a learner runs a guided pod command with the wrong image
- **THEN** the terminal reports the mismatch and no Pod is created

#### Scenario: Read-only commands remain unaffected
- **WHEN** a learner runs a non-mutating command in a guided lesson
- **THEN** the command executes with normal simulator behavior

### Requirement: Hints and completion
Lessons SHALL provide authored hints while checks are pending and SHALL award the lesson XP exactly once when every check passes.

#### Scenario: Learner requests a hint
- **WHEN** pending checks exist and hints were authored
- **THEN** the hint disclosure is available

#### Scenario: Lesson completion is idempotent
- **WHEN** all checks pass for an incomplete lesson
- **THEN** the lesson is marked complete and its XP is awarded once

### Requirement: Cluster visualization
The lesson SHALL expose a cluster status control and a map view whose resources reflect the same simulator state used by terminal output and checks, including Gateway API (`GatewayClass`, `Gateway`, and `HTTPRoute`) routing relationships when present.

#### Scenario: Mutating command updates the scene
- **WHEN** a learner runs a successful mutating command (including applying or modifying a `Gateway` or `HTTPRoute`)
- **THEN** the cluster scene becomes available and can replay the change

#### Scenario: Read-only command does not open the scene
- **WHEN** a learner runs a read-only command
- **THEN** no change scene is opened

#### Scenario: Inspector is dismissible
- **WHEN** the learner opens the cluster status inspector
- **THEN** the learner can close it without losing lesson or terminal state

#### Scenario: Gateway API routing chain is visible and inspectable
- **WHEN** a cluster contains `Gateway` or `HTTPRoute` resources and the learner opens the cluster map
- **THEN** the Routing section displays `Gateway` programming/listener status and `HTTPRoute` parent-to-backend endpoint status, and clicking either card opens its `kubectl describe` output

### Requirement: Terminal log follow mode
The terminal SHALL enter follow mode for `kubectl logs -f`, display incoming lines, and ignore normal editing until cancelled.

#### Scenario: Follow starts
- **WHEN** a learner submits a follow command for a valid Pod
- **THEN** existing log lines appear and the terminal waits for more

#### Scenario: New lines appear
- **WHEN** the simulator emits new log lines during follow
- **THEN** the terminal appends them without a new command prompt

#### Scenario: Ctrl+C stops follow
- **WHEN** the learner presses Ctrl+C during follow
- **THEN** streaming stops and the terminal returns to the command prompt

#### Scenario: Non-follow commands are unchanged
- **WHEN** a learner submits a command other than log follow
- **THEN** the terminal executes it through the normal command path

### Requirement: Hands-on-only messaging
The knowledge-exam route SHALL explain when a track is hands-on-only and SHALL link to its lab exam.

#### Scenario: Hands-on exam link
- **WHEN** a learner opens `/exam/cka`
- **THEN** the page explains that CKA is hands-on-only and links to the lab runner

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
