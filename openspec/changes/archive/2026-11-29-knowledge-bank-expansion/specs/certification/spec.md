# certification Delta Specification

## MODIFIED Requirements

### Requirement: Larger rotating question bank
Knowledge exams SHALL draw 60 questions from a 150-question pool distributed in exact proportion to the official CNCF domain weights (`1.5 × weight`), with balanced answer positions, detailed explanations, at least 25 scenario or YAML/kubectl questions per bank, and per-attempt rotation.

#### Scenario: Different attempts see different questions
- **WHEN** a learner retakes KCNA or KCSA
- **THEN** the selected question set can differ while domain counts remain weighted

#### Scenario: Each knowledge bank contains 150 unique proportional questions
- **WHEN** `packages/content/src/knowledge-questions.test.ts` validates the KCNA and KCSA banks
- **THEN** each bank has 150 unique IDs and normalized prompts, exact `1.5 × domain.weight` counts per domain, balanced answer indices (max-min <= 4), and >= 25 scenario/YAML/kubectl questions
