# Proposal: Gateway API Support, Broken-Manifest Debugging Labs, and Domain Top-Up

## Why

Kubelab covers all 5 CNCF Kubernetes certifications (KCNA, KCSA, CKA, CKAD, CKS), but three concrete gaps remain between its hands-on labs and current real-world exams:

1. **Gateway API**: The updated CKA blueprint tests Gateway API (`GatewayClass`, `Gateway`, `HTTPRoute`) alongside Ingress, which `@kubelab/sim` and `@kubelab/content` do not yet simulate or teach.
2. **Broken-manifest debugging realism**: Many hands-on lab tasks currently ship a ready-to-apply `fix.yaml` rather than seeding a broken manifest or broken live resource that the learner must diagnose and repair via `ManifestEditor`, `kubectl edit`, or `kubectl patch`.
3. **Thinnest certification domains**: `CKA Storage`, `CKAD Services & networking`, `CKS Cluster setup`, and `CKS Supply chain security` sit at the 5-task floor compared to 8–12 tasks in other domains.

## What Changes

1. **Gateway API in `@kubelab/sim`**:
   - Support `GatewayClass`, `Gateway`, and `HTTPRoute` resources across `apply`, `get`, `describe`, `delete`, `edit`, `patch`, and `kubectl exec <pod> -- curl http://<host><path>` routing (`HTTPRoute` → `Gateway` → `Service` → ready `Pod`, honoring `NetworkPolicy`).
   - Add CLI aliases (`gateway`, `gtw`, `httproute`, `gatewayclass`), Tab completion, and `KubectlCheatsheet` entries.
2. **New Gateway API teaching lesson (`@kubelab/content`)**:
   - Add `gateway-api-101` (`packages/content/lessons/gateway-api-101.yaml` + `.md`) in the `networking` unit and map it into CKA `cka-networking` and CKAD `ckad-services`.
3. **12 new hands-on CKA/CKAD/CKS tasks + broken-manifest debugging drills**:
   - **CKA (+5)**: `cka-gateway-route`, `cka-gateway-path-split`, `cka-storage-pvc-expand`, `cka-storage-pv-selector`, `cka-storage-wait-first-consumer` (raising `CKA Storage` 5→8 and adding Gateway API drills).
   - **CKAD (+3)**: `ckad-gateway-httproute`, `ckad-svc-targetport-fix`, `ckad-netpol-egress-allow` (raising `CKAD Services & networking` 5→8).
   - **CKS (+4)**: `cks-setup-gateway-tls`, `cks-setup-ingress-netpol`, `cks-supply-sbom-digest`, `cks-supply-image-policy` (raising `CKS Cluster setup` 5→7 and `CKS Supply chain security` 5→7).
   - **Broken-manifest debugging tasks**: 6 of the new/upgraded tasks seed a deliberately broken manifest (`broken.yaml`) or broken live resource with no pre-solved `fix.yaml`, requiring learners to diagnose and fix it via `ManifestEditor`, `kubectl edit`, or `kubectl patch`.

## Non-Goals

- Full Gateway API controller conformance (e.g., `ReferenceGrant`, header/query matching, traffic weights, or real TLS termination).
- Adding new non-Kubernetes CNCF certification tracks.

## Impact

- `packages/sim`: types, lexer aliases, `get`, `describe`, `apply`, `commands` (`curl` routing + `delete`/`edit`/`patch`), and Vitest tests.
- `packages/content`: `schema.ts`, `gateway-api-101`, `cka.ts`, `ckad.ts`, `cks.ts`, `certification-roadmaps.ts`, `quiz-explanations.ts`.
- `apps/web`: `tab-complete.ts`, `KubectlCheatsheet.tsx`, `certification-task-solutions.test.ts`, and `docs/certification-objectives.md`.
