# Design: Gateway API Support, Broken-Manifest Debugging Labs, and Domain Top-Up

## 1. Gateway API in `@kubelab/sim`
- **Types (`packages/sim/src/types.ts`)**:
  - `KubeGatewayClass` (cluster-scoped): `spec: { controllerName: string }`
  - `KubeGateway` (namespaced): `spec: { gatewayClassName: string; listeners: Array<{ name: string; protocol: string; port: number; hostname?: string; tls?: { certificateRefs?: Array<{ name: string }> } }> }`
  - `KubeHTTPRoute` (namespaced): `spec: { parentRefs: Array<{ name: string; namespace?: string }>; hostnames?: string[]; rules: Array<{ matches?: Array<{ path?: { type?: string; value: string } }>; backendRefs: Array<{ name: string; port: number }> }> }`
- **Lexer & Commands**:
  - Add aliases in `packages/sim/src/kubectl/lexer.ts`: `gatewayclass`/`gatewayclasses`/`gc`, `gateway`/`gateways`/`gtw`, `httproute`/`httproutes`.
  - Register `GatewayClass` as cluster-scoped in `engine.ts`, `apply.ts`, `get.ts`, `describe.ts`, `commands.ts` (`delete`/`edit`/`patch`).
  - Render tables in `get.ts` (`getGateways`, `getHTTPRoutes`, `getSimple` for `GatewayClass`) and detailed output in `describe.ts`.
  - In `executeExec` (`commands.ts`), when `curl` does not match an `Ingress`, check `HTTPRoute` resources in the cluster: match `hostnames` (or listener `hostname`), verify `parentRefs` resolves to an existing `Gateway`, match longest `path.value` prefix, resolve `backendRefs[0]` `Service` + ready `Pod` (checking `NetworkPolicy`), and return `HTTP/1.1 200 OK` with route/gateway/service/pod details (or `502`/`503` when gateway or backend endpoints are missing).

## 2. Broken-Manifest Debugging Pattern
- Tasks such as `ckad-svc-targetport-fix`, `cka-storage-pv-selector`, `cka-gateway-path-split`, `cks-setup-ingress-netpol`, `cks-supply-image-policy`, and `ckad-netpol-egress-allow` seed a `broken.yaml` (or broken live object) with a real misconfiguration instead of a working `fix.yaml`.
- Learners fix them via `ManifestEditor` + `Apply` OR `kubectl patch` / `kubectl edit`.
- In `apps/web/src/lib/certification-task-solutions.test.ts`, add an explicit `debugTaskSolutions` map of realistic learner `kubectl patch` / `writeFile`+`apply` commands for tasks that have `broken.yaml` (never blindly applying `broken.yaml` as a passing fix—we also assert that applying `broken.yaml` untouched leaves checks failing!).

## 3. New Lesson & Domain Top-Up
- Add `packages/content/lessons/gateway-api-101.yaml` and `gateway-api-101.md` (`unit: networking`, `order: 4`, 150–250 words), add its quiz explanation in `quiz-explanations.ts`, and map it into `cka-networking` and `ckad-services` in `certification-roadmaps.ts`.
- Add 12 new tasks (5 CKA, 3 CKAD, 4 CKS) and map them in `additionalDomainTasks` in `certification-roadmaps.ts`.
- Update `docs/certification-objectives.md`, `apps/web/src/lib/tab-complete.ts`, and `apps/web/src/components/KubectlCheatsheet.tsx`.
