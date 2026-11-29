# certification Specification Delta

## ADDED Requirements

### Requirement: Distinct, scenario-rich knowledge question banks
The KCNA and KCSA knowledge banks SHALL avoid duplicate or near-duplicate concept prompts within a track and SHALL include scenario-based and short YAML-interpretation questions alongside conceptual items.

#### Scenario: Knowledge question bank validation rejects duplicate prompts
- **WHEN** the content test suite validates the KCNA and KCSA question banks
- **THEN** every question has a unique normalized prompt, valid domain and lesson references, and each knowledge track includes scenario/YAML-interpretation questions
