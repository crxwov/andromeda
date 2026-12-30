# QA Scenarios Coverage Matrix

| # | Scenario | Method | Result |
|---|---|---|---|
| 1 | First launch (Landing + Welcome) | Chromium E2E (`verify_hardening.mjs`) | VERIFIED |
| 2 | Account creation (`setupToken` + invite) | Unit + API (`stage1`, `total_hardening`) | VERIFIED |
| 3 | Sign in | Chromium E2E (`verify_hardening.mjs`) | VERIFIED |
| 4 | Sign out | Chromium E2E (`verify_hardening.mjs`) | VERIFIED |
| 5 | Re-login persistence | Chromium E2E (`verify_hardening.mjs`) | VERIFIED |
| 6 | Create personal entry / sphere | 2-tab E2E (`verify_ecosystem_e2e.mjs`) | VERIFIED |
| 7 | Edit / concurrent note merge | 2-tab E2E + unit (`lifeRingsSync`) | VERIFIED |
| 8 | Delete entry / ring (`ConfirmDeleteButton`) | 2-tab E2E (`verify_ecosystem_e2e.mjs`) | VERIFIED |
| 9 | Reload recovery | E2E (`verify_hardening.mjs`, `verify_ecosystem_e2e.mjs`) | VERIFIED |
| 10 | Offline work (Guide toggle + Life Rings note/delete) | E2E (`verify_hardening.mjs`, `verify_ecosystem_e2e.mjs`) | VERIFIED |
| 11 | Reconnect sync & tombstone protection | E2E (`verify_hardening.mjs`, `verify_ecosystem_e2e.mjs`) | VERIFIED |
| 12 | DUO invite create | API + E2E (`release_readiness`, `verify_ecosystem_e2e`) | VERIFIED |
| 13 | DUO invite accept (2nd account) | API + E2E (`release_readiness`, `verify_ecosystem_e2e`) | VERIFIED |
| 14 | DUO dual confirmation + self-accept/partner-confirm block | API (`release_readiness.test.mjs`) | VERIFIED |
| 15 | DUO shared initiative / unconsented scenario redaction | API + E2E (`release_readiness`, `verify_ecosystem_e2e`) | VERIFIED |
| 16 | DUO consent revocation / Bridge revoke | E2E (`verify_ecosystem_e2e.mjs`) + API (`p07`) | VERIFIED |
| 17 | DUO pair termination (`ConfirmDeleteButton`, cancel) | E2E + API (`release_readiness.test.mjs`) | VERIFIED |
| 18 | SOLO preservation after DUO termination | API (`release_readiness.test.mjs`) | VERIFIED |
| 19 | ANDROMEDA GUIDE (`acct_` key, fresh device, hints toggle) | E2E (`verify_hardening.mjs`) | VERIFIED |
| 20 | Memory 2.0 CRUD + `ConfirmDeleteButton` | E2E (`verify_ecosystem_e2e.mjs`) | VERIFIED |
| 21 | Deep Agent L0–L5 approve → execute → delete | E2E (`verify_ecosystem_e2e.mjs`) + API (`p08_p09`, `p11`) | VERIFIED |
| 22 | Offline Sync local draft → sync → delete | E2E (`verify_ecosystem_e2e.mjs`) | VERIFIED |
| 23 | Extensions empty state & permissions | E2E (`verify_ecosystem_e2e.mjs`) + API (`p11`) | VERIFIED |
| 24 | Server error handling (`401`, `403`, `413`, `400`, AI unconfigured) | API + UI screenshots | VERIFIED |
| 25 | Mobile viewport (`320×568`–`430×932`) | Chromium emulation (`release_audit_e2e.mjs`) | PARTIALLY VERIFIED (emulation only) |
