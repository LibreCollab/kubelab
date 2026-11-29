# Proposal

## Why

The production web build currently bundles all 102 hands-on certification lab tasks (~4,600 lines) and all 200 knowledge questions (~2,500 lines) into eager chunks (`index-*.js` at ~490 kB and `knowledge-*.js` at ~67 kB) because `apps/web` routes import the monolithic `@kubelab/content` barrel. Now that Change #1 split certification tasks and knowledge banks into per-track modules, we can expose lightweight curriculum/exam subpaths and dynamic per-track loaders so learners only download the certification track they actually open.

## What Changes

- Expose dedicated subpath entry points from `packages/content/package.json`:
  - `@kubelab/content/curriculum` — lessons, units, curriculum ordering, certification track definitions, and certification roadmaps without importing hands-on task pools or knowledge question banks.
  - `@kubelab/content/exams` — lightweight exam metadata + async per-track loaders (`loadCertificationExam(trackId)`, `loadKnowledgeQuestionsById()`) using dynamic `import()` over `certification-tasks/{cka,ckad,cks}` and `knowledge-questions/{kcna,kcsa}`.
  - Keep `@kubelab/content` (`.`) 100% backward-compatible for existing tests and synchronous consumers.
- Update `apps/web` routes (`index.tsx`, `lesson.$lessonId.tsx`, `certification.$trackId.tsx`, `exam.$trackId.tsx`, `lab-exam.$trackId.tsx`, `practice.tsx`) and `apps/web/vite.config.ts` so the initial roadmap entry chunk no longer pulls in exam task pools or knowledge banks, and each exam track loads its own async chunk on demand.

### Intended User-Visible Outcome

Faster initial load on the roadmap and lessons (smaller `index-*.js` entry bundle) with identical exam, lab, and practice behavior.

### Non-Goals

- Changing exam scoring, domain quotas, question rotation, or task pool contents.
- Lazy-loading individual lesson YAML/Markdown files from an external server (lesson specs remain bundled statically for instant offline navigation).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-delivery`: Split certification knowledge banks and hands-on task pools into per-track async chunks loaded on demand rather than bundled into the initial roadmap entry chunk.

## Impact

- `packages/content`: Adds `src/curriculum-index.ts`, `src/exam-loaders.ts`, and subpath exports in `package.json`.
- `apps/web`: Updates imports in routes + `vite.config.ts` `manualChunks`; adds unit tests for async loaders and verifies production chunk output and E2E flows.
