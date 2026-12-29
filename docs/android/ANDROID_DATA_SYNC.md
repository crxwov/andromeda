# ANDROMEDA Android — Data Compatibility & Sync

## 1. Unified Data Model
- Android uses the exact same backend SQLite database, encrypted payload schema, `accountId`, `profileId`, `universe_nodes`, `calendar`, `checkins`, `conversations`, `relationships`, and `consents` as Web.
- Zero Android-only accounts or duplicate server tables are created.

## 2. Storage Classification
| Data Category | Storage Location | Mode | Behavior Offline |
|---|---|---|---|
| Auth token | Android Keystore (`AES-256-GCM`) / Web `sessionStorage` | `REAL` | Persisted securely until logout / revocation |
| Universe nodes & graph | Server SQLite (`/api/universe/*`) | `REAL` | Read requires network; rings keep local copy |
| Life Rings & notes | `localStorage['dp:life-rings:v1:<account>:<profile>']` + async `POST/PATCH /api/universe/nodes` | `LOCAL` + `REAL` | Fully editable offline; server sync retried on reconnect |
| Check-in offline drafts | Existing `syncLocalOfflineDrafts` queue in `App.tsx` | `LOCAL` | Shows offline notice; syncs when connection returns |
| ANDROMEDA GUIDE progress | `localStorage['dp:guide:v1:<userKey>']` | `LOCAL` | Works offline + cross-tab `storage` sync; no cross-device sync yet |
| Demo snapshot | `localStorage['dp:android-demo:v1']` | `DEMO` | Strictly isolated from server API and real accounts |

## 3. Known Sync Gaps (Honest Status)
- **Cross-device guide sync:** NOT implemented (local per device/browser only).
- **Multi-device ring note conflict UI:** `LifeRingsOverlay` does not yet hydrate existing server notes back into local ring buckets on a second device or present a 3-way merge dialog.
- **Background sync (`WorkManager`):** NOT implemented; sync triggers while the app is open.
