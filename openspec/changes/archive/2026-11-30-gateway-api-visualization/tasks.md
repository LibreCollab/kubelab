# Tasks: Gateway API Visualization

- [x] Extend `ClusterSnapshot`, `captureSnapshot`, and `signature` in `apps/web/src/lib/cluster-snapshot.ts` to track `gatewayClasses`, `gateways`, and `httpRoutes`.
- [x] Add `Gateway` and `HTTPRoute` cards, live health/attachment badges, and click-to-inspect (`kubectl describe`) support in `apps/web/src/components/ClusterMap.tsx` and `cluster-map.module.scss`.
- [x] Pass `gatewayClasses`, `gateways`, and `httpRoutes` from `lesson.$lessonId.tsx` and `sandbox.tsx` into `ClusterMap`.
- [x] Render animated Gateway API hop chains in `apps/web/src/components/ClusterScene.tsx` and `cluster-scene.module.scss`.
- [x] Add Vitest coverage for Gateway API snapshot change detection and Playwright E2E coverage on `gateway-api-101`.
- [x] Run `pnpm lint:fix`, `pnpm check`, `pnpm build`, and `pnpm test:e2e`.
