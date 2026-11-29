# Design

## Context

See `proposal.md` for motivation and baseline bundle sizes (`index-*.js` ~490 kB, `knowledge-*.js` ~67 kB). Change #1 already decomposed `packages/content/src/certification-tasks/{cka,ckad,cks,kcna,kcsa}.ts` and `packages/content/src/knowledge-questions/{kcna,kcsa}.ts` into isolated per-track files.

## Goals / Non-Goals

**Goals:**
- Remove the 102 hands-on lab tasks and 200 knowledge questions from the initial `/` roadmap entry bundle.
- Emit separate async Vite chunks per track (`exam-kcna`, `exam-kcsa`, `tasks-cka`, `tasks-ckad`, `tasks-cks`).
- Keep `@kubelab/content` root exports 100% backward-compatible so existing Vitest tests and scripts continue working unchanged.

**Non-Goals:**
- Changing TanStack Router route structure or introducing server-side rendering.

## Decisions

### 1. Subpath exports on `@kubelab/content`
- **Decision:** Extract the lesson/unit/track/roadmap module into `packages/content/src/lessons-index.ts` (exported as `@kubelab/content/curriculum`) and create `packages/content/src/exam-loaders.ts` (exported as `@kubelab/content/exams`) with:
  - `loadCertificationExam(trackId: string): Promise<CertificationExam | undefined>` — dynamically imports only the requested track's `knowledge-questions/{kcna,kcsa}` or `certification-tasks/{cka,ckad,cks}` module.
  - `loadExamQuestionsById(): Promise<Map<string, ExamQuestion>>` — dynamically loads knowledge banks for `/practice` review cards.
  - `examQuestionsForRunAsync(exam, runKey)` / `examQuestionsForRun` sharing the exact same deterministic FNV-1a + domain-quota selection logic extracted into `packages/content/src/exam-selection.ts`.
- **Rationale:** Cleanly separates lightweight curriculum data from heavy exam banks without breaking any existing `@kubelab/content` consumer.

### 2. Async loading states in `exam.$trackId.tsx`, `lab-exam.$trackId.tsx`, and `practice.tsx`
- **Decision:** Load the track exam via `useEffect` + `loadCertificationExam(trackId)` with a brief accessible loading state (and safe cancellation on route change), and keep `/`, `/lesson/$lessonId`, and `/certification/$trackId` importing only `@kubelab/content/curriculum`.
- **Rationale:** Zero behavioral change once loaded, clean TypeScript types, and zero exam payload downloaded on `/` or `/lesson/$lessonId`.

### 3. Explicit Vite chunk naming in `apps/web/vite.config.ts`
- **Decision:** Update `manualChunks(id)` to group `knowledge-questions/kcna` → `exam-kcna`, `knowledge-questions/kcsa` → `exam-kcsa`, `certification-tasks/cka` → `tasks-cka`, `certification-tasks/ckad` → `tasks-ckad`, `certification-tasks/cks` → `tasks-cks`.
- **Rationale:** Predictable, auditable chunk filenames in `dist/assets/`.

## Risks / Trade-offs

- **Route tests or E2E clicking before async exam resolves** → Loading state renders cleanly and resolves in <10ms from local static chunk; Playwright `expect(...).toBeVisible()` auto-waits cleanly.
- **Divergence between synchronous `getCertificationExam` and async `loadCertificationExam`** → Share the exact same `buildExamFromSeeds` / `selectKnowledgeQuestions` helper in `exam-selection.ts` and assert parity in a Vitest unit test.
