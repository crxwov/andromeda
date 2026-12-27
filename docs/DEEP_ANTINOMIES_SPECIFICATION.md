# DEEP ANTINOMIES — Specification

## 1. Core Principle
Internal contradictions are treated as natural tensions to explore, never as pathology or inconsistency flaws.

## 2. Five Antinomy Types
1. `internal` — conflicting inner motives or feelings.
2. `behavioral` — gap between intention and habitual action.
3. `contextual` — differing ways of responding across environments (work, close relationships, solitude, stress).
4. `temporal` — tension between past self-experience, current state, and desired trajectory.
5. `value` — competing personally important values.

## 3. Data Model & Canvas Representation
Creating an antinomy (`POST /api/universe/antinomies`) links or creates two pole nodes (`pole_a_node_id`, `pole_b_node_id`) inside `deep_personality_dynamics` / `inner_conflicts`, creates an `antinomy_pair` edge rendered as a dashed arc on `UniverseCanvas.tsx`, and stores encrypted metadata:
- `summary`, `contexts[]`
- `evidence[]`, `counterevidence[]`, `alternativeExplanations[]`
- `timeline[]` (state evolution history)
- `verificationStatus`, `confidence`, `validUntil`

## 4. UI (`src/components/AntinomiesView.tsx`)
Provides Explorer cards, presets for quick reflection, opposing-pole arc visualization, evidence/counterevidence fields, context tags, status transitions (`exploring | oscillating | balanced | resolved`), timeline log, soft archive, and jump-to-Universe focus.
