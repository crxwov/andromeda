# SECURITY_AUDIT — DEEP PROFILE 2.0

- **Verified Controls**:
  - `anyCount=0`, `tsSuppress=[]`, `xssSinks=[]`, `0` unparameterized user-input SQLi.
  - `audit_logs` IDs upgraded to `crypto.randomBytes(4).toString('hex')` (`server/db.ts:373`).
  - Profile-scoped offline draft storage (`dp_v2_offline_drafts:<profileId>`).
  - Unauthenticated access `401`, logout token revocation `401`, spoofed `x-profile-id` `403`, cross-user IDOR `404`.
  - `care_admin` blocked from clinical records (`403 CARE_CLINICAL_FORBIDDEN`); `CARE_MINORS_ENABLED=false` (`403`).
  - Bridge revocation bumps `consent_epoch` and blocks subsequent `approve`/`execute`.
  - Deep Agent single-use approvals bound to task/payload hash; cancelled/completed tasks blocked from `approve`/`execute`.
  - `npm audit --omit=dev`: `0` vulnerabilities.
- **Known Residual Security Limitations**:
  - Local `.encryption.key` co-located with SQLite (manual rotation via `DEEP_PROFILE_PREVIOUS_KEYS`) — AES-256-GCM alone does NOT substitute for external KMS/Vault in multi-tenant production.
  - No independent third-party penetration test executed yet.
  - No production TLS/HSTS termination or live WAF/rate-limit proxy deployed.
