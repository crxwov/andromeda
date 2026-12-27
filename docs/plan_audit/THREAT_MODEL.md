# THREAT_MODEL — DEEP PROFILE 2.0 (PROMPT 11)

| Threat | Vector | Mitigation in Code | Residual Risk |
| --- | --- | --- | --- |
| Cross-user IDOR | Modified ID / `x-profile-id` header | Server-side session profile binding (`middleware.ts`), owner `WHERE profile_id = ?` | Low (verified by `p05`, `p06`, `p07`, `p11`) |
| Privilege escalation | Spoofed `accountRole` / `care_admin` reading notes | Role validated server-side; `assertCareAccess` denies `care_admin` clinical access | Low (verified by `p06`, `p11`) |
| Replay / Stale Approval | Reused Deep Agent `approvalId` or Bridge contract after revoke | Single-use `v2_agent_approvals` + payload SHA-256 + `consent_epoch` check on both `approve` and `execute` | Low (verified by `p07`, `p08_p09`) |
| Prompt Injection / AI Leak | Malicious note text / partner data in prompt | `sanitizeUntrustedData`, server-side context isolation, `AI_NOT_CONFIGURED` refusal without key | Medium when live LLM enabled (requires external red-team) |
| Malicious Upload | Fake PNG/HTML XSS or oversized file | Magic-byte check, 10 MB cap, EXIF strip, `nosniff`, `attachment` for non-images | Low (verified by `p11`) |
| Local Key Exposure | Co-located `.encryption.key` & SQLite on single host | Manual rotation via `DEEP_PROFILE_PREVIOUS_KEYS` | High for multi-tenant prod (requires KMS/Vault) |
