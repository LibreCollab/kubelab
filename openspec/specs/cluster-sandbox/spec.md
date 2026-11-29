# cluster-sandbox Specification

## Purpose

Provide an unguided simulated cluster playground where learners can experiment with `kubectl`, YAML manifests, and cluster topologies without lesson guards or XP side effects.

## Requirements

### Requirement: Sandbox route and navigation
The application SHALL provide a `/sandbox` route reachable from the primary site navigation without requiring any prior lesson completion.

#### Scenario: Learner opens the sandbox from the header
- **WHEN** a learner clicks the Sandbox navigation link
- **THEN** `/sandbox` renders with a live simulated terminal, cluster controls, and preset selector

### Requirement: Preset cluster templates
The sandbox SHALL offer preset cluster scenarios (including an empty cluster, a multi-tier web app, a broken Service/DNS scenario, and a crashlooping Pod) and SHALL allow switching presets or resetting the active preset cleanly.

#### Scenario: Switching preset reseeds the simulator
- **WHEN** a learner selects a different preset template
- **THEN** the simulator resets to that preset's nodes, objects, and virtual files and updates the live cluster map

#### Scenario: Reset restores the current preset
- **WHEN** a learner activates the sandbox reset control after mutating resources
- **THEN** the simulator returns to the clean initial state of the selected preset

### Requirement: Unguided execution and isolation
Commands in the sandbox SHALL run directly against `SimEngine` without lesson-guard rejections and SHALL NOT mutate learner XP, streaks, or lesson completion records.

#### Scenario: Arbitrary kubectl commands succeed
- **WHEN** a learner runs `kubectl run` or `kubectl create deployment` with any valid arguments in `/sandbox`
- **THEN** the simulator creates the resource and reflects it in the cluster map without modifying IndexedDB progress

### Requirement: Accessible and mobile-safe sandbox
The `/sandbox` route SHALL pass serious accessibility checks and SHALL NOT overflow horizontally at a 390px mobile viewport.

#### Scenario: Sandbox renders cleanly on mobile
- **WHEN** a learner opens `/sandbox` at a 390px viewport
- **THEN** the page fits without horizontal overflow and passes serious axe checks

### Requirement: Sandbox cheatsheet and kubectl edit workflow
The `/sandbox` route SHALL include the collapsible `kubectl` cheatsheet drawer and open `ManifestEditor` automatically when a learner runs `kubectl edit <resource>/<name>`.

#### Scenario: Editing a resource in sandbox stages and opens its manifest
- **WHEN** a learner runs `kubectl edit service/web` in `/sandbox`
- **THEN** `ManifestEditor` opens `service-web.yaml` so the learner can modify and re-apply it
