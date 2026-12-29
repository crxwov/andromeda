# DEEP PERSONALITY CONSTELLATIONS — Specification

## 1. Philosophy
Personality is modeled as layered, dynamic, context-sensitive constellations — never as fixed typologies, diagnoses, scores, or static labels.

## 2. Nine Layers (`PERSONALITY_LAYERS_9`)
1. `core_identity` — Ядро идентичности
2. `contextual_self` — Контекстное Я
3. `emotional_states` — Эмоциональные состояния
4. `hidden_public_self` — Скрытое и проявленное Я
5. `inner_conflicts` — Внутренние конфликты
6. `compensation_patterns` — Стратегии компенсации
7. `growth_potential` — Рост и потенциал
8. `stuckness_repetition` — Повторения и застревания
9. `personal_trajectory` — Личная траектория

## 3. Eight Analytical Mechanisms (`GET /api/universe/personality`)
- `PERSONALITY MIRROR`
- `BLIND SPOTS` (hypothesis status only)
- `UNRECOGNIZED PATTERNS`
- `SELF VS PERCEPTION`
- `PERSONALITY EVOLUTION`
- `CONTEXT SWITCHING`
- `INNER DIALOGUE`
- `POTENTIAL PATHS`

## 4. UI Implementation (`src/components/PersonalityConstellationsView.tsx`)
Displays all 9 layers with linked node counts, confirmed counts, direct jump-to-Universe focus action, and quick creation of a new star assigned to the selected layer. Explicitly excludes numeric personality ratings or archetype percentages.
