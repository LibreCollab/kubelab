# cluster-sandbox Specification Delta

## ADDED Requirements

### Requirement: Sandbox cheatsheet and kubectl edit workflow
The `/sandbox` route SHALL include the collapsible `kubectl` cheatsheet drawer and open `ManifestEditor` automatically when a learner runs `kubectl edit <resource>/<name>`.

#### Scenario: Editing a resource in sandbox stages and opens its manifest
- **WHEN** a learner runs `kubectl edit service/web` in `/sandbox`
- **THEN** `ManifestEditor` opens `service-web.yaml` so the learner can modify and re-apply it
