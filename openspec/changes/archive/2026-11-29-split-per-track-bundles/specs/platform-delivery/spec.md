# platform-delivery Delta Specification

## ADDED Requirements

### Requirement: Per-track exam bundle splitting
Certification knowledge banks (`kcna`, `kcsa`) and hands-on task pools (`cka`, `ckad`, `cks`) SHALL be split into separate per-track async chunks loaded on demand by exam and practice routes rather than bundled into the initial roadmap entry chunk.

#### Scenario: Production build emits separate track chunks
- **WHEN** `pnpm build` completes
- **THEN** the build emits distinct per-track chunks for knowledge banks and hands-on task pools, and the initial entry chunk does not embed the hands-on task pools

#### Scenario: Opening an exam route loads its track on demand
- **WHEN** a learner navigates to `/exam/$trackId`, `/lab-exam/$trackId`, or `/practice`
- **THEN** the route loads the required track bank asynchronously and renders the exam or review queue identically to synchronous loading
