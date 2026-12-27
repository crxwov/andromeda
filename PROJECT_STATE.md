# PROJECT_STATE — DEEP PROFILE

Обновлено: 2026-12-24 (**`deep-profile-2.0.0-rc1`**; миграции `phaseA_v5`, `universe_v1`, `core_v1`, `core_v2`, `ecosystem_v20`, `phase10_hardening`; **`93` таблицы**; **`33/33 PASS`**; `CARE_MINORS_ENABLED=false`)  
Рабочий каталог: `C:\Users\user\.gemini\antigravity\scratch\deep-profile`

- **Бэкапы**:
  - Source snapshot: [source-pre-phase12.tar.gz](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/server/backups/source-pre-phase12.tar.gz) (`379` файлов, SHA-256 `f78c891f0daa435eccf409d6cc10b094f86b010de609f39c3df4238fd4b94b81`).
  - SQLite backup: [deep-profile-pre-phase12.sqlite](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/server/backups/deep-profile-pre-phase12.sqlite) (`1118208` bytes, SHA-256 `abfe562251c7751d910a34be3cdb2bf19782f722bd5c8ab4d0d11bcaba07c35c`, `integrity_check = ok`, `foreign_key_check = 0`).
- **Сборка и проверки**: `tsc --noEmit` (`0`), `vite build` (`1.66s`), `npm audit` (`0` уязвимостей), `npm test` (`33/33 PASS`, `3994.90 ms`).
- **Блокеры production**: KMS/Vault, HTTPS/TLS/HSTS, SMTP, FCM/Web Push, off-host бэкапы, независимый аудит, пентест, сертификация `<18`.
- **Ключевые отчёты**: [docs/phase12/FINAL_REPORT.md](./docs/phase12/FINAL_REPORT.md) · [docs/phase11/FINAL_REPORT.md](./docs/phase11/FINAL_REPORT.md) · [TEST_REPORT.md](./TEST_REPORT.md).
