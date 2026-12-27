# AUDIT_SECURITY_FINDINGS — DEEP PROFILE 2.0

- **IDOR / Cross-account**: Protected via `authorizeAndResolveProfile` (`403 PROFILE_FORBIDDEN`) and `/v1` + `/v2/duo` `404` concealment.
- **Privilege escalation**: `care_admin` clinical access blocked (`403`); extensions block `6` forbidden perms (`403`); `CARE_MINORS_ENABLED=false`.
- **Replay / Tamper**: `Deep Agent` uses one-time `approvalId` + `payloadSha256` + SQLite transaction (`[200,409,409]` verified); cancelled tasks return `409`.
- **File safety**: Magic-byte validation, `<= 10 MB`, EXIF/tEXt strip on images, `Content-Disposition: attachment` + `nosniff` on PDF/TXT/audio.
- **XSS / SQLi**: `0` `dangerouslySetInnerHTML`/`innerHTML`/`eval`/`new Function` in `src/`; parameterized queries throughout.
- **Residual Risks**: Local `.encryption.key` (no KMS/Vault), HTTP-only local listener (no TLS/HSTS), no external pentest.
