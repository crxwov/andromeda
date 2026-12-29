# ASTROCORTEX_GRAPH_ENGINE — DEEP PROFILE (`deep-profile-2.0.0-rc1`)

## 1. Назначение
`ASTROCORTEX GRAPH ENGINE` — модульный движок графа знаний («Second Brain»), связывающий реальные данные `DEEP SOLO` (`universe_nodes`, `universe_edges`, `universe_antinomies`, `v1_hypotheses`) без дублирования объектов и без ложного приравнивания корреляции к причинности.

## 2. Реализация
- **Backend**: [server/modules/astrocortex.ts](./server/modules/astrocortex.ts) (`/v1/graph/*`), защищён `resolveProfile` + `requirePersonalGraph` (`403 CARE_MODE_ISOLATED` на CARE, `404` на чужой узел).
- **Миграция**: [server/migrations/coreV2.ts](./server/migrations/coreV2.ts) (`astrocortex_node_meta`, `astrocortex_edge_meta`).
- **Client Engine**: [src/utils/astrocortexEngine.ts](./src/utils/astrocortexEngine.ts) (`buildAstrocortexIndex`, `extractLocalNeighborhood`, `querySpatialViewport`).
- **UI**: интегрирован в [src/components/UniverseView.tsx](./src/components/UniverseView.tsx) (кнопка `Граф 2 шага`, избранное в инспекторе, учёт посещений, фильтрация 2D и 3D представлений).

## 3. Типы узлов (15) и семантические связи (10)
- **Узлы**: `Identity`, `Emotion`, `Experience`, `Memory`, `Event`, `Value`, `Behavior`, `Goal`, `Hypothesis`, `Observation`, `Antinomy`, `Relationship`, `Development`, `Resource`, `Personal Note` (плюс структурные `galaxy`, `system`, `constellation`, `branch`, `folder`, `subfolder`).
- **Семантические типы связей (`SEMANTIC_EDGE_KINDS`)**: `related_to`, `emerged_after`, `co_occurs_with`, `influences`, `contradicts`, `supports`, `belongs_to`, `part_of`, `evolves_from`, `associated_with`.
- **6 эпистемических статусов (`SEMANTIC_EDGE_STATUSES`)**: `USER_CONFIRMED`, `OBSERVED`, `HYPOTHETICAL`, `REJECTED`, `EXPIRED`, `NEEDS_REVIEW`. Поле `causalClaimAutoApproved` всегда `false`.

## 4. API (`/v1/graph/*`)
- `GET /v1/graph/meta`: избранное, последние посещения (top 15), семантические метаданные рёбер, словари типов и статусов.
- `POST /v1/graph/nodes/:id/favorite`: переключение избранного.
- `POST /v1/graph/nodes/:id/visit`: инкремент счётчика и метки времени посещения.
- `PUT /v1/graph/edges/:id/semantic`: сохранение типа, статуса и шифрованной заметки обоснования связи.
- `GET /v1/graph/neighborhood/:nodeId?depth=1..3`: BFS-подграф локальной окрестности без дубликатов узлов и с явным предупреждением `nonCausalNotice`.

## 5. Индексация и реальные замеры производительности (`tests/v45_mission.test.mjs`)
- Adjacency index `O(V + E)` + пространственная хеш-сетка (`cellSize = 180`).
- **`1 000` узлов / `1 500` рёбер**: `index = 1.8 ms`, `viewport cull = 0.1 ms`, `BFS depth=2 = 0.1 ms`.
- **`5 000` узлов / `7 500` рёбер**: `index = 20.6 ms`, `viewport cull = 0.1 ms`, `BFS depth=2 = 0.1 ms`.
- **`10 000` узлов / `15 000` рёбер**: `index = 23.6 ms`, `viewport cull = 0.1 ms`, `BFS depth=2 = 0.1 ms`.
- **`50 000` узлов / `50 000` рёбер**: `index = 66.9 ms`, `viewport cull = 0.2 ms`, `BFS depth=2 = 0.1 ms`.
