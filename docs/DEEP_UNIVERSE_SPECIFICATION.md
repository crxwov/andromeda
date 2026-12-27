# DEEP UNIVERSE — Functional Specification

## 1. Purpose
DEEP UNIVERSE is the central interactive spatial map inside `DEEP SOLO` where users explore, connect, question, and evolve their internal experience across domains, time, and personality layers — without clinical diagnosis, ratings, or fixed personality labels.

## 2. Structural Hierarchy
- **6 Galaxies** (macro regions): `gal_identity`, `gal_psyche`, `gal_time`, `gal_direction`, `gal_world`, `gal_dynamics`.
- **18 Domain Star Systems** (`SOLO_DOMAINS_18` in `shared/types.ts`): `deep_identity`, `deep_self`, `deep_values`, `deep_mind`, `deep_emotions`, `deep_behavior`, `deep_history`, `deep_experiences`, `deep_transitions`, `deep_future`, `deep_motivation`, `deep_goals`, `deep_relation_to_world`, `deep_stress_coping`, `deep_wellbeing`, `deep_interests`, `deep_skills_potential`, `deep_personality_dynamics`.
- **9 Personality Constellations** (`PERSONALITY_LAYERS_9`).
- **15 Star Types** (`UNIVERSE_STAR_TYPES_15`), plus `branch`, `folder`, `subfolder`, `object`, `event`, and `experience` nodes.
- **Private Folders**: `isPrivateFolder=true`, `privacyScope='private'`.
- **Multi-Context Edges**: One node can participate in unlimited typed edges (`supports`, `triggers`, `antinomy_pair`, `resonates`, `part_of`, etc.) without duplicating node records.

## 3. Core User Workflows
- **Bootstrap**: Idempotent `GET /api/universe/bootstrap` seeds 6 galaxies, 18 domain systems, and 9 constellations on first access.
- **Manual CRUD**: Create, edit, reposition (`posX`, `posY`), tag, assign verification status (`reported | confirmed | hypothesized | inferred | disputed`), soft-delete (`archived=1`), restore, hard-delete (`?hard=true`), and merge two nodes (re-linking edges and child `parent_id`, preserving history).
- **Existing Data Sync**: `POST /api/universe/sync-existing` idempotently mirrors `goals`, `fears`, `mind_nodes`, `memory_capsules`, and up to 3 `reports` via `(source_kind, source_ref_id)` deduplication.
- **Dialogue-to-Star**: `AssistantView` includes a `"В звезду"` action saving messages directly to `deep_mind` (`sourceKind: 'dialogue'`).
- **AI Proposals**: Opt-in generation via `POST /api/universe/proposals/generate` requires `ai_dialogue` consent and a real server AI key (`401 AI_NOT_CONFIGURED` otherwise). Every proposal carries a Hypothesis Passport (`supportingEvidence`, `counterevidence`, `alternativeExplanations`, `confidence`, `validUntil`) and requires explicit `accept | reject | dispute`.

## 4. Non-Goals
- No personality typing scores, MBTI/archetype badges, compatibility percentages, or automated psychiatric labeling.
- No automatic sharing of SOLO Universe nodes into DUO or CARE spaces.
