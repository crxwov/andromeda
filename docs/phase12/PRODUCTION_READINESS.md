# Phase 12 — Production Readiness & Key Lifecycle Audit

## Encryption Key Lifecycle (§15.1)
- **Implementation**: `server/crypto.ts` uses AES-256-GCM with random 12-byte IV per ciphertext (`enc:v1:...`).
- **Key Storage**: Loaded from `DEEP_PROFILE_ENCRYPTION_KEY` env hex OR local file `server/data/.encryption.key` (`0o600`, separated from SQLite DB and excluded from source snapshot).
- **Limitations**: NO automatic key rotation, NO KMS/Vault envelope encryption, loss of `.encryption.key` renders encrypted columns unrecoverable.

## Production Checklist
| Control | Status | Note |
| --- | --- | --- |
| Auth/RBAC/Session Binding (`/api`, `/v1`, `/v2`) | READY (local verified) | `scrypt`, `401`/`403`/`404`, prod blocks demo mode |
| Dependency Security (`npm audit` ALL & PROD) | READY | `0` vulnerabilities |
| Security Headers & Rate Limiting | IMPLEMENTED_NOT_VERIFIED (edge) | CSP, `no-store`, `nosniff`, `DENY`, limiters; needs reverse proxy |
| Image Metadata Stripping (JPEG/PNG/WebP) | READY | Verified in `v1_mission` & `phase10_acceptance` |
| KMS / Vault & Key Rotation | NOT_IMPLEMENTED | Required production blocker |
| HTTPS / TLS / HSTS Termination | NOT_IMPLEMENTED | Local HTTP on `127.0.0.1` only |
| Live SMTP / Email OTP Delivery | BLOCKED | Code ready (`adapter_unconfigured` without SMTP env) |
| Live FCM / Web Push / Telegram Delivery | BLOCKED | Worker/backoff ready; external transport absent |
| Off-Host Encrypted Backup Storage | NOT_IMPLEMENTED | Local SHA-256 rotation ready (`dp-auto-*.sqlite`) |
| Live LLM Provider | BLOCKED | Honest `401 AI_NOT_CONFIGURED` without key |
| Audio / Video / PDF / OCR / ASR | NOT_IMPLEMENTED | Honestly absent; images only |
| Background Service Worker Sync & Offline AI | NOT_IMPLEMENTED | Foreground queue + `localStorage` drafts only |
| Independent Audit & External Pentest | REQUIRES_EXTERNAL_AUDIT | Required before public launch |
| `<18` Minors Mode (`CARE_MINORS_ENABLED`) | REQUIRES_LEGAL_REVIEW | Hard-disabled (`false`) |
