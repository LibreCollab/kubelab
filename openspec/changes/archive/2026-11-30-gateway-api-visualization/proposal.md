# Proposal: Gateway API Visualization in ClusterMap and ClusterScene

## Why
Kubelab now supports Gateway API (`GatewayClass`, `Gateway`, `HTTPRoute`) in the simulator, lessons (`gateway-api-101`), and CKA/CKAD/CKS hands-on labs, but `ClusterMap` and `ClusterScene` only visualize Pods, Deployments, ReplicaSets, Services, Ingresses, ConfigMaps, and Secrets. Learners working on Gateway API lessons or debugging broken `HTTPRoute` manifests cannot see Gateway programming status, listener TLS configuration, parent attachment, or live traffic chains in the visual cluster inspector or replayable change scene.

## What Changes
- Extend `ClusterSnapshot` and snapshot change detection to include `gatewayClasses`, `gateways`, and `httpRoutes`.
- Render `Gateway` cards (showing `GatewayClass`, Programmed/Unprogrammed badge, and HTTP/HTTPS listeners with TLS secret names) and `HTTPRoute` cards (showing parent Gateway attachment status, rule path-to-Service-to-endpoint chains, and broken-hop warnings) in `ClusterMap`'s Routing section.
- Extend `ClusterMap`'s click-to-inspect drawer to inspect `Gateway` and `HTTPRoute` resources via `kubectl describe`.
- Render a compact Gateway API traffic-chain view (`GatewayClass → Gateway → HTTPRoute → Service → Pods`) in `ClusterScene` when Gateway API resources are present.
- Add Vitest coverage for snapshot change detection and Playwright E2E coverage on `gateway-api-101`.

## Impact
- `apps/web/src/lib/cluster-snapshot.ts` (plus unit tests)
- `apps/web/src/components/ClusterMap.tsx` and `cluster-map.module.scss`
- `apps/web/src/components/ClusterScene.tsx` and `cluster-scene.module.scss`
- `apps/web/src/routes/lesson.$lessonId.tsx` and `apps/web/src/routes/sandbox.tsx`
- `e2e/lessons.spec.ts`
