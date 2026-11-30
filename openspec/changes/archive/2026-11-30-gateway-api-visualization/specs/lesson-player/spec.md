## MODIFIED Requirements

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
