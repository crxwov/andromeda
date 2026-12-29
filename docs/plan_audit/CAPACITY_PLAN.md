# CAPACITY_PLAN — DEEP PROFILE 2.0 (PROMPT 13)

See [SCALABILITY_REPORT.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/plan_audit/SCALABILITY_REPORT.md) and [PERFORMANCE_BASELINE.md](file:///C:/Users/user/.gemini/antigravity/scratch/deep-profile/docs/plan_audit/PERFORMANCE_BASELINE.md).
- Target MVP / Closed Beta envelope: 1 host (2 vCPU, 4 GB RAM, SSD), local encrypted backups + off-site encrypted mirror once provisioned (`PROMPT 15 BLOCKED`).
- RPO target (once off-site automated backups active): `<= 24 h` (daily encrypted snapshots); RTO target: `<= 2 h` via documented SQLite restore runbook.
- Paid hosting/DB/KMS/LLM/SMTP services are NOT provisioned without owner approval.
