# Kubelab

A gamified Kubernetes learning platform: a Duolingo-style roadmap, longer
interactive lessons, a simulated cluster console, and under-the-hood animations
that take a learner from zero to certification-ready.

> Status: pre-alpha scaffold. The simulation engine, curriculum, and Go API are
> being built. See [`docs/architecture.md`](docs/architecture.md) for the plan,
> [`docs/architecture-audit.md`](docs/architecture-audit.md) for scope
> decisions, [`docs/scaffolding-audit.md`](docs/scaffolding-audit.md) for the
> scaffold review, [`docs/code-review.md`](docs/code-review.md) for the
> design/Go review, and [`docs/deployment.md`](docs/deployment.md) for hosting.

## Stack

- **Web**: Vite + React 19 + TanStack Router, strict TypeScript, CSS Modules +
  Sass design tokens, xterm.js terminal.
- **Simulation**: pure TypeScript engine (`@kubelab/sim`) with a virtual clock,
  object store, and kubectl parser subset.
- **Content**: YAML lesson specs + Markdown theory (`@kubelab/content`),
  validated with Zod.
- **API**: Go 1.27, stdlib HTTP, SPA embedded in the binary, Postgres.
- **Edge**: Envoy. **Hosting**: self-hosted Hetzner Cloud (see docs).

## Repo layout

```
apps/web            React SPA (lessons, terminal, roadmap)
apps/api            Go API + embedded SPA
packages/sim        simulation engine + kubectl parser
packages/content    lessons, schemas, validation
packages/ui         design system (CSS Modules + tokens)
e2e                 Playwright end-to-end tests
deploy/envoy        edge proxy config
deploy/compose      local/prod compose stack
docs                architecture, audits, ADRs
```

## Prerequisites

- [mise](https://mise.jdx.dev/) - installs Node 24, Go 1.27, and pnpm 11 from
  [`mise.toml`](mise.toml)
- Docker (optional, for the full stack)

Without mise: Node.js 24+, pnpm 11+, Go 1.27+; run the same underlying
`pnpm`/`go` commands listed below.

## Quickstart

```bash
mise install
mise run install
mise run dev        # web at http://localhost:5173
mise run api-dev    # Go API at http://localhost:8080 (separate terminal)
```

The web dev server proxies `/api` to the Go API. Interactive lessons show the
simulated terminal; theory and certification lessons hide it and show quiz /
checkpoint feedback inline. The app works fully client-side.

### Full stack

```bash
mise run up
# http://localhost:8080 (set ENVOY_PORT if 8080 is taken)
# creates .env from .env.example on first run
```

## Deployment

Public preview: **https://kubelab.librecollab.org** (static SPA on GitHub Pages,
deployed from `main`). Custom-domain and DNS steps are in
[`docs/deployment.md`](docs/deployment.md). This preview has no backend; auth,
progress sync, and Postgres arrive with the self-hosted Hetzner stack.

