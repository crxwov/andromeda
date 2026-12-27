# AI_ARCHITECTURE — DEEP AI CORE (`deep-profile-2.0.0-rc1`)

## 1. Канонический оркестратор (`server/aiOrchestrator.ts`)
Единый вход: `POST /v1/ai/assist` (`schema_version: "1.0"`).

### Канонические 7 задач (без дублирующего `classify_star`)
`suggest_star` · `reflect` · `clarify` · `compose` · `soften` · `questions` · `reply`.

### Строгий контракт входа и ограничения
- `selected_content`: максимум **10** фрагментов, суммарно максимум **12 000** символов (превышение -> `422`, автоматическая тихая обрезка **запрещена**).
- Исключение медиа: `photo`, `image`, `video`, `audio`, `voice`, `thumbnail`, `media`, `file`, `attachment` отклоняются с **`422 MEDIA_EXCLUDED_FROM_AI`**.
- Изоляция `owner`: `owner: "partner"` допустим **только** при `mode: "duo_shared"` и подтверждённом членстве в активной `pair_id` (`403`/`404` иначе).
- Согласие: `consent.remote === true`, точное совпадение `consent.request_id === request_id`, `consent.purpose === task`, точное совпадение `consent.content_ids`, действующий `expiry` и серверное разрешение `ai_dialogue` + неизменный `consentEpoch` до и после вызова провайдера.
- Таймаут: `30 000` мс; при отсутствии ключа честный **`401 AI_NOT_CONFIGURED`**.

### Проверка результата и безопасность
- `<UNTRUSTED_DATA>` санитизация входного пользовательского текста против prompt injection.
- Валидация выходной схемы (`status`: `draft | needs_details | refusal`, `reflection`, `questions`, `draft_text`, `suggestion`, `uncertainties`, `safety_flags`).
- `auto_executed: false` и `needs_user_confirmation: true` — модель **никогда** не отправляет сообщения, не меняет права и не подтверждает гипотезы автоматически.
- В `audit_logs` записываются только технические метаданные (`request_id`, `task`, `mode`, `fragments`, `status`) без содержимого переписки.

## 2. Паспорт гипотезы (`v1_hypotheses`) и эпистемика графа
7 канонических статусов гипотез: `proposed`, `awaiting_review`, `accepted_interpretation`, `rejected`, `needs_more_evidence`, `expired`, `superseded`. Поле `is_verified_fact` всегда `false`.
В `ASTROCORTEX` (`/v1/graph/*`) связи имеют 6 статусов (`USER_CONFIRMED`, `OBSERVED`, `HYPOTHETICAL`, `REJECTED`, `EXPIRED`, `NEEDS_REVIEW`), `causalClaimAutoApproved: false` и обязательное предупреждение `nonCausalNotice`.

## 3. Интеграция в UI
`DuoV1WorkspacePanel.tsx` подключает `POST /v1/ai/assist` (`task: "soften"`) с явным одноразовым согласием пользователя (запись в `v1_consent_grants` перед отправкой черновика). При отсутствии API-ключа сервер честно возвращает `401 AI_NOT_CONFIGURED`.
