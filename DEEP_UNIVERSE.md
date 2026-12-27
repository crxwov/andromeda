# DEEP_UNIVERSE — Концепция и реализация (`deep-profile-2.0.0-rc1`)

## 1. Визуальный синтез пяти ориентиров
`STELLARIUM (40%) + GAIA SKY (25%) + OBSIDIAN (15%) + LARP (10%) + ASTROCORTEX (10%)`:
- **Stellarium**: небесная сфера Млечного Пути с пылевыми разломами (`SKY_DOME_FRAG`), истинная чёрнотельная цветовая температура звёзд (`kelvinToLinearRgb`), сдержанное свечение.
- **Gaia Sky**: непрерывная 3D-навигация, плавный перелёт камеры по масштабам (`UNIVERSE -> GALAXY -> SYSTEM -> CONSTELLATION -> STAR`), динамические плоскости `near/far`.
- **Obsidian**: единые узлы без дубликатов, вложенные ветви/папки, multi-context связи, локальный и глобальный граф.
- **LARP**: сдержанная тёмная материальная эстетика Graphite-First, выразительная типографика, сворачиваемые панели без захламления пространства.
- **Astrocortex**: полноценный движок графа знаний ([ASTROCORTEX_GRAPH_ENGINE.md](./ASTROCORTEX_GRAPH_ENGINE.md)) — BFS-окрестность на 1–3 шага, избранное, история посещений, 10 семантических типов связей и 6 эпистемических статусов.

## 2. Режимы внутри `DEEP SOLO` (`/?tab=universe`)
В [UniverseView.tsx](./src/components/UniverseView.tsx) доступны три согласованных движка над **одними и теми же реальными данными** SQLite:
1. **3D Космос (WebGL2)** — лениво загружаемый [Universe3DCanvas.tsx](./src/components/Universe3DCanvas.tsx) (`10.84 kB` / `4.45 kB` gzip + общий `shaders` чанк): `Three.js`, GLSL-шейдеры, `ACESFilmicToneMapping`, HDR `HalfFloatType` (при поддержке `EXT_color_buffer_float`), выбор узлов, перелёт по двойному клику, восстановление `webglcontextlost`/`webglcontextrestored`, автоматический fallback на 2D при отсутствии WebGL.
2. **2D Карта (Canvas 2D)** — [UniverseCanvas.tsx](./src/components/UniverseCanvas.tsx): viewport culling, LOD, pinch-zoom, minimap, drag-to-move с сохранением координат.
3. **Список (Accessible DOM List Mode)** — клавиатура и экранные дикторы.

Встроенные режимы: `Пространство`, `Созвездия (9 слоёв)`, `Антиномии (5 типов)`, `Предложения AI`, плюс `Граф 2 шага` (Astrocortex BFS).

## 3. Отдельный 3D-стенд (`stellar-proto.html`)
Чистый астрономический эталон (`http://127.0.0.1:3005/stellar-proto.html`) с 106k звёзд в спиральной галактике и крупным планом фотосферы (G2V) сохранён отдельно как визуальный ориентир.
