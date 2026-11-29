# Tasks: Knowledge Bank Expansion (100 → 150 per Track)

- [x] Add 50 new scenario/YAML/conceptual KCNA questions in `packages/content/src/knowledge-questions/kcna.ts` matching exact `1.5 × weight` domain quotas (`66 / 42 / 24 / 18`) and balanced answer indices.
- [x] Add 50 new scenario/YAML/compliance/threat-model KCSA questions in `packages/content/src/knowledge-questions/kcsa.ts` matching exact `1.5 × weight` domain quotas (`21 / 33 / 33 / 24 / 24 / 15`) and balanced answer indices.
- [x] Update `packages/content/src/knowledge-questions.test.ts` to enforce 150 questions per bank, `domain.weight * 1.5` quotas, and >= 25 scenario/YAML questions per bank.
- [x] Update `docs/certification-objectives.md` and `README.md` to reflect 150-question banks.
- [x] Run `pnpm check`, `pnpm build`, and `pnpm test:e2e`.
