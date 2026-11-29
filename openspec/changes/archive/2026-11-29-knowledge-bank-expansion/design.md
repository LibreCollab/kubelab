# Design: Knowledge Bank Expansion (100 → 150 per Track)

## Exact Domain Quotas (1.5× Official Weights)

Every domain weight in both KCNA and KCSA is an even integer, so `weight × 1.5` produces exact integer quotas with zero rounding drift:

- **KCNA (150 total)**:
  - `kcna-fundamentals` (44%): 44 → **66** (+22)
  - `kcna-orchestration` (28%): 28 → **42** (+14)
  - `kcna-delivery` (16%): 16 → **24** (+8)
  - `kcna-architecture` (12%): 12 → **18** (+6)
- **KCSA (150 total)**:
  - `kcsa-overview` (14%): 14 → **21** (+7)
  - `kcsa-cluster-components` (22%): 22 → **33** (+11)
  - `kcsa-security-fundamentals` (22%): 22 → **33** (+11)
  - `kcsa-threat-model` (16%): 16 → **24** (+8)
  - `kcsa-platform-security` (16%): 16 → **24** (+8)
  - `kcsa-compliance` (10%): 10 → **15** (+5)

## Quality Guardrails
- Keep per-track lazy chunk splitting (`exam-kcna`, `exam-kcsa`) intact so initial roadmap bundle size is unaffected.
- Enforce no verbatim answer leaks, 4 unique options per question, `explanation.length > 20`, valid `lessonId`, and `max - min <= 4` answer-index balance in `knowledge-questions.test.ts`.
