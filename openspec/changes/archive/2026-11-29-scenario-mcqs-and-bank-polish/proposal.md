# Proposal: Scenario MCQs and Knowledge Bank Polish

## Why

The KCNA and KCSA knowledge question banks have strong topic breadth, but two quality gaps remain:
1. A few near-duplicate concepts still exist across domains (for example, `kcsa-node-metadata` and `kcsa-metadata` both test blocking cloud instance metadata SSRF).
2. Most items are concise definition questions rather than short YAML-snippet or troubleshooting-scenario questions that mirror real KCNA/KCSA exam phrasing.

## What Changes

- Audit KCNA and KCSA question banks for remaining near-duplicate concepts (replacing `kcsa-metadata` or `kcsa-node-metadata` with a distinct security concept).
- Add scenario-based and short YAML-snippet MCQs across KCNA and KCSA domains (e.g., interpreting `NetworkPolicy`, `PodSecurity` labels, `Service` port/targetPort mismatches, `RBAC` Role rules, probe failures, and `securityContext` hardening).
- Add a Vitest guard verifying that knowledge question banks contain no duplicate normalized prompts and include scenario-based items across both knowledge tracks.

## Non-Goals

- Changing exam scoring weights, question counts per run (60), or pass thresholds.
- Adding new certification tracks beyond the existing 5 tracks.
