# Design: Scenario MCQs and Knowledge Bank Polish

## Content & Schema Alignment

- All new and updated questions live in `packages/content/src/knowledge-questions/kcna.ts` and `packages/content/src/knowledge-questions/kcsa.ts` using the existing `q(...)` builder and `KnowledgeQuestion` schema — no schema breaking changes required.
- Multi-line YAML/troubleshooting snippets use clean inline formatting inside `prompt` (rendered cleanly in `exam.$trackId.tsx` and `practice.tsx`).
- Every new question maps to an existing domain ID, valid `unit` aligned with `certification-roadmaps.ts`, and an existing `lessonId`.

## Verification Strategy

- Extend `packages/content/src/knowledge-questions.test.ts` to assert:
  - Zero duplicate normalized prompts across each track.
  - Every track's question bank includes scenario/YAML-interpretation items.
  - All existing invariants (unique IDs, valid domain/unit/lesson references, 4 distinct choices, valid `answer` index) remain green.
