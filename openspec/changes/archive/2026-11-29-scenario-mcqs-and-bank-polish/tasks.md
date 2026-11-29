# Tasks: Scenario MCQs and Knowledge Bank Polish

- [x] 1. Audit `packages/content/src/knowledge-questions/kcna.ts` and `kcsa.ts` for near-duplicate concepts (starting with `kcsa-node-metadata` vs `kcsa-metadata`) and replace duplicates with distinct domain-aligned questions.
- [x] 2. Add at least 10 scenario-based / short YAML-snippet MCQs to KCNA and 10 to KCSA spanning all domains with valid `lessonId` and `unit` mappings.
- [x] 3. Add Vitest guards in `packages/content/src/knowledge-questions.test.ts` enforcing unique normalized prompts and scenario question coverage.
- [x] 4. Run `pnpm check` and `pnpm build` to verify content validation, exam selection, and bundle builds.
