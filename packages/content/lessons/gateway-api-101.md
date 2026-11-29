Kubernetes **Gateway API** is the role-oriented successor to Ingress. Instead of cramming controller annotations, TLS listeners, and application path rules into a single object, Gateway API splits ownership cleanly across three resources:

1. **`GatewayClass`** (cluster-scoped) — defines the controller implementation (such as Envoy Gateway, NGINX, or Cilium), much like `StorageClass` does for storage.
2. **`Gateway`** (namespaced) — owned by platform operators to declare network listeners, ports, protocols, and TLS certificates.
3. **`HTTPRoute`** (namespaced) — owned by application teams to attach hostname and path routing rules to a parent `Gateway` via `parentRefs` and forward traffic to backend `Service`s via `backendRefs`.

In this simulator, Gateway API is modeled as a simplified teaching subset: `HTTPRoute` matches hostnames and `PathPrefix` rules against an existing parent `Gateway`, forwards requests to ready backend Service Pods, and respects `NetworkPolicy`. Advanced features like weighted traffic splitting, header transforms, and `ReferenceGrant` are not simulated.

Inspect the seeded `Gateway`, apply `route.yaml` to attach `api-route` to `web-gw`, and test routing from the `client` Pod with `curl`.
