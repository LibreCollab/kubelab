# Proposal: Expand KCNA and KCSA Knowledge Question Banks to 150 Questions Each

## Why

KCNA and KCSA mock exams draw 60 questions per attempt from 100-question banks (1.67× exam length). Learners taking 3–4 full practice exams encounter frequent repeats, and the compliance, threat-model, ecosystem, and cloud-native delivery domains can benefit from more scenario- and YAML-based questions.

## What Changes

1. **Expand KCNA bank from 100 → 150 questions (`packages/content/src/knowledge-questions/kcna.ts`)**:
   - Add 50 new non-duplicate, scenario/YAML/conceptual MCQs distributed in exact official CNCF proportions (`44%` = +22, `28%` = +14, `16%` = +8, `12%` = +6 → `66 / 42 / 24 / 18 = 150`).
   - Maintain balanced answer positions (~37–38 per option A/B/C/D) and detailed explanations linked to valid lessons.
2. **Expand KCSA bank from 100 → 150 questions (`packages/content/src/knowledge-questions/kcsa.ts`)**:
   - Add 50 new non-duplicate MCQs distributed in exact official CNCF proportions (`14%` = +7, `22%` = +11, `22%` = +11, `16%` = +8, `16%` = +8, `10%` = +5 → `21 / 33 / 33 / 24 / 24 / 15 = 150`).
   - Emphasize threat modeling, compliance frameworks, supply-chain security, and YAML/audit scenarios.
3. **Update bank tests and docs**:
   - Update `packages/content/src/knowledge-questions.test.ts` to assert 150 unique questions per bank, proportional domain quotas (`1.5 × weight`), balanced answer indices, and >= 25 scenario/YAML questions per bank.
   - Update `docs/certification-objectives.md` and `README.md`.

## Non-Goals

- Changing the 60-question, 90-minute exam length or 70% passing score.
- Adding new knowledge certification tracks.

## Impact

- `packages/content/src/knowledge-questions/kcna.ts`
- `packages/content/src/knowledge-questions/kcsa.ts`
- `packages/content/src/knowledge-questions.test.ts`
- `docs/certification-objectives.md`, `README.md`
