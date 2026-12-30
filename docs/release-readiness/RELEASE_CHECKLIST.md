# Release Checklist

## Before Closed Beta
- [x] PR #6–#10 integrated into `main` (`e0c2684`) with full history preserved
- [x] `npm audit --omit=dev` → 0 vulnerabilities
- [x] `npm run build` (`vite build && tsc --noEmit`) PASS
- [x] `npm test` PASS with `0 failed, 0 skipped`
- [x] Hardening & Ecosystem Chromium E2E PASS (`15/15`, `13/13`)
- [x] 12-viewport emulation sweep PASS (`320×568`–`1920×1080`, `0` overflow, `0` clipped)
- [x] Scoped JSON limits (`512kb` / `15mb` uploads), CSP `form-action 'self'`, `Permissions-Policy`, `no-store`
- [x] Backup branches preserved (including `backup/pre-release-readiness` at `e0c2684`)
- [ ] Manual server preflight + backup + decrypt check (`docs/FOR_FRIEND.md`)
- [ ] Smoke test live server: register owner with setup token, create sphere, test DUO invite, check logs

## Before Public Launch
- [ ] Physical Android 16/17 device & emulator QA
- [ ] Physical iOS Safari QA
- [ ] Release keystore & Play Store AAB signing (outside Git)
- [ ] Finalize `EcosystemHubView` & legacy tab navigation
- [ ] External clinical safety review & legal privacy/terms review
- [ ] Optional FCM `google-services.json` & VAPID keys
- [ ] Third-party penetration test
- [ ] Monitoring/alerting & off-host encrypted backup rotation
