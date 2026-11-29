# Tasks: Gateway API Support, Broken-Manifest Debugging Labs, and Domain Top-Up

## 1. Gateway API in Simulator
- [x] Add `KubeGatewayClass`, `KubeGateway`, and `KubeHTTPRoute` types in `packages/sim/src/types.ts` and resource aliases in `packages/sim/src/kubectl/lexer.ts`.
- [x] Support `GatewayClass`, `Gateway`, and `HTTPRoute` in `engine.ts`, `apply.ts`, `get.ts`, `describe.ts`, `commands.ts` (`delete`, `edit`, `patch`), and `HTTPRoute` `curl` routing in `executeExec`.
- [x] Add Vitest coverage for Gateway API CRUD, `describe`, `curl` routing, and missing-gateway/unready-backend errors.

## 2. Gateway API Lesson & 12 New CKA/CKAD/CKS Tasks (including Broken-Manifest Debugging)
- [x] Add `GatewayClass`, `Gateway`, `HTTPRoute` to `scenarioObjectSchema` in `packages/content/src/schema.ts`.
- [x] Author `packages/content/lessons/gateway-api-101.yaml` + `.md` and quiz explanation in `quiz-explanations.ts`, and map it to `cka-networking` and `ckad-services`.
- [x] Add 5 CKA tasks, 3 CKAD tasks, and 4 CKS tasks (including 6 broken-manifest debugging tasks with `broken.yaml` and no pre-solved `fix.yaml`) in `cka.ts`, `ckad.ts`, `cks.ts`, and map them in `certification-roadmaps.ts`.
- [x] Update `apps/web/src/lib/certification-task-solutions.test.ts` to verify broken-manifest tasks fail if `broken.yaml` is applied untouched and pass when repaired.

## 3. UI, Cheatsheet, Tab Completion & Docs
- [x] Add Gateway API resources to `apps/web/src/lib/tab-complete.ts` and `apps/web/src/components/KubectlCheatsheet.tsx`.
- [x] Update `docs/certification-objectives.md` and `README.md` with updated lesson/task counts.
- [x] Run `pnpm check`, `pnpm build`, and `pnpm test:e2e`.
