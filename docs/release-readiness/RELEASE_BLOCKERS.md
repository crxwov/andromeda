# Release Blockers

## Blockers Before Closed Beta (on `yayca.duckdns.org`)
1. **Manual production rollout & preflight** (`docs/FOR_FRIEND.md`): take quiesced SQLite backup + separate encryption key backup, verify decryption via `tools/verify_backup_decrypt.mjs --check`, configure `DEEP_PROFILE_SETUP_TOKEN`, verify `/api/health`. (**BLOCKED** — no SSH access from agent environment.)
2. **Verify production GitHub Secrets** (currently `gh secret list` is empty; `deploy.yml` intentionally aborts at `check_secrets`).

## Blockers Before Public Launch / Play Store
1. **Physical device QA:** Android 16/17 hardware & emulator (`FLAG_SECURE`, Back gesture, software keyboard, WebGL FPS) and physical iOS Safari WebKit.
2. **Release signing & package ID:** choose permanent `applicationId` and generate Release keystore outside Git (for Play Store AAB/APK).
3. **External Push config (if push enabled):** supply `google-services.json` and VAPID keys.
4. **Navigation decision for hidden modules:** decide whether to surface `EcosystemHubView` in the `Ещё` menu and how to treat legacy `?tab=*` routes.
5. **External clinical/legal review:** safety phrase catalog sign-off (`docs/CARE_SAFETY_CLINICAL_REVIEW.md`) before widening public CARE usage; keep `CARE_MINORS_ENABLED=false`.
6. **Third-party security review / pen-test:** recommended prior to storing real users' sensitive reflections publicly.
