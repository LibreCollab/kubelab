# cluster-simulator Delta Specification

## ADDED Requirements

### Requirement: Gateway API resources and HTTP routing
The simulator SHALL support `GatewayClass`, `Gateway`, and `HTTPRoute` resources (explicitly labeled as a simplified teaching subset) across `apply`, `get`, `describe`, `delete`, `edit`, `patch`, and `kubectl exec ... -- curl` routing.

#### Scenario: HTTPRoute routes traffic through a Gateway to a ready Service backend
- **WHEN** a `Gateway` and an `HTTPRoute` referencing that `Gateway` and a backend `Service` exist, and the `Service` selects ready Pods
- **THEN** `kubectl exec <pod> -- curl http://<hostname><path>` routes to a ready backend Pod and reports the `HTTPRoute`, `Gateway`, `Service`, and Pod

#### Scenario: Missing Gateway or unready backend returns a routing error
- **WHEN** an `HTTPRoute` references a missing `Gateway` or a `Service` with no ready endpoints
- **THEN** `kubectl exec <pod> -- curl http://<hostname><path>` returns a non-zero 502/503 routing error

#### Scenario: Gateway API resources list and describe cleanly
- **WHEN** a learner runs `kubectl get gatewayclasses`, `kubectl get gateways`, `kubectl get httproutes`, or `kubectl describe httproute <name>`
- **THEN** the simulator renders tabular status including controller/class, hostnames, parentRefs, and backendRefs
