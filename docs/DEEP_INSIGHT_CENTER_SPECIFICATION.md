# DEEP INSIGHT CENTER — Specification

## 1. Design Rule: Full Provenance, Zero Fake Scores
Every analytical metric (`InsightMetricMeta`) exposes an expandable `<details>` provenance block containing:
- `definition` (exact meaning)
- `source` (table/records used)
- `period` (time window)
- `limitations` (what it does NOT measure)
- `verificationMethod` (how the user can audit it directly)
- Explicit note that metrics are disputable by modifying/removing source entries.

No invented mental-health scores, happiness indices, partner ratings, or compatibility percentages exist anywhere in SOLO or DUO Insight Centers.

## 2. SOLO Insight Center (`GET /api/insights/solo`, 11 Sections)
1. `overview`
2. `emotionalDynamics` (SVG trend chart from real `state_checkins`)
3. `personalityEvolution` (9-layer counts and recent updates)
4. `patterns` (observational co-occurrences without causal claims)
5. `antinomies` (totals by 5 types + list)
6. `lifeTimeline`
7. `goalsAndChanges`
8. `resourcesAndRecovery`
9. `evidenceAndHypotheses` (`confirmed`, `reported`, `hypothesized`, `disputed`, pending proposals)
10. `universeActivity`
11. `historyOfChanges`

## 3. DUO Insight Center (`GET /api/insights/duo/:relId`, 12 Sections)
Requires verified relationship membership (`assertRelationshipMembership`). Respects active `DEEP SAFETY BOUNDARY` / separation restrictions and `disclosure_grants`. Never reads partner SOLO profiles or `privateDraftContext`.
1. `overview`
2. `emotionalCloseness`
3. `communication`
4. `trust`
5. `boundaries`
6. `reciprocity`
7. `care`
8. `conflictDynamics`
9. `agreements`
10. `sharedFuture` (unlocked only when both participants have active `shared_future` disclosure grant)
11. `timeline`
12. `development`