Behavior changes are planned with [OpenSpec](https://openspec.dev). Read
[`AGENTS.md`](AGENTS.md) for the propose → review → apply → archive workflow.
Certification coverage is tracked in
[`docs/certification-objectives.md`](docs/certification-objectives.md), and the
[`real-cluster bridge`](docs/real-cluster-practice.md) covers moving from the
simulator to kind or k3d.

## Scripts

| Command | Description |
|---|---|
| `mise run dev` | Vite dev server |
| `mise run build` | Build the web app |
| `mise run lint` | Biome + Stylelint |
| `mise run typecheck` | Type-check every workspace package |
| `mise run test` | Vitest (sim, content, lesson checks) |
| `mise run e2e` | Playwright E2E (install browsers once with `mise run e2e-install`) |
| `mise run api-dev` | Run the Go API |
| `mise run api-test` | Go tests |
| `mise run check` | lint + typecheck + tests + Go tests + spec validation |
| `mise run spec-list` | list OpenSpec changes and specs |
| `mise run spec-validate` | validate OpenSpec changes and specs |
| `pnpm audit:lighthouse` | run Lighthouse CI performance/accessibility budgets |
| `mise run up` | Full Compose stack |

## Current scaffold

- 60 lessons in total: 55 teaching lessons across 12 core units plus 5 certification readiness checks. Teaching lessons run 150-250 words each:
  interactive terminal lessons through Pods, Deployments, Services, DNS, Ingress,
  Gateway API, ConfigMaps, Secrets, Storage, Scheduling, Networking, RBAC,
  Observability, Helm, Kustomize, GitOps, and operators.
- Simulated `kubectl` across core, storage, networking, Gateway API (`GatewayClass`,
  `Gateway`, `HTTPRoute`), RBAC, events, and custom
  resources, including `apply -f/-k`, comma-separated files, directory apply,
  `get -o yaml`, `top`, HPA CPU/memory metrics with tolerance, readiness/liveness
  probes with restarts and CrashLoopBackOff, NetworkPolicy peers/ports/egress,
  headless and NodePort Services, storage reclaim/WaitForFirstConsumer,
  cluster-scoped RBAC, affinity and topology spread, ResourceQuota,
  LimitRange, PDB status, DaemonSets, StatefulSets, Jobs, CronJobs, init
  containers, streaming `logs -f`, TLS Ingress, ServiceAccount tokens, Pod
  Security, startup/gRPC probes, external HPA metrics, Kustomize patches, Helm
  install/rollback, Argo drift/sync, and operator child reconciliation
  rendering, `exec`, `logs`, `auth can-i`, and virtual-clock reconciliation.
- Real-format certification modes: KCNA/KCSA draw 60-question, 90-minute exams
  from 150-question domain-weighted banks with balanced answer positions and
  per-attempt rotation;
  CKA/CKAD/CKS use 15-task, 120-minute hands-on exams from 36–44-task pools with
  broken-manifest debugging labs, capstone incidents, randomized selection,
  scoring, weak-domain review, history, and spaced repetition.
- Per-certification roadmaps map official domains to lessons and labs, with
  weighted readiness, weak areas, next actions, and local readiness trends.
- Live cluster map beside the terminal: Nodes → Deployments → ReplicaSets →
  Pods, Service endpoint selection, Ingress → Service routing, and ConfigMap /
  Secret wiring.
- Readline-style terminal editing: paste, insert at cursor, backspace/delete,
  Home/End, arrow keys, Ctrl/Alt word navigation, Ctrl+A/E/U/K/W, ↑/↓ history,
  and `Tab` autocompletion for `kubectl` verbs, resources, live object names,
  and `-f` manifest files.
- Inline YAML manifest editor in interactive lessons, hands-on lab exams, and
  the unguided `/sandbox` playground (with preset cluster templates: empty,
  multi-tier web app, broken Service/DNS, and CrashLoopBackOff).
- Checkpoints stay pending on wrong values (name, labels, image, phase). Guided
  lessons also reject a `kubectl run` that does not match the required pod
  name/namespace/labels/image, or a workload command aimed at the wrong target,
  **before** mutating the cluster, and require the verification command
  (e.g. `kubectl get pods`) before completion.
- The terminal stays sticky beside the theory on desktop while the lesson scrolls,
  with a live next-check / remaining-count strip and quiz cards.
- Local progress in IndexedDB (Dexie): completion, XP, streaks, saved quiz
  answers, linear unlock rules, continue/next navigation, versioned JSON
  export/import backup, and reset.
- Terminal UI, dynamic roadmap with per-lesson completion/current/locked states,
  every unit and certification track, and quiz cards for knowledge checks.
- Playwright E2E covering landing, quizzes, terminal checkpoints, workloads,
  storage/networking/security/observability lessons, mock exams, the live
  cluster map, sticky terminal, editing/history, and the API proxy.
- Go API with `/api/healthz`, SPA embedding, graceful shutdown.
- Envoy + Compose config and a CI workflow.

## License

Apache-2.0. See [`LICENSE`](LICENSE).
