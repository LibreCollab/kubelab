# Design: Gateway API Visualization

## Snapshot & Change Detection
- `ClusterSnapshot` adds `gatewayClasses: KubeGatewayClass[]`, `gateways: KubeGateway[]`, and `httpRoutes: KubeHTTPRoute[]`.
- `signature(snapshot)` serializes `gatewayClasses` (name, controllerName), `gateways` (namespace, name, gatewayClassName, listeners), and `httpRoutes` (namespace, name, parentRefs, hostnames, rules) so `kubectl apply`, `patch`, or `delete` on Gateway API objects triggers `ClusterScene`.

## ClusterMap Routing Section
- Summary chip includes Gateway/HTTPRoute counts when present alongside Pods and Services (while preserving existing `data-pods`/`data-services` attributes and adding `data-gateways`/`data-httproutes`).
- `Gateway` cards:
  - Clickable to open the inspector drawer (`kubectl describe gateway <name>`).
  - Programmed state: true when `gatewayClasses` contains `gateway.spec.gatewayClassName`.
  - Listeners list: `HTTP :80`, `HTTPS :443 (TLS: <secret>)`.
- `HTTPRoute` cards:
  - Clickable to open the inspector drawer (`kubectl describe httproute <name>`).
  - Parent status: attached when `parentRefs[0]` resolves to an existing `Gateway` whose `GatewayClass` exists; otherwise displays a `502` unattached/unprogrammed warning.
  - Per-rule backend status: resolves backend Service + matching port + ready Pod endpoints; highlights port mismatch or 0 ready endpoints with a warning indicator.

## ClusterScene Traffic Chain
- When `frame.gateways.length > 0 || frame.httpRoutes.length > 0`, `ClusterScene` renders compact animated hop cards (`GatewayClass → Gateway → HTTPRoute → Service → endpoints`) with `data-status="ok" | "warn" | "error"` per hop using existing semantic CSS variables (`--color-accent`, `--color-warning`, `--color-danger`).
