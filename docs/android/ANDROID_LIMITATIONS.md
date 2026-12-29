# ANDROMEDA Android — Known Limitations & Risks

1. **No local Android SDK/JDK on authoring Windows host:** Local Gradle APK compilation and emulator runs could not execute directly on this machine; real Debug APK compilation runs in GitHub Actions (`ubuntu-latest`, Java 21 + Android SDK).
2. **No physical Android device testing:** Cold start time, touch gestures, hardware Back button feel, `FLAG_SECURE` task-switcher behavior, and low-end GPU FPS are NOT yet measured on real hardware.
3. **Permanent Package ID decision pending:** Currently keeps `app.deepprofile.support` for continuity with existing Capacitor config; choose final reverse-domain ID before Play Store publication.
4. **Capacitor architecture trade-offs:** WebGL Three.js scenes run in Android System WebView; very old WebView builds or <3 GB RAM devices may need the built-in accessible list fallback.
5. **FCM Push requires `google-services.json`:** Not bundled in public repo.
6. **Biometric unlock & certificate pinning:** Deferred (standard Android Keystore encryption + system CA TLS used in V1).
7. **Cross-device guide sync & ring-note merge UI:** `localStorage`-only for guide progress; multi-device ring note conflict UI not implemented yet.
8. **Voice & CARE minors:** Voice UI intentionally excluded in V1; `CARE_MINORS_ENABLED=false` stays enforced until clinical/legal sign-off.
9. **Web-only modules deferred:** `v2/*` simulations, creative, research, social, and agent tools remain hidden from Android V1 core navigation.
